/* OBBY ONLINE — servidor de salas (Express + WebSocket)
 *
 * Control de acceso:
 *   ACCESS_CODE   → si está seteada (variable de entorno), hace falta esa clave para entrar.
 *   HOST_KEY      → si está seteada, solo el link con ?h=HOST_KEY puede crear salas.
 *   ADMIN_PASS    → contraseña extra que se pide en el link del anfitrión.
 *                   Si está vacía, el juego queda abierto para cualquiera.
 *   Aprobación    → el primero que entra a una sala es el ANFITRIÓN y tiene que aceptar
 *                   a cada jugador nuevo antes de que entre a jugar.
 */
const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const ACCESS_CODE = String(process.env.ACCESS_CODE || '').trim();
// HOST_KEY → la clave secreta del link del anfitrión. Si está puesta, SOLO quien
// entra con ?h=HOST_KEY puede CREAR salas. Los demás solo pueden entrar a una sala.
const HOST_KEY = String(process.env.HOST_KEY || '').trim().toUpperCase();
// ADMIN_PASS → contraseña que se pide ADEMÁS del link del anfitrión.
// Quien tenga el link pero no la contraseña no puede crear salas.
const ADMIN_PASS = String(process.env.ADMIN_PASS || '').trim().toUpperCase();
const hostOk = (k, pass) => {
  if (!HOST_KEY) return true;
  if (String(k || '').trim().toUpperCase() !== HOST_KEY) return false;
  if (ADMIN_PASS && String(pass || '').trim().toUpperCase() !== ADMIN_PASS) return false;
  return true;
};
const MAX_PLAYERS = 16;

const app = express();
app.use(express.json({ limit: '4kb' }));
app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: 0,
  etag: true,
  setHeaders: res => res.set('Cache-Control', 'no-cache, must-revalidate'),
}));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, maxPayload: 8 * 1024 });

/* ───────── salas ───────── */
const rooms = new Map(); // code -> { players: Map<id, player>, hostId, signals: Map, createdAt }
const COLORS = [0x67e8f9, 0xa78bfa, 0xfda4af, 0xfcd34d, 0x86efac, 0xfb923c, 0x60a5fa, 0xf472b6];

function newCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let tries = 0; tries < 500; tries++) {
    let c = '';
    for (let i = 0; i < 4; i++) c += alphabet[crypto.randomInt(alphabet.length)];
    if (!rooms.has(c)) return c;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 4);
}

function getRoom(code, create = false) {
  if (rooms.has(code)) return rooms.get(code);
  if (!create) return null;
  const room = { players: new Map(), hostId: null, signals: new Map(), key: '', okNames: new Set(), voiceOpen: false, createdAt: Date.now() };
  rooms.set(code, room);
  return room;
}

function keyOk(k) {
  if (!ACCESS_CODE) return true;
  return String(k || '').trim().toUpperCase() === ACCESS_CODE.toUpperCase();
}

function randomRoomKey() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // sin I/O/0/1 para que no se confundan
  let k = '';
  for (let i = 0; i < 4; i++) k += A[crypto.randomInt(A.length)];
  return k;
}

function pickColor(room) {
  const used = new Set([...room.players.values()].map(p => p.color));
  return COLORS.find(c => !used.has(c)) ?? COLORS[room.players.size % COLORS.length];
}

const cleanName = s => String(s || '').replace(/[<>&"'`\\]/g, '').trim().slice(0, 12) || 'Jugador';

/* ───────── envío de mensajes ───────── */
function sendTo(room, id, msg) {
  const p = room.players.get(id);
  if (!p) return;
  if (p.ws && p.ws.readyState === 1) {
    try { p.ws.send(JSON.stringify(msg)); return; } catch (e) { }
  }
  // cliente HTTP: queda en cola hasta su próximo /api/sync
  const q = room.signals.get(id) || [];
  if (q.length < 200) q.push(msg);
  room.signals.set(id, q);
}

// reenvía a todos los jugadores ya aprobados (los pendientes no ven la partida)
function broadcast(room, msg, exceptId) {
  const data = JSON.stringify(msg);
  for (const p of room.players.values()) {
    if (p.id === exceptId || !p.approved) continue;
    if (p.ws && p.ws.readyState === 1) {
      try { p.ws.send(data); } catch (e) { }
    }
  }
}

function takeSignals(room, id) {
  const q = room.signals.get(id) || [];
  room.signals.delete(id);
  return q;
}

function snapshot(room) {
  return [...room.players.values()].filter(p => p.approved).map(p => ({
    id: p.id, name: p.name, color: p.color,
    x: p.x, y: p.y, z: p.z, r: p.r || 0,
    prog: p.prog || 0, fin: !!p.fin, time: p.time || 0, voice: !!p.voice,
  }));
}

function pendingList(room) {
  return [...room.players.values()].filter(p => !p.approved).map(p => ({
    id: p.id, name: p.name, color: p.color,
  }));
}

/* ───────── aprobación de jugadores ───────── */
/* el anfitrión es el único que abre/cierra el chat de voz */
function abrirVoz(room) {
  if (room.voiceOpen) return;
  room.voiceOpen = true;
  broadcast(room, { t: 'voiceOpen', open: true });
  console.log(`[${roomCode(room)}] 🎧 chat de voz ABIERTO por el anfitrión`);
}

function cerrarVoz(room, motivo) {
  if (!room.voiceOpen) return;
  room.voiceOpen = false;
  for (const p of room.players.values()) {
    if (p.voice) { p.voice = false; broadcast(room, { t: 'voice', id: p.id, on: false, name: p.name }); }
  }
  broadcast(room, { t: 'voiceOpen', open: false, motivo: motivo || '' });
  console.log(`[${roomCode(room)}] 🔇 voz CERRADA${motivo ? ' (' + motivo + ')' : ''}`);
}

function approve(room, targetId) {
  const t = room.players.get(targetId);
  if (!t || t.approved) return false;
  t.approved = true;
  room.okNames.add(t.name);          // si se va y vuelve, entra sin molestar de nuevo
  sendTo(room, t.id, { t: 'approved' });
  broadcast(room, {
    t: 'j', p: { id: t.id, name: t.name, color: t.color, x: 0, y: 1.05, z: 0, voice: false },
  }, t.id);
  console.log(`[${roomCode(room)}] ✓ aceptado ${t.name}`);
  return true;
}

function reject(room, targetId, msg) {
  const t = room.players.get(targetId);
  if (!t) return false;
  const texto = msg || 'El anfitrión no te dejó entrar';
  if (t.ws && t.ws.readyState === 1) {
    try { t.ws.send(JSON.stringify({ t: 'rejected', msg: texto })); } catch (e) { }
    room.players.delete(t.id);
    try { t.ws.close(); } catch (e) { }
  } else {
    // cliente HTTP: se le avisa en su próximo /api/sync y recién ahí se lo borra
    t.rejected = texto;
    t.t = Date.now();
    room.signals.delete(t.id);
  }
  console.log(`[${roomCode(room)}] ✗ rechazado ${t.name}`);
  return true;
}

function roomCode(room) {
  for (const [c, r] of rooms) if (r === room) return c;
  return '?';
}

// si se va el anfitrión, el siguiente jugador aprobado toma el mando
function avisarAnfitrion(room) {
  for (const p of room.players.values()) {
    sendTo(room, p.id, {
      t: 'hostNow', id: room.hostId, host: room.hostId === p.id,
      pend: room.hostId === p.id ? pendingList(room) : [],
    });
  }
}

function reassignHost(room) {
  if (room.hostId && room.players.has(room.hostId)) { avisarAnfitrion(room); return; }
  const next = [...room.players.values()].find(p => p.approved);
  const antes = room.hostId;
  room.hostId = next ? next.id : null;
  avisarAnfitrion(room);
  if (next && antes !== next.id) console.log(`[${roomCode(room)}] 👑 nuevo anfitrión: ${next.name}`);
}

/* ───────── HTTP ───────── */
// HTML/JS siempre frescos: evita que el celular se quede con una versión vieja
app.use((req, res, next) => {
  if (req.path === '/' || /\.(?:html|js|webmanifest)$/i.test(req.path)) {
    res.set('Cache-Control', 'no-cache, must-revalidate');
  }
  next();
});

app.get('/health', (_, res) => res.json({ ok: true, rooms: rooms.size, locked: !!ACCESS_CODE }));

app.get('/api/config', (req, res) => res.json({
    keyRequired: !!ACCESS_CODE,
    hostRequired: !!HOST_KEY,
    passRequired: !!ADMIN_PASS,
    isHost: hostOk(req.query.h, req.query.p),
  }));

app.get('/api/state/:code', (req, res) => {
  const room = rooms.get(String(req.params.code || '').toUpperCase());
  res.json(room ? snapshot(room) : { err: 'no existe' });
});

app.post('/api/join', (req, res) => {
  const b = req.body || {};
  if (!keyOk(b.key)) return res.json({ err: 'Clave de acceso incorrecta' });

  const name = cleanName(b.name);
  let code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  const creating = !code || !rooms.has(code);
  if (creating && !hostOk(b.host, b.hostPass)) {
    const msg = code
      ? 'Esa sala no existe. Revisá el código o pedí el link de nuevo.'
      : 'Solo el anfitrión puede crear salas. Pedile el link a tu amigo.';
    return res.json({ err: msg });
  }
  if (!code) code = newCode();
  const room = getRoom(code, true);
  if (room.players.size >= MAX_PLAYERS) return res.json({ err: 'La sala está llena (16 jugadores)' });

  const isFirst = room.players.size === 0;
  const duenio = hostOk(b.host, b.hostPass);
  const roomKey = String(b.roomKey || '').trim().toUpperCase().slice(0, 20);
  if (!isFirst && room.key && roomKey !== room.key && !duenio) return res.json({ err: 'Clave de la sala incorrecta' });
  if (isFirst) room.key = roomKey || randomRoomKey();

  const player = {
    id: crypto.randomBytes(4).toString('hex'),
    name, color: pickColor(room), ws: null,
    approved: isFirst || duenio || room.okNames.has(name),
    x: 0, y: 1.05, z: 0, r: 0, prog: 0, fin: false, time: 0, voice: false, t: Date.now(),
  };
  room.players.set(player.id, player);
  if (isFirst || duenio) { room.hostId = player.id; room.okNames.add(player.name); }
  avisarAnfitrion(room);

  if (player.approved) {
    broadcast(room, { t: 'j', p: { id: player.id, name, color: player.color, x: 0, y: 1.05, z: 0, voice: false } }, player.id);
    console.log(`[${code}] + ${name} via HTTP (anfitrión, ${room.players.size} en sala)`);
  } else {
    if (room.hostId) sendTo(room, room.hostId, { t: 'pending', p: { id: player.id, name, color: player.color } });
    console.log(`[${code}] … ${name} esperando aprobación`);
  }

  res.json({
    id: player.id, code, color: player.color,
    pending: !player.approved,
    host: room.hostId === player.id,
    hasKey: !!room.key,
    roomKey: room.key,
    voiceOpen: !!room.voiceOpen,
    players: player.approved ? snapshot(room) : [],
  });
});

/* ¿el anfitrión ya me aceptó? (lo consulta la pantalla de espera) */
app.get('/api/state', (req, res) => {
  res.set('cache-control', 'no-store');
  const code = String(req.query.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  const id = String(req.query.id || '');
  const room = rooms.get(code);
  if (!room) return res.json({ exists: false, approved: false });
  const p = room.players.get(id);
  res.json({
    exists: true,
    inRoom: !!p,
    approved: !!(p && p.approved),
    host: room.hostId === id,
    voiceOpen: !!room.voiceOpen,
    players: room.players.size,
  });
});

app.post('/api/sync', (req, res) => {
  const b = req.body || {};
  const room = rooms.get(String(b.code || '').toUpperCase());
  const me = room && room.players.get(b.id);
  if (!room || !me) return res.json({ gone: true });

  if (me.rejected) {
    const msg = me.rejected;
    room.players.delete(me.id);
    reassignHost(room);
    if (room.players.size === 0) rooms.delete(String(b.code || '').toUpperCase());
    return res.json({ gone: true, rejected: msg });
  }

  me.t = Date.now();
  const nx = Number(b.x), ny = Number(b.y), nz = Number(b.z);
  if (Number.isFinite(nx)) me.x = nx;
  if (Number.isFinite(ny)) me.y = ny;
  if (Number.isFinite(nz)) me.z = nz;
  if (Number.isFinite(Number(b.r))) me.r = Number(b.r);
  if (Number.isFinite(Number(b.p))) me.prog = Number(b.p);

  if (typeof b.voice === 'boolean' && b.voice !== me.voice) {
    if (b.voice && !room.voiceOpen && me.id !== room.hostId) {
      me.voice = false;                                     // todavía no la abrió el anfitrión
      return res.json({ ok: true, voiceBlocked: true });
    }
    me.voice = b.voice;
    if (me.id === room.hostId) { if (me.voice) abrirVoz(room); else cerrarVoz(room, 'el anfitrión cerró el chat de voz'); }
    broadcast(room, { t: 'voice', id: me.id, on: me.voice, name: me.name });
  }

  if (b.fin && !me.fin) {
    me.fin = true;
    me.time = Math.max(0, Math.min(36000, Number(b.time) || 0));
    broadcast(room, { t: 'fin', id: me.id, name: me.name, time: +me.time.toFixed(2) });
  }

  const out = {
    players: snapshot(room),
    sig: takeSignals(room, me.id),
    pending: !me.approved,
    host: room.hostId === me.id,
  };
  if (me.approved && room.hostId === me.id) out.pend = pendingList(room);
  res.json(out);
});

app.post('/api/decide', (req, res) => {
  const b = req.body || {};
  const room = rooms.get(String(b.code || '').toUpperCase());
  const me = room && room.players.get(b.id);
  if (!room || !me || me.id !== room.hostId) return res.json({ ok: false });
  const ok = b.accept ? approve(room, String(b.target)) : reject(room, String(b.target));
  res.json({ ok });
});

app.post('/api/sig', (req, res) => {
  const b = req.body || {};
  const room = rooms.get(String(b.code || '').toUpperCase());
  const me = room && room.players.get(b.id);
  if (!room || !me || !b.to) return res.json({ ok: false });
  me.t = Date.now();
  sendTo(room, String(b.to), { t: 'sig', from: me.id, data: b.data });
  res.json({ ok: true });
});

/* ───────── WebSocket ───────── */
wss.on('connection', ws => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  const state = { room: null, id: null };

  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;

    /* ---- unirse / crear ---- */
    if (m.t === 'join') {
      if (state.room) return;
      if (!keyOk(m.key)) {
        ws.send(JSON.stringify({ t: 'err', msg: 'Clave de acceso incorrecta' }));
        return;
      }
      const name = cleanName(m.name);
      let code = String(m.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
      const creating = !code || !rooms.has(code);
      if (creating && !hostOk(m.host, m.hostPass)) {
        const msg = code
          ? 'Esa sala no existe. Revisá el código o pedí el link de nuevo.'
          : 'Solo el anfitrión puede crear salas. Pedile el link a tu amigo.';
        ws.send(JSON.stringify({ t: 'err', msg }));
        return;
      }
      if (!code) code = newCode();
      const room = getRoom(code, true);
      if (room.players.size >= MAX_PLAYERS) {
        ws.send(JSON.stringify({ t: 'err', msg: 'La sala está llena (16 jugadores)' }));
        return;
      }

      const isFirst = room.players.size === 0;
      const duenio = hostOk(m.host, m.hostPass);
      const roomKey = String(m.roomKey || '').trim().toUpperCase().slice(0, 20);
      if (!isFirst && room.key && roomKey !== room.key && !duenio) {
        ws.send(JSON.stringify({ t: 'err', msg: 'Clave de la sala incorrecta' }));
        return;
      }
      if (isFirst) room.key = roomKey || randomRoomKey();   // la sala siempre nace con clave

      const player = {
        id: crypto.randomBytes(4).toString('hex'),
        name, color: pickColor(room), ws,
        approved: isFirst || duenio || room.okNames.has(name),
        x: 0, y: 1.05, z: 0, r: 0, prog: 0, fin: false, time: 0, voice: false, t: Date.now(),
      };
      room.players.set(player.id, player);
      if (isFirst || duenio) { room.hostId = player.id; room.okNames.add(player.name); }
  avisarAnfitrion(room);
      state.room = code; state.id = player.id;

      ws.send(JSON.stringify({
        t: 'joined', id: player.id, code, color: player.color,
        pending: !player.approved,
        host: room.hostId === player.id,
        hasKey: !!room.key,
        roomKey: room.key,
        voiceOpen: !!room.voiceOpen,
        players: player.approved ? snapshot(room) : [],
      }));

      if (player.approved) {
        broadcast(room, { t: 'j', p: { id: player.id, name, color: player.color, x: 0, y: 1.05, z: 0, voice: false } }, player.id);
        console.log(`[${code}] + ${name} (anfitrión, ${room.players.size} en sala)${creating ? ' [sala nueva]' : ''}${room.key ? ' 🔒' : ''}`);
      } else {
        if (room.hostId) sendTo(room, room.hostId, { t: 'pending', p: { id: player.id, name, color: player.color } });
        console.log(`[${code}] … ${name} esperando aprobación`);
      }
      return;
    }

    const room = state.room ? rooms.get(state.room) : null;
    const me = room && room.players.get(state.id);
    if (!room || !me) return;
    me.t = Date.now();

    /* ---- el anfitrión acepta o rechaza ---- */
    if (m.t === 'accept' || m.t === 'reject') {
      if (me.id !== room.hostId) return;
      if (m.t === 'accept') approve(room, String(m.target));
      else reject(room, String(m.target));
      return;
    }

    if (!me.approved) return;   // los pendientes no juegan todavía

    /* ---- chat de voz ---- */
    if (m.t === 'voice') {
      if (m.on && !room.voiceOpen && me.id !== room.hostId) {
        ws.send(JSON.stringify({ t: 'voiceBlocked' }));      // falta que el anfitrión la abra
        return;
      }
      me.voice = !!m.on;
      if (me.id === room.hostId) { if (me.voice) abrirVoz(room); else cerrarVoz(room, 'el anfitrión cerró el chat de voz'); }
      broadcast(room, { t: 'voice', id: me.id, on: me.voice, name: me.name });
      const peers = [...room.players.values()]
        .filter(p => p.voice && p.approved && p.id !== me.id)
        .map(p => ({ id: p.id, name: p.name }));
      ws.send(JSON.stringify({ t: 'voicePeers', peers }));
      return;
    }

    /* ---- señalización WebRTC ---- */
    if (m.t === 'sig' && m.to) {
      sendTo(room, String(m.to), { t: 'sig', from: me.id, data: m.data });
      return;
    }

    /* ---- posición ---- */
    if (m.t === 'p') {
      const nx = Number(m.x), ny = Number(m.y), nz = Number(m.z);
      if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) return;
      me.x = nx; me.y = ny; me.z = nz;
      me.r = Number.isFinite(m.r) ? m.r : 0;
      me.prog = Number.isFinite(m.p) ? m.p : me.prog;
      broadcast(room, {
        t: 'p', id: me.id,
        x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2),
        r: me.r, p: +me.prog.toFixed(3), f: me.fin ? 1 : 0,
      }, me.id);
      return;
    }

    /* ---- llegada a la meta ---- */
    if (m.t === 'fin' && !me.fin) {
      me.fin = true;
      const t = Math.max(0, Math.min(36000, Number(m.time) || 0));
      broadcast(room, { t: 'fin', id: me.id, name: me.name, time: +t.toFixed(2) });
      console.log(`[${state.room}] 🏁 ${me.name} ${t.toFixed(2)}s`);
      return;
    }
  });

  ws.on('close', () => {
    const room = state.room ? rooms.get(state.room) : null;
    if (!room) return;
    const eraHost = room.hostId === state.id;
    room.players.delete(state.id);
    broadcast(room, { t: 'l', id: state.id });
    if (eraHost) cerrarVoz(room, 'el anfitrión salió de la sala');
    reassignHost(room);
    console.log(`[${state.room}] - ${state.id} (${room.players.size} en sala)`);
    if (room.players.size === 0) rooms.delete(state.room);
  });
});

/* limpieza de jugadores HTTP inactivos */
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    for (const [id, p] of room.players) {
      if (!p.ws && now - (p.t || 0) > 8000) {
        if (room.hostId === id) cerrarVoz(room, 'el anfitrión se desconectó');
        room.players.delete(id);
        broadcast(room, { t: 'l', id });
        reassignHost(room);
        console.log(`[${code}] - ${p.name} (timeout HTTP)`);
      }
    }
    if (room.players.size === 0) rooms.delete(code);
  }
}, 4000);

/* limpieza de conexiones muertas */
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch { }
  }
}, 30000);

process.on('uncaughtException', err => { console.error('uncaught:', err); });
process.on('unhandledRejection', err => { console.error('unhandled:', err); });

function start() {
  if (server.listening) return server;
  const port = process.env.PORT || PORT;
  server.listen(port, '0.0.0.0', () => {
    console.log(`OBBY ONLINE escuchando en http://0.0.0.0:${port}`);
    if (ACCESS_CODE) console.log('🔒 Clave de acceso global activada (ACCESS_CODE)');
    if (HOST_KEY) console.log('👑 Modo anfitrión: solo el link con ?h=TU_CLAVE puede crear salas.');
    if (ADMIN_PASS) console.log('🔐 El link del anfitrión además pide contraseña (ADMIN_PASS).');
    else console.log('⚠️  Sin HOST_KEY: cualquiera con el link puede crear salas.');
  });
  return server;
}

module.exports = { app, server, start };

if (require.main === module) start();
