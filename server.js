/* OBBY ONLINE — servidor de salas (Express + WebSocket) */
const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;

const app = express();
app.use(express.json({ limit: '4kb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));
app.get('/health', (_, res) => res.json({ ok: true, rooms: rooms.size }));
app.get('/api/state/:code', (req, res) => {
  const room = rooms.get(String(req.params.code || '').toUpperCase());
  res.json(room ? snapshot(room) : { err: 'no existe' });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, maxPayload: 8 * 1024 });

/* ───────── salas ───────── */
const rooms = new Map(); // code -> { players: Map<id, player>, createdAt }
const COLORS = [0x67e8f9, 0xa78bfa, 0xfda4af, 0xfcd34d, 0x86efac, 0xfb923c, 0x60a5fa, 0xf472b6];

function newCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin caracteres ambiguos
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
  const room = { players: new Map(), createdAt: Date.now() };
  rooms.set(code, room);
  return room;
}

function broadcast(room, msg, exceptId) {
  const data = JSON.stringify(msg);
  for (const p of room.players.values()) {
    if (p.id === exceptId) continue;
    if (p.ws && p.ws.readyState === 1) p.ws.send(data);
  }
}

function snapshot(room) {
  return [...room.players.values()].map(p => ({
    id: p.id, name: p.name, color: p.color,
    x: p.x, y: p.y, z: p.z, r: p.r || 0,
    prog: p.prog || 0, fin: !!p.fin, time: p.time || 0, voice: !!p.voice,
  }));
}

// entrega un mensaje de señalización: directo si el destino tiene WebSocket, si no queda en cola
function deliver(room, toId, msg) {
  const target = room.players.get(toId);
  if (!target) return;
  if (target.ws && target.ws.readyState === 1) {
    try { target.ws.send(JSON.stringify(msg)); return; } catch (e) { }
  }
  if (!room.signals) room.signals = new Map();
  const q = room.signals.get(toId) || [];
  if (q.length < 200) q.push(msg);
  room.signals.set(toId, q);
}

function takeSignals(room, id) {
  if (!room.signals) return [];
  const q = room.signals.get(id) || [];
  room.signals.delete(id);
  return q;
}

function pickColor(room) {
  const used = new Set([...room.players.values()].map(p => p.color));
  return COLORS.find(c => !used.has(c)) ?? COLORS[room.players.size % COLORS.length];
}

const cleanName = s => String(s || '').replace(/[<>&"'`\\]/g, '').trim().slice(0, 12) || 'Jugador';

/* ───────── websocket ───────── */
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
      const name = cleanName(m.name);
      let code = String(m.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
      const creating = !code;
      if (!code) code = newCode();
      const room = getRoom(code, true);

      if (room.players.size >= 16) {
        ws.send(JSON.stringify({ t: 'err', msg: 'La sala está llena (16 jugadores)' }));
        return;
      }

      const used = new Set([...room.players.values()].map(p => p.color));
      const color = COLORS.find(c => !used.has(c)) ?? COLORS[room.players.size % COLORS.length];

      const player = {
        id: crypto.randomBytes(4).toString('hex'),
        name, color, ws,
        x: 0, y: 1.05, z: 0, r: 0, prog: 0, fin: false, time: 0, voice: false, t: Date.now(),
      };
      room.players.set(player.id, player);
      state.room = code; state.id = player.id;
      ws.roomCode = code; ws.playerId = player.id;

      ws.send(JSON.stringify({
        t: 'joined', id: player.id, code,
        players: snapshot(room),
      }));
      broadcast(room, { t: 'j', p: { id: player.id, name, color: player.color, x: 0, y: 1.05, z: 0 } }, player.id);
      console.log(`[${code}] + ${name} (${room.players.size} en sala)${creating ? ' [sala nueva]' : ''}`);
      return;
    }

    const room = state.room ? rooms.get(state.room) : null;
    const me = room && room.players.get(state.id);
    if (!room || !me) return;

    /* ---- posición ---- */
    if (m.t === 'p') {
      const nx = Number(m.x), ny = Number(m.y), nz = Number(m.z);
      if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) return;
      me.x = nx; me.y = ny; me.z = nz; me.r = Number.isFinite(m.r) ? m.r : 0; me.t = Date.now();
      me.prog = Number.isFinite(m.p) ? m.p : me.prog;
      broadcast(room, {
        t: 'p', id: me.id,
        x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2),
        r: Number.isFinite(m.r) ? m.r : 0,
        p: +me.prog.toFixed(3), f: me.fin ? 1 : 0,
      }, me.id);
      return;
    }

    /* ---- entrar / salir del chat de voz ---- */
    if (m.t === 'voice') {
      me.voice = !!m.on;
      me.t = Date.now();
      broadcast(room, { t: 'voice', id: me.id, on: me.voice, name: me.name });
      const peers = [...room.players.values()]
        .filter(p => p.voice && p.id !== me.id)
        .map(p => ({ id: p.id, name: p.name }));
      ws.send(JSON.stringify({ t: 'voicePeers', peers }));
      return;
    }

    /* ---- señalización WebRTC ---- */
    if (m.t === 'sig' && m.to) {
      deliver(room, String(m.to), { t: 'sig', from: me.id, data: m.data });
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
    room.players.delete(state.id);
    broadcast(room, { t: 'l', id: state.id });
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
        room.players.delete(id);
        broadcast(room, { t: 'l', id });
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


/* ───────── respaldo por HTTP (para proxies que bloquean WebSocket) ───────── */
app.post('/api/join', (req, res) => {
  const b = req.body || {};
  const name = cleanName(b.name);
  let code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  if (!code) code = newCode();
  const room = getRoom(code, true);
  if (room.players.size >= 16) return res.json({ err: 'La sala está llena (16 jugadores)' });

  const player = {
    id: crypto.randomBytes(4).toString('hex'),
    name, color: pickColor(room), ws: null,
    x: 0, y: 1.05, z: 0, r: 0, prog: 0, fin: false, time: 0, voice: false, t: Date.now(),
  };
  room.players.set(player.id, player);
  broadcast(room, { t: 'j', p: { id: player.id, name, color: player.color, x: 0, y: 1.05, z: 0 } }, player.id);
  console.log(`[${code}] + ${name} via HTTP (${room.players.size} en sala)`);
  res.json({ id: player.id, code, color: player.color, players: snapshot(room) });
});

app.post('/api/sync', (req, res) => {
  const b = req.body || {};
  const room = rooms.get(String(b.code || '').toUpperCase());
  const me = room && room.players.get(b.id);
  if (!room || !me) return res.json({ gone: true });

  me.t = Date.now();
  const nx = Number(b.x), ny = Number(b.y), nz = Number(b.z);
  if (Number.isFinite(nx)) me.x = nx;
  if (Number.isFinite(ny)) me.y = ny;
  if (Number.isFinite(nz)) me.z = nz;
  if (Number.isFinite(Number(b.r))) me.r = Number(b.r);
  if (Number.isFinite(Number(b.p))) me.prog = Number(b.p);

  if (typeof b.voice === 'boolean' && b.voice !== me.voice) {
    me.voice = b.voice;
    broadcast(room, { t: 'voice', id: me.id, on: me.voice, name: me.name });
  }

  if (b.fin && !me.fin) {
    me.fin = true;
    me.time = Math.max(0, Math.min(36000, Number(b.time) || 0));
    broadcast(room, { t: 'fin', id: me.id, name: me.name, time: +me.time.toFixed(2) });
  }
  res.json({ players: snapshot(room), sig: takeSignals(room, me.id) });
});

app.post('/api/sig', (req, res) => {
  const b = req.body || {};
  const room = rooms.get(String(b.code || '').toUpperCase());
  const me = room && room.players.get(b.id);
  if (!room || !me || !b.to) return res.json({ ok: false });
  me.t = Date.now();
  deliver(room, String(b.to), { t: 'sig', from: me.id, data: b.data });
  res.json({ ok: true });
});

process.on('uncaughtException', err => { console.error('uncaught:', err); });
process.on('unhandledRejection', err => { console.error('unhandled:', err); });

function start() {
  if (server.listening) return server;
  const port = process.env.PORT || PORT;
  server.listen(port, '0.0.0.0', () => {
    console.log(`OBBY ONLINE escuchando en http://0.0.0.0:${port}`);
  });
  return server;
}

module.exports = { app, server, start };

// si se ejecuta directo (node server.js / Render / tu compu), arranca solo
if (require.main === module) start();
