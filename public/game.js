import * as THREE from 'three';
import { buildLevel } from '/level.js';

/* ══════════════════ CONFIG ══════════════════ */
const G = 42;            // gravedad
const JUMP = 14.2;       // impulso de salto
const SPEED = 11;        // velocidad máxima
const PH = { hx: 0.42, hy: 0.9, hz: 0.42 };   // half extents del jugador

/* ══════════════════ RENDER ══════════════════ */
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const appEl = document.getElementById('app');
const viewW = () => (appEl ? appEl.clientWidth : innerWidth) || innerWidth;
const viewH = () => (appEl ? appEl.clientHeight : innerHeight) || innerHeight;
renderer.setSize(viewW(), viewH());

const SKY = 0x0a1226;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 60, 260);

const aspect0 = viewW() / viewH();
const camera = new THREE.PerspectiveCamera(aspect0 < 1 ? 78 : 64, aspect0, 0.1, 700);

scene.add(new THREE.HemisphereLight(0xa8c8ff, 0x1a2340, 1.15));
const dir = new THREE.DirectionalLight(0xffffff, 1.55);
dir.position.set(0.5, 1, 0.35);
scene.add(dir);
const fill = new THREE.DirectionalLight(0x88aaff, 0.5);
fill.position.set(-0.6, 0.4, -0.8);
scene.add(fill);

// estrellas de fondo
{
  const g = new THREE.BufferGeometry();
  const n = 900, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = 220 + Math.random() * 180;
    const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI;
    pos[i * 3] = Math.sin(ph) * Math.cos(th) * r;
    pos[i * 3 + 1] = Math.abs(Math.cos(ph)) * r * 0.8 - 30;
    pos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * r;
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9dc3ff, size: 1.6, sizeAttenuation: true, transparent: true, opacity: 0.85 })));
}

/* ══════════════════ NIVEL ══════════════════ */
const level = buildLevel();
const BOX = new THREE.BoxGeometry(1, 1, 1);
const matCache = new Map();

function matFor(color, kind) {
  const key = color + '|' + kind;
  if (matCache.has(key)) return matCache.get(key);
  let m;
  if (kind === 'deadly') {
    m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.85, roughness: 0.35 });
  } else if (kind === 'finish' || kind === 'checkpoint') {
    m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, roughness: 0.25, metalness: 0.3 });
  } else if (kind === 'bouncy') {
    m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.5, roughness: 0.3 });
  } else {
    m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.16, roughness: 0.72, metalness: 0.08 });
  }
  matCache.set(key, m);
  return m;
}

for (const b of level.boxes) {
  const mesh = new THREE.Mesh(BOX, matFor(b.color, b.kind));
  mesh.scale.set(b.hx * 2, b.hy * 2, b.hz * 2);
  mesh.position.set(b.cx, b.cy, b.cz);
  mesh.userData.base = b;
  scene.add(mesh);
  b.mesh = mesh;
}

// sombra de contacto (ayuda a calcular los saltos)
const shadowGeo = new THREE.CircleGeometry(0.62, 20);
shadowGeo.rotateX(-Math.PI / 2);
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false });
const shadow = new THREE.Mesh(shadowGeo, shadowMat);
scene.add(shadow);

/* ══════════════════ AVATAR ══════════════════ */
function makeAvatar(color, name) {
  const g = new THREE.Group();
  const shade = (c, k) => {
    const r = Math.round(((c >> 16) & 255) * k), gg = Math.round(((c >> 8) & 255) * k), b = Math.round((c & 255) * k);
    return (r << 16) | (gg << 8) | b;
  };
  const M = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.62, metalness: 0.05 });
  const bodyMat = M(color);
  const limbMat = M(shade(color, 0.66));
  const dark = M(0x141a2c);
  const skin = M(0xffcf9e);

  const torso = new THREE.Mesh(BOX, bodyMat);
  torso.scale.set(0.8, 0.62, 0.46); torso.position.y = 1.03; g.add(torso);

  const head = new THREE.Mesh(BOX, skin);
  head.scale.set(0.56, 0.56, 0.52); head.position.y = 1.63; g.add(head);

  const eyeL = new THREE.Mesh(BOX, dark);
  eyeL.scale.set(0.09, 0.13, 0.03); eyeL.position.set(-0.12, 1.68, 0.27); g.add(eyeL);
  const eyeR = eyeL.clone(); eyeR.position.x = 0.12; g.add(eyeR);

  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(0.21 * s, 0.72, 0);
    const leg = new THREE.Mesh(BOX, limbMat); leg.scale.set(0.32, 0.72, 0.36); leg.position.y = -0.36;
    hip.add(leg); g.add(hip); legs.push(hip);

    const sh = new THREE.Group(); sh.position.set(0.55 * s, 1.3, 0);
    const arm = new THREE.Mesh(BOX, limbMat); arm.scale.set(0.26, 0.6, 0.32); arm.position.y = -0.3;
    sh.add(arm); g.add(sh); arms.push(sh);
  }

  // etiqueta de nombre
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 64;
  const ctx = cv.getContext('2d');
  ctx.font = 'bold 36px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = Math.min(240, ctx.measureText(name).width + 32);
  ctx.fillStyle = 'rgba(6,12,28,.78)';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(128 - w / 2, 10, w, 44, 13); else ctx.rect(128 - w / 2, 10, w, 44);
  ctx.fill();
  ctx.fillStyle = '#e8f3ff';
  ctx.fillText(name, 128, 33);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  tag.scale.set(2.45, 0.61, 1);
  tag.position.y = 2.2;
  tag.renderOrder = 5;
  g.add(tag);

  return { group: g, legs, arms };
}

/* ══════════════════ ESTADO ══════════════════ */
const P = {
  x: level.spawn.x, y: level.spawn.y, z: level.spawn.z,
  vx: 0, vy: 0, vz: 0,
  ground: null, coyote: 0, jumpBuf: 0,
  deaths: 0, finished: false, finishTime: 0,
  walk: 0, ry: 0, color: 0x67e8f9, name: 'Vos', id: null,
};
let cp = { ...level.spawn };
let avatar = null;
let camYaw = 0, camPitch = 0.26, camDist = 10.5;
let time = 0, started = false, startT = 0, elapsed = 0;
const keys = Object.create(null);
const remotes = new Map();

/* ══════════════════ AUDIO ══════════════════ */
let actx = null;
function beep(freq, dur = 0.09, type = 'square', vol = 0.05, slide = 0) {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, actx.currentTime);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), actx.currentTime + dur);
    g.gain.setValueAtTime(vol, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
    o.connect(g); g.connect(actx.destination);
    o.start(); o.stop(actx.currentTime + dur + 0.02);
  } catch (e) { /* silencio */ }
}


/* jugando: cualquier toque recupera la pantalla completa si el sistema la sacó */
function recuperarPantalla() {
  if (!played) return;
  if (document.fullscreenElement || document.webkitFullscreenElement) return;
  pantallaCompleta(true);
}
// cualquier toque/tecla vuelve a pedir pantalla completa (sin barra de direcciones)
for (const ev of ['pointerdown', 'touchstart', 'touchend', 'mousedown', 'click', 'keydown']) {
  document.addEventListener(ev, recuperarPantalla, { capture: true, passive: true });
}
addEventListener('focus', recuperarPantalla);

/* al volver de otra app (WhatsApp, cámara, etc.): pantalla completa + tamaño */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  recuperarPantalla();
  setTimeout(recuperarPantalla, 130);
  setTimeout(recuperarPantalla, 420);
  setTimeout(onResize, 150);
  setTimeout(onResize, 500);
});

/* ══════════════════ INSTALAR COMO APP ══════════════════ */
const esSeguro = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
if ('serviceWorker' in navigator && esSeguro) {
  navigator.serviceWorker.register('/sw.js').catch(() => { });
}

let installEvt = null;
const esIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const yaInstalada = () =>
  matchMedia('(display-mode: standalone)').matches ||
  matchMedia('(display-mode: fullscreen)').matches ||
  navigator.standalone === true;

function mostrarBotonInstalar() {
  const btn = $('installBtn');
  if (!btn) return;
  if (yaInstalada()) { btn.style.display = 'none'; return; }
  if (!isTouch) { btn.style.display = 'none'; return; }   // en compu no tiene sentido
  btn.style.display = 'block';
}

addEventListener('beforeinstallprompt', e => {           // Chrome / Android
  e.preventDefault();
  installEvt = e;
  const btn = $('installBtn');
  if (btn) { btn.textContent = '📲 INSTALAR EN EL CELU'; btn.style.display = 'block'; }
});
addEventListener('appinstalled', () => {
  const btn = $('installBtn'); if (btn) btn.style.display = 'none';
  const hi = $('installHint'); if (hi) hi.style.display = 'none';
});

setTimeout(() => {
  mostrarBotonInstalar();
  const btn = $('installBtn'), hint = $('installHint');
  if (!btn) return;
  btn.onclick = async () => {
    if (installEvt) {
      installEvt.prompt();
      const r = await installEvt.userChoice.catch(() => ({}));
      if (r && r.outcome === 'accepted') { btn.style.display = 'none'; if (hint) hint.style.display = 'none'; }
      installEvt = null;
      return;
    }
    // sin prompt nativo → instrucciones según el sistema
    if (hint) {
      hint.style.display = 'block';
      hint.innerHTML = esIOS
        ? 'En <b style="color:#e6edff">iPhone</b>: tocá el botón <b style="color:#e6edff">Compartir</b> (el cuadradito con la flecha, abajo) y elegí <b style="color:#e6edff">“Agregar a pantalla de inicio”</b>.'
        : 'En <b style="color:#e6edff">Android</b>: abrí el menú <b style="color:#e6edff">⋮</b> del navegador y tocá <b style="color:#e6edff">“Instalar app”</b> o <b style="color:#e6edff">“Agregar a pantalla de inicio”</b>.';
    }
  };
}, 600);

/* ══════════════════ PANTALLA COMPLETA ══════════════════ */
function pantallaCompleta(conGiro) {
  const el = document.documentElement;
  if (document.fullscreenElement || document.webkitFullscreenElement) return;
  const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
  if (!req) return;                                   // iPhone: se usa "Agregar a pantalla de inicio"
  try {
    const p = req.call(el, { navigationUI: 'hide' });
    if (p && p.then) p.then(() => { }).catch(() => { });
  } catch (e) { /* sin permiso */ }
}
// OJO: la pantalla completa se pide RECIÉN al entrar a la sala (beginPlay),
// nunca en el menú ni en la pantalla de contraseña.

/* ══════════════════ RED ══════════════════ */
let ws = null, myId = null, roomCode = '', mode = 'ws', pollTimer = null, pollFails = 0;
let myHost = false, accessKey = '', roomKeyValue = '', played = false, kicked = false;
let voiceOpen = false;   // la voz la abre el anfitrión; los demás esperan
const approvals = new Map();   // jugadores esperando que el anfitrión los acepte
const qs = new URLSearchParams(location.search);
let hostToken = (qs.get('h') || '').trim(), canCreate = true;
let adminPass = (qs.get('p') || '').trim() || localStorage.getItem('obby_adminpass') || '';
if (qs.get('p')) localStorage.setItem('obby_adminpass', qs.get('p').trim());

// aplica una lista completa de jugadores (modo HTTP)
function applyPlayers(list) {
  const seen = new Set();
  for (const pl of list) {
    if (pl.id === myId) continue;
    seen.add(pl.id);
    let r = remotes.get(pl.id);
    if (!r) { addRemote(pl); r = remotes.get(pl.id); }
    if (!r) continue;
    r.tx = pl.x; r.ty = pl.y; r.tz = pl.z;
    r.try_ = pl.r || 0;
    r.prog = pl.prog || 0;
    if (!!pl.voice !== r.voice) {
      r.voice = !!pl.voice;
      if (r.voice && voice.on) toast(`🎧 ${r.name} entró al chat de voz`);
    }
    if (pl.fin && !r.finished) { r.finished = true; r.time = pl.time || 0; }
  }
  syncVoicePeers();
  for (const id of [...remotes.keys()]) if (!seen.has(id)) removeRemote(id);
}

function ahoraSoyAnfitrion(esHost, pend) {
  const era = myHost;
  myHost = !!esHost;
  if (myHost && !era) { toast('👑 Ahora sos el anfitrión'); setApprovals(pend || []); }
  else if (!myHost && era) { toast('👑 El anfitrión volvió a la sala'); setApprovals([]); }
  updateVoiceUI();
  renderList();
}

function wireWs(socket) {
  socket.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.t === 'j') {
      addRemote(m.p); toast(`${m.p.name} se unió`); beep(520, 0.07, 'sine', 0.04); renderList();
    } else if (m.t === 'l') { removeRemote(m.id); renderList(); }
    else if (m.t === 'approved') { hideWaiting(); beginPlay(); }
    else if (m.t === 'rejected') { showRejected(m.msg); }
    else if (m.t === 'pending') { addApproval(m.p); }
    else if (m.t === 'youAreHost') { ahoraSoyAnfitrion(true, m.pend); }
    else if (m.t === 'hostNow') { ahoraSoyAnfitrion(!!m.host, m.pend); }
    else if (m.t === 'voice') {
      const r = remotes.get(m.id);
      if (r) r.voice = !!m.on;
      if (m.id !== myId) {
        if (m.on) toast(`🎧 ${m.name} entró al chat de voz`);
        renderList(); syncVoicePeers();
      }
    } else if (m.t === 'voiceOpen') { setVozAbierta(!!m.open, m.motivo); }
    else if (m.t === 'voiceBlocked') {
      updateVoiceUI();
      toast('🔒 El chat de voz lo abre el anfitrión. Esperá a que lo active.');
    } else if (m.t === 'voicePeers') {
      syncVoicePeers();
    } else if (m.t === 'sig') {
      handleSig(m.from, m.data);
    } else if (m.t === 'p') {
      const r = remotes.get(m.id);
      if (r) { r.tx = m.x; r.ty = m.y; r.tz = m.z; r.try_ = m.r || 0; r.prog = m.p || 0; }
    } else if (m.t === 'fin') {
      const r = remotes.get(m.id);
      if (r) { r.finished = true; r.time = m.time; }
      if (m.id !== myId) toast(`🏁 ${m.name} llegó en ${fmt(m.time)}`);
      beep(880, 0.12, 'sine', 0.05); renderList();
    }
  };
  socket.onclose = () => {
    if (mode !== 'ws' || kicked || !played) return;   // rechazado o en el menú: no reconectar
    toast('Conexión perdida · pasando a modo HTTP');
    fallbackHttp();
  };
}

// intenta WebSocket; si el proxy lo bloquea, usa HTTP
function tryWS(name, code, key, roomKey) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    let socket;
    try { socket = new WebSocket(`${proto}://${location.host}/ws${location.search}`); }
    catch (e) { return reject(e); }
    const timer = setTimeout(() => {
      if (settled) return; settled = true;
      try { socket.close(); } catch (e) { }
      reject(new Error('ws timeout'));
    }, 4000);
    socket.onopen = () => socket.send(JSON.stringify({ t: 'join', name, code, key, roomKey, host: hostToken, hostPass: adminPass }));
    socket.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.t === 'err') {
        settled = true; clearTimeout(timer); try { socket.close(); } catch (e) { }
        const err = new Error(m.msg || 'El servidor rechazó la entrada'); err.fromServer = true;
        return reject(err);
      }
      if (m.t !== 'joined') return;
      settled = true; clearTimeout(timer);
      ws = socket; mode = 'ws'; myId = m.id; roomCode = m.code;
      document.getElementById('code').textContent = roomCode;
      myHost = !!m.host; P.color = m.color || P.color;
      voiceOpen = !!m.voiceOpen; voice.on = false;
      $('code').textContent = roomCode;
      if (m.roomKey) roomKeyValue = m.roomKey;
      for (const pl of m.players) addRemote(pl);
      wireWs(socket);
      resolve({ pending: !!m.pending });
    };
    socket.onerror = () => { if (!settled) { settled = true; clearTimeout(timer); reject(new Error('ws error')); } };
    socket.onclose = () => { if (!settled) { settled = true; clearTimeout(timer); reject(new Error('ws close')); } };
  });
}

async function joinHttp(name, code, key, roomKey) {
  const r = await fetch('/api/join', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, code, key, roomKey, host: hostToken, hostPass: adminPass }),
  });
  const m = await r.json();
  if (m.err) { const e = new Error(m.err); e.fromServer = true; throw e; }
  mode = 'http'; myId = m.id; roomCode = m.code; P.color = m.color;
  myHost = !!m.host; voiceOpen = !!m.voiceOpen; voice.on = false;
  document.getElementById('code').textContent = roomCode;
  if (m.roomKey) roomKeyValue = m.roomKey;
  applyPlayers(m.players || []);
  startPolling();
  return { pending: !!m.pending };
}

function startPolling() {
  if (pollTimer) return;
  pollTimer = setInterval(async () => {
    if (!myId) return;
    try {
      const r = await fetch('/api/sync', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          id: myId, code: roomCode,
          x: +P.x.toFixed(2), y: +P.y.toFixed(2), z: +P.z.toFixed(2),
          r: +P.ry.toFixed(2), p: progress(), fin: P.finished ? 1 : 0, time: P.finishTime,
          voice: voice.on,
        }),
      });
      const m = await r.json();
      pollFails = 0;
      if (m.gone) {
        myId = null;
        if (m.rejected) showRejected(m.rejected);
        else toast('Se perdió la sala');
        return;
      }
      applyPlayers(m.players || []);
      if (m.pending === false && !played) { hideWaiting(); beginPlay(); }
      if (m.pend) setApprovals(m.pend);
      if (m.sig) for (const sg of m.sig) {
        if (sg.t === 'sig') handleSig(sg.from, sg.data);
        else if (sg.t === 'approved') { hideWaiting(); beginPlay(); }
        else if (sg.t === 'rejected') showRejected(sg.msg);
        else if (sg.t === 'pending') addApproval(sg.p);
        else if (sg.t === 'youAreHost') { ahoraSoyAnfitrion(true, sg.pend); }
        else if (sg.t === 'hostNow') { ahoraSoyAnfitrion(!!sg.host, sg.pend); }
        else if (sg.t === 'voiceOpen') { setVozAbierta(!!sg.open, sg.motivo); }
      }
    } catch (e) {
      if (++pollFails === 6) toast('Sin conexión con el servidor');
    }
  }, 110);
}

// si el WS se cae estando en partida, seguimos por HTTP
async function fallbackHttp() {
  if (mode === 'http') return;
  mode = 'http';
  for (const id of [...remotes.keys()]) removeRemote(id);
  try { await joinHttp(P.name || 'Jugador', roomCode || '', accessKey, roomKeyValue); }
  catch (e) { toast('No se pudo reconectar'); }
}

async function connect(name, code, key, roomKey, onOk, onErr) {
  if (qs.get('http') === '1') {          // forzar transporte HTTP (útil si un proxy bloquea WS)
    try { const r = await joinHttp(name, code, key, roomKey); onOk(r); }
    catch (e) { onErr(e.message || 'No se pudo conectar'); }
    return;
  }
  try {
    const r = await tryWS(name, code, key, roomKey);
    onOk(r);
  } catch (wsErr) {
    if (wsErr.fromServer) return onErr(wsErr.message);
    // el proxy puede bloquear WebSocket → probamos HTTP
    try {
      const r = await joinHttp(name, code, key, roomKey);
      onOk(r);
    } catch (e) {
      if (e.fromServer) return onErr(e.message);
      onErr(e.message && e.message.length < 60 && !/ws/.test(e.message) ? e.message : 'No se pudo conectar');
    }
  }
}

let sendAcc = 0;
function sendPos() {
  if (mode !== 'ws' || !ws || ws.readyState !== 1 || !myId) return;
  ws.send(JSON.stringify({
    t: 'p',
    x: +P.x.toFixed(2), y: +P.y.toFixed(2), z: +P.z.toFixed(2),
    r: +P.ry.toFixed(2), p: progress(), f: P.finished ? 1 : 0,
  }));
}

function addRemote(pl) {
  if (pl.id === myId) { P.name = pl.name; P.color = pl.color; return; }
  if (remotes.has(pl.id)) return;
  const av = makeAvatar(pl.color, pl.name);
  av.group.position.set(pl.x, pl.y - PH.hy, pl.z);
  scene.add(av.group);
  remotes.set(pl.id, {
    id: pl.id, name: pl.name, color: pl.color, av,
    x: pl.x, y: pl.y, z: pl.z, tx: pl.x, ty: pl.y, tz: pl.z,
    ry: 0, try_: 0, walk: 0, finished: false, time: 0, prog: 0,
  });
  renderList();
}

function removeRemote(id) {
  const r = remotes.get(id);
  if (!r) return;
  scene.remove(r.av.group);
  r.av.group.traverse(o => { if (o.material && o.material.map) o.material.map.dispose(); });
  remotes.delete(id);
  syncVoicePeers();
}

/* ══════════════════ FÍSICA ══════════════════ */
const solidAt = (px, py, pz, b) =>
  Math.abs(px - b.cx) < b.hx + PH.hx &&
  Math.abs(py - b.cy) < b.hy + PH.hy &&
  Math.abs(pz - b.cz) < b.hz + PH.hz;

// el área de juego va rotada 90° en el celu parado: hay que girar lo que hace el dedo
function areaRotada() {
  const app = document.getElementById('app');
  return !!(app && app.classList.contains('playing') &&
    matchMedia('(orientation:portrait) and (pointer:coarse)').matches);
}
function aEspacioJuego(dx, dy) {
  return areaRotada() ? { x: dy, y: -dx } : { x: dx, y: dy };
}

function wishDir() {
  let ix = 0, iz = 0;
  if (keys['w'] || keys['arrowup']) iz += 1;
  if (keys['s'] || keys['arrowdown']) iz -= 1;
  if (keys['a'] || keys['arrowleft']) ix -= 1;
  if (keys['d'] || keys['arrowright']) ix += 1;
  if (touch.active) { ix += touch.x; iz += touch.y; }
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
  const rx = -Math.cos(camYaw), rz = Math.sin(camYaw);   // derecha real de la cámara
  let dx = fx * iz + rx * ix;
  let dz = fz * iz + rz * ix;
  const len = Math.hypot(dx, dz);
  if (len > 1) { dx /= len; dz /= len; }
  return { dx, dz, len: Math.min(1, len) };
}

function die(reason) {
  if (P.finished) return;
  P.deaths++;
  P.x = cp.x; P.y = cp.y + 0.9; P.z = cp.z;
  P.vx = P.vy = P.vz = 0;
  P.ground = null;
  beep(180, 0.18, 'sawtooth', 0.06, -120);
  toast(reason || '¡Uy! Volvés al checkpoint');
  updateHUD();
}

function step(dt) {
  const want = wishDir();
  if (want.len > 0.05 && !started && !P.finished) { started = true; startT = performance.now(); }

  // aceleración horizontal
  const accel = P.ground ? 20 : 7;
  const tvy = want.dx * SPEED, tvz = want.dz * SPEED;
  P.vx += (tvy - P.vx) * Math.min(1, dt * accel);
  P.vz += (tvz - P.vz) * Math.min(1, dt * accel);

  // salto con buffer + coyote
  P.jumpBuf -= dt; P.coyote -= dt;
  if (P.jumpBuf > 0 && P.coyote > 0) {
    P.vy = JUMP; P.coyote = 0; P.jumpBuf = 0; P.ground = null;
    beep(430, 0.07, 'square', 0.035, 180);
  }

  P.vy -= G * dt;
  if (P.vy < -48) P.vy = -48;

  // arrastre de plataforma móvil
  if (P.ground && P.ground.move) {
    P.x += P.ground.dx || 0; P.y += P.ground.dy || 0; P.z += P.ground.dz || 0;
  }

  // ── eje Y ──
  P.y += P.vy * dt;
  let ground = null;
  for (const b of level.boxes) {
    if (b.kind === 'deadly' || b.state === 'gone') continue;
    if (!solidAt(P.x, P.y, P.z, b)) continue;
    if (P.vy <= 0) {
      P.y = b.cy + b.hy + PH.hy;
      ground = b;
      if (b.kind === 'bouncy') { P.vy = b.bounce; ground = null; beep(760, 0.1, 'sine', 0.06, -260); }
      else P.vy = 0;
    } else {
      P.y = b.cy - b.hy - PH.hy; P.vy = 0;
    }
  }
  P.ground = ground;
  if (ground) P.coyote = 0.1;

  // ── eje X ──
  P.x += P.vx * dt;
  for (const b of level.boxes) {
    if (b.kind === 'deadly' || b.state === 'gone') continue;
    if (!solidAt(P.x, P.y, P.z, b)) continue;
    P.x = P.vx > 0 ? b.cx - b.hx - PH.hx : b.cx + b.hx + PH.hx;
    P.vx = 0;
  }
  // ── eje Z ──
  P.z += P.vz * dt;
  for (const b of level.boxes) {
    if (b.kind === 'deadly' || b.state === 'gone') continue;
    if (!solidAt(P.x, P.y, P.z, b)) continue;
    P.z = P.vz > 0 ? b.cz - b.hz - PH.hz : b.cz + b.hz + PH.hz;
    P.vz = 0;
  }

  // ── peligros ──
  for (const b of level.boxes) {
    if (b.kind !== 'deadly' || b.state === 'gone') continue;
    if (solidAt(P.x, P.y, P.z, b)) { die('¡Te dio un obstáculo!'); return; }
  }
  if (P.y < -34) { die('Te caíste'); return; }

  // ── checkpoints / meta / plataformas frágiles ──
  for (const b of level.boxes) {
    if (b.state === 'gone') continue;
    const touch = Math.abs(P.x - b.cx) < b.hx + PH.hx && Math.abs(P.z - b.cz) < b.hz + PH.hz &&
      P.y - PH.hy < b.cy + b.hy + 0.25 && P.y + PH.hy > b.cy - b.hy;

    if (b.kind === 'checkpoint' && touch) {
      const nx = b.cx, ny = b.cy + b.hy + 1.0, nz = b.cz;
      if (Math.hypot(cp.x - nx, cp.z - nz) > 1 || cp.y !== ny) {
        cp = { x: nx, y: ny, z: nz };
        toast('✓ Checkpoint');
        beep(660, 0.1, 'sine', 0.05, 220);
      }
    }
    if (b.kind === 'finish' && touch && !P.finished) {
      P.finished = true;
      P.finishTime = elapsed;
      if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'fin', time: elapsed, name: P.name }));
      showWin();
      return;
    }
    if (b.kind === 'fall') {
      if (P.ground === b && b.state === 'idle') {
        b.timer += dt;
        if (b.timer > 0.5) { b.state = 'gone'; b.timer = 0; b.mesh.visible = false; beep(300, 0.1, 'triangle', 0.04, -150); }
        else {
          const k = 1 - b.timer / 0.5;
          b.mesh.scale.set(b.hx * 2 * (0.94 + 0.06 * k), b.hy * 2, b.hz * 2 * (0.94 + 0.06 * k));
        }
      }
    }
  }
  // plataformas frágiles que reaparecen
  for (const b of level.boxes) {
    if (b.kind !== 'fall') continue;
    if (b.state === 'gone') {
      b.timer += dt;
      if (b.timer > 2.4) {
        b.state = 'idle'; b.timer = 0; b.mesh.visible = true;
        b.mesh.scale.set(b.hx * 2, b.hy * 2, b.hz * 2);
      }
    } else if (b.timer > 0) {
      b.timer = Math.max(0, b.timer - dt * 2.2);
      if (b.timer === 0) b.mesh.scale.set(b.hx * 2, b.hy * 2, b.hz * 2);
    }
  }
}

function updateMovingBoxes(dt) {
  for (const b of level.boxes) {
    if (!b.move) continue;
    const px = b.cx, py = b.cy, pz = b.cz;
    const m = b.move;
    if (m.type === 'linear') {
      const off = Math.sin(time * m.speed + b.phase) * m.amp;
      if (m.axis === 'x') b.cx = b.baseX + off;
      else if (m.axis === 'y') b.cy = b.baseY + off;
      else b.cz = b.baseZ + off;
    } else if (m.type === 'orbit') {
      const a = time * m.speed + b.phase;
      b.cx = b.baseX + Math.cos(a) * m.radius;
      b.cz = b.baseZ + Math.sin(a) * m.radius;
    }
    b.dx = b.cx - px; b.dy = b.cy - py; b.dz = b.cz - pz;
    b.mesh.position.set(b.cx, b.cy, b.cz);
  }
}

/* ══════════════════ CÁMARA ══════════════════ */
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
let camInit = false;

function updateCamera(dt) {
  const cp_ = Math.cos(camPitch), sp = Math.sin(camPitch);
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
  const tx = P.x - fx * camDist * cp_;
  const ty = P.y + 1.6 + camDist * sp;
  const tz = P.z - fz * camDist * cp_;

  if (!camInit) { camPos.set(tx, ty, tz); camInit = true; }
  const k = 1 - Math.exp(-14 * dt);
  camPos.lerp(new THREE.Vector3(tx, ty, tz), k);
  camera.position.copy(camPos);
  camLook.lerp(new THREE.Vector3(P.x, P.y + 1.1, P.z), 1 - Math.exp(-16 * dt));
  camera.lookAt(camLook);
}

function updateShadow() {
  let best = -Infinity;
  for (const b of level.boxes) {
    if (b.kind === 'deadly' || b.state === 'gone') continue;
    const top = b.cy + b.hy;
    if (top > P.y - PH.hy - 0.05) continue;
    if (Math.abs(P.x - b.cx) < b.hx + 0.35 && Math.abs(P.z - b.cz) < b.hz + 0.35) {
      if (top > best) best = top;
    }
  }
  if (best === -Infinity) { shadow.visible = false; return; }
  const h = P.y - PH.hy - best;
  shadow.visible = true;
  shadow.position.set(P.x, best + 0.03, P.z);
  const s = Math.max(0.45, 1 - h / 26);
  shadow.scale.setScalar(s * 1.1);
  shadowMat.opacity = 0.36 * s;
}

/* ══════════════════ LOOP ══════════════════ */
let last = performance.now(), acc = 0, running = false;
const FIXED = 1 / 120;

function loop(now) {
  requestAnimationFrame(loop);
  const dtReal = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!running) { renderer.render(scene, camera); return; }

  time += dtReal;
  if (started && !P.finished) elapsed = (performance.now() - startT) / 1000;

  updateMovingBoxes(dtReal);

  acc += dtReal;
  let steps = 0;
  while (acc >= FIXED && steps < 6) { step(FIXED); acc -= FIXED; steps++; }
  if (steps === 6) acc = 0;

  // avatar propio
  if (avatar) {
    avatar.group.position.set(P.x, P.y - PH.hy, P.z);
    const want = wishDir();
    if (want.len > 0.05) P.ry = Math.atan2(want.dx, want.dz);
    // rotación suave sin saltos
    let d = ((P.ry - avatar.group.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    avatar.group.rotation.y += d * Math.min(1, dtReal * 18);

    const spd = Math.hypot(P.vx, P.vz);
    if (P.ground && spd > 0.6) P.walk += dtReal * (6 + spd * 0.9);
    const swing = P.ground ? Math.sin(P.walk) * Math.min(1, spd / SPEED) * 0.85 : 0.35;
    const tuck = P.ground ? 0 : 0.5;
    avatar.legs[0].rotation.x = P.ground ? swing : -tuck;
    avatar.legs[1].rotation.x = P.ground ? -swing : tuck * 0.6;
    avatar.arms[0].rotation.x = P.ground ? -swing * 0.85 : -1.1;
    avatar.arms[1].rotation.x = P.ground ? swing * 0.85 : -1.1;
  }

  // remotos
  for (const r of remotes.values()) {
    r.x += (r.tx - r.x) * Math.min(1, dtReal * 12);
    r.y += (r.ty - r.y) * Math.min(1, dtReal * 12);
    r.z += (r.tz - r.z) * Math.min(1, dtReal * 12);
    r.av.group.position.set(r.x, r.y - PH.hy, r.z);
    let d = ((r.try_ - r.av.group.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    r.av.group.rotation.y += d * Math.min(1, dtReal * 12);
    const moving = Math.hypot(r.tx - r.x, r.tz - r.z) > 0.02;
    if (moving) r.walk += dtReal * 9;
    const sw = moving ? Math.sin(r.walk) * 0.7 : 0;
    r.av.legs[0].rotation.x = sw; r.av.legs[1].rotation.x = -sw;
    r.av.arms[0].rotation.x = -sw; r.av.arms[1].rotation.x = sw;
  }

  updateCamera(dtReal);
  updateShadow();
  renderer.render(scene, camera);

  // HUD
  sendAcc += dtReal;
  if (sendAcc > 0.066) { sendAcc = 0; sendPos(); }
  hudAcc += dtReal;
  if (hudAcc > 0.1) { hudAcc = 0; updateHUD(); updateVoiceLevels(); }
  listAcc += dtReal;
  if (listAcc > 0.5) { listAcc = 0; renderList(); }
}
let hudAcc = 0, listAcc = 0;

/* ══════════════════ HUD ══════════════════ */
const $ = id => document.getElementById(id);
const fmt = t => {
  const m = Math.floor(t / 60), s = t % 60;
  return m ? `${m}:${s.toFixed(2).padStart(5, '0')}` : s.toFixed(2);
};
const progress = () => {
  const p = (P.z - level.startZ) / (level.endZ - level.startZ);
  return Math.max(0, Math.min(1, p));
};

function updateHUD() {
  $('time').textContent = started ? fmt(elapsed) : '0.00';
  $('meta').textContent = P.deaths === 1 ? '1 muerte' : `${P.deaths} muertes`;
  const pct = Math.round(progress() * 100);
  $('progFill').style.width = (P.finished ? 100 : pct) + '%';
  $('progPct').textContent = (P.finished ? 100 : pct) + '%';
}

function renderList() {
  const el = $('list');
  const rows = [];
  rows.push({ id: myId || 'me', name: P.name || 'Vos', color: P.color, me: true, prog: progress(), finished: P.finished, time: P.finishTime });
  for (const r of remotes.values()) rows.push({ id: r.id, name: r.name, color: r.color, me: false, prog: r.prog, finished: r.finished, time: r.time });
  rows.sort((a, b) => (b.finished ? 1 : 0) - (a.finished ? 1 : 0) || b.prog - a.prog);
  el.innerHTML = rows.map(r => `
    <div class="prow ${r.me ? 'you' : ''}" data-pid="${escapeHtml(r.id)}">
      <span class="dot" style="background:#${r.color.toString(16).padStart(6, '0')}"></span>
      <span class="nm">${escapeHtml(r.name)}${r.me ? ' (vos)' : ''}</span>
      <span class="spk"></span>
      <span class="pc ${r.finished ? 'fin' : ''}">${r.finished ? '🏁' + fmt(r.time) : Math.round(r.prog * 100) + '%'}</span>
    </div>`).join('');
  updateVoiceDots();
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let toastT = null;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('on'), 1900);
}

function showWin() {
  $('win').classList.add('on');
  $('winTime').textContent = fmt(P.finishTime);
  const all = [{ name: P.name || 'Vos', time: P.finishTime, me: true }];
  for (const r of remotes.values()) if (r.finished) all.push({ name: r.name, time: r.time });
  all.sort((a, b) => a.time - b.time);
  $('ranking').innerHTML = all.length > 1
    ? all.map((r, i) => `<div class="rk"><span class="pos">${i + 1}</span>${escapeHtml(r.name)}${r.me ? ' (vos)' : ''}<span class="t">${fmt(r.time)}</span></div>`).join('')
    : '';
  $('winSub').textContent = `Tiempo total · ${P.deaths} ${P.deaths === 1 ? 'caída' : 'caídas'}`;
  beep(660, 0.12, 'sine', 0.06);
  setTimeout(() => beep(880, 0.16, 'sine', 0.06), 120);
  setTimeout(() => beep(1180, 0.22, 'sine', 0.05), 260);
}


/* ══════════════════ CHAT DE VOZ (WebRTC mesh) ══════════════════ */
const voice = {
  on: false, muted: false, spk: true,
  stream: null, ctx: null, localAnalyser: null, localSpeaking: false,
  peers: new Map(),     // id -> { pc, audio, analyser, pending[] }
  early: new Map(),     // candidatos que llegaron antes que la oferta
  speaking: new Map(),  // id -> bool
};

const ICE = {
  iceServers: [{
    urls: [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun.cloudflare.com:3478',
    ],
  }],
};

function audioCtx() {
  if (!voice.ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    voice.ctx = new AC();
  }
  if (voice.ctx.state === 'suspended') voice.ctx.resume().catch(() => { });
  return voice.ctx;
}

function makeAnalyser(stream) {
  try {
    const ctx = audioCtx();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    an.smoothingTimeConstant = 0.55;
    src.connect(an);
    return an;
  } catch (e) { return null; }
}

function levelOf(an) {
  if (!an) return 0;
  const buf = new Uint8Array(an.fftSize);
  an.getByteTimeDomainData(buf);
  let sum = 0;
  for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
  return Math.sqrt(sum / buf.length);
}

function sendSig(to, data) {
  if (mode === 'ws' && ws && ws.readyState === 1) {
    ws.send(JSON.stringify({ t: 'sig', to, data }));
  } else {
    fetch('/api/sig', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: myId, code: roomCode, to, data }),
    }).catch(() => { });
  }
}

function sendVoiceState(on) {
  if (mode === 'ws' && ws && ws.readyState === 1) {
    ws.send(JSON.stringify({ t: 'voice', on }));
  } else {
    fetch('/api/sync', {
      method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ id: myId, code: roomCode, voice: on, x: P.x, y: P.y, z: P.z }),
    }).catch(() => { });
  }
}

function createPeer(id, initiator) {
  const pc = new RTCPeerConnection(ICE);
  const peer = { pc, audio: null, analyser: null, pending: [] };
  voice.peers.set(id, peer);

  if (voice.stream) for (const tr of voice.stream.getTracks()) pc.addTrack(tr, voice.stream);

  pc.onicecandidate = e => { if (e.candidate) sendSig(id, { cand: e.candidate }); };

  pc.ontrack = e => {
    const stream = e.streams[0];
    if (!peer.audio) {
      const el = document.createElement('audio');
      el.autoplay = true; el.playsInline = true; el.style.display = 'none';
      document.body.appendChild(el);
      peer.audio = el;
    }
    peer.audio.srcObject = stream;
    peer.audio.muted = !voice.spk;
    peer.audio.play().catch(() => { });
    peer.analyser = makeAnalyser(stream);
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed') {
      const r = remotes.get(id);
      toast(`🎧 No se pudo conectar el chat de voz con ${r ? r.name : 'un jugador'}`);
    }
  };

  // candidatos que llegaron antes de que existiera la conexión
  for (const c of (voice.early.get(id) || [])) pc.addIceCandidate(c).catch(() => { });
  voice.early.delete(id);

  if (initiator) {
    pc.createOffer()
      .then(o => pc.setLocalDescription(o))
      .then(() => sendSig(id, { sdp: pc.localDescription }))
      .catch(() => { });
  }
  return peer;
}

function closePeer(id) {
  const p = voice.peers.get(id);
  if (!p) return;
  try { p.pc.close(); } catch (e) { }
  if (p.audio) { p.audio.srcObject = null; p.audio.remove(); }
  voice.peers.delete(id);
  voice.speaking.delete(id);
}

async function handleSig(from, data) {
  if (!voice.on || !data) return;
  let peer = voice.peers.get(from);
  try {
    if (data.sdp) {
      if (data.sdp.type === 'offer') {
        if (!peer) peer = createPeer(from, false);
        await peer.pc.setRemoteDescription(data.sdp);
        for (const c of peer.pending) await peer.pc.addIceCandidate(c).catch(() => { });
        peer.pending = [];
        const ans = await peer.pc.createAnswer();
        await peer.pc.setLocalDescription(ans);
        sendSig(from, { sdp: peer.pc.localDescription });
      } else if (data.sdp.type === 'answer' && peer) {
        await peer.pc.setRemoteDescription(data.sdp);
        for (const c of peer.pending) await peer.pc.addIceCandidate(c).catch(() => { });
        peer.pending = [];
      }
    } else if (data.cand) {
      if (peer && peer.pc.remoteDescription && peer.pc.remoteDescription.type) {
        await peer.pc.addIceCandidate(data.cand).catch(() => { });
      } else if (peer) {
        peer.pending.push(data.cand);
      } else {
        const q = voice.early.get(from) || [];
        if (q.length < 60) q.push(data.cand);
        voice.early.set(from, q);
      }
    }
  } catch (e) { /* ignore */ }
}

// decide quién inicia cada conexión: siempre el id más chico (evita choques)
function syncVoicePeers() {
  if (!voice.on) {
    for (const id of [...voice.peers.keys()]) closePeer(id);
    return;
  }
  for (const r of remotes.values()) {
    const want = r.voice;
    const has = voice.peers.has(r.id);
    if (want && !has && myId && myId < r.id) createPeer(r.id, true);
    else if (!want && has) closePeer(r.id);
  }
  for (const id of [...voice.peers.keys()]) if (!remotes.has(id)) closePeer(id);
}

async function joinVoice() {
  if (voice.on) return;
  if (!myHost && !voiceOpen) { toast('🔒 El anfitrión todavía no abrió el chat de voz'); return; }
  const btn = $('voiceJoin');
  btn.classList.add('asking');
  btn.textContent = 'CONECTANDO...';
  toast('🎧 Conectando al chat de voz…');

  // pedimos el micrófono, pero sin quedarnos colgados: si en 6 s no responde, entramos igual
  const pedirMic = async () => {
    try { return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e1) { try { return await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e2) { return null; } }
  };
  let stream = null;
  try {
    stream = await Promise.race([
      pedirMic(),
      new Promise(r => setTimeout(() => r(null), 6000)),
    ]);
  } catch (e) { stream = null; }

  try {
    voice.stream = stream || null;
    voice.on = true;
    voice.muted = !voice.stream;
    try { voice.spk = localStorage.getItem('obby_spk') !== '0'; } catch (e) { voice.spk = true; }
    try { audioCtx(); } catch (e) { }
    voice.localAnalyser = voice.stream ? makeAnalyser(voice.stream) : null;
    if (voice.stream) voice.stream.getAudioTracks().forEach(t => { t.enabled = true; });
    sendVoiceState(true);
    applySpeaker();
  } catch (e) {
    console.warn('voz', e);
  }
  btn.classList.remove('asking');
  updateVoiceUI();
  try { syncVoicePeers(); renderList(); } catch (e) { }
  if (!voice.on) { toast('No se pudo abrir el chat de voz, probá de nuevo'); return; }
  toast(voice.stream
    ? '🟢 CHAT DE VOZ ACTIVO · usá auriculares para evitar eco'
    : '🟢 CHAT DE VOZ ACTIVO · sin micrófono, solo escuchás');
}

function leaveVoice(silencioso) {
  if (!voice.on) return;
  for (const id of [...voice.peers.keys()]) closePeer(id);
  if (voice.stream) voice.stream.getTracks().forEach(t => t.stop());
  voice.stream = null; voice.localAnalyser = null;
  voice.on = false; voice.muted = false;
  sendVoiceState(false);
  updateVoiceUI();
  renderList();
  if (!silencioso) toast('Saliste del chat de voz');
}

function applyMicState() {
  if (!voice.stream) return;
  voice.stream.getAudioTracks().forEach(t => { t.enabled = !voice.muted; });
}

/* micrófono propio: V o el botón del mic */
function setMuted(m) {
  if (!voice.stream && !m) { toast('No hay micrófono: estás escuchando el chat de voz'); return; }
  voice.muted = m;
  applyMicState();
  updateVoiceUI();
  toast(m ? '🔇 Micrófono apagado' : '🎤 Micrófono prendido');
}

/* sonido de los DEMÁS: M o el botón del parlante */
function applySpeaker() {
  for (const [, p] of voice.peers) if (p.audio) p.audio.muted = !voice.spk;
  try { localStorage.setItem('obby_spk', voice.spk ? '1' : '0'); } catch (e) { }
}

function setSpeaker(on) {
  voice.spk = on;
  applySpeaker();
  updateVoiceUI();
  toast(on ? '🔊 Escuchás a los demás' : '🔈 Silenciaste a los demás (vos seguís hablando)');
}

/* el anfitrión abre/cierra la voz para toda la sala */
function setVozAbierta(abrir, motivo) {
  const antes = voiceOpen;
  voiceOpen = !!abrir;
  if (!voiceOpen && !myHost && voice.on) {
    leaveVoice(true);
    toast(motivo ? '🔇 Se cerró el chat de voz: ' + motivo : '🔇 El anfitrión cerró el chat de voz');
  }
  if (!antes && voiceOpen && !myHost) toast('🎧 El anfitrión abrió el chat de voz');
  updateVoiceUI();
}

function updateVoiceUI() {
  const join = $('voiceJoin'), live = $('voiceLive');
  if (!join || !live) return;
  join.style.display = voice.on ? 'none' : 'flex';
  live.style.display = voice.on ? 'flex' : 'none';
  const puede = myHost || voiceOpen;
  join.classList.toggle('locked', !puede);
  join.textContent = myHost
    ? (voiceOpen ? '🎧 ENTRAR AL CHAT DE VOZ' : '🎧 ABRIR CHAT DE VOZ')
    : (puede ? '🎧 UNIRSE AL CHAT DE VOZ' : '🔒 CHAT DE VOZ CERRADO');
  const mic = $('micBtn'), spk = $('spkBtn');
  if (mic) { mic.classList.toggle('off', voice.muted); mic.title = voice.muted ? 'Micrófono apagado — tocá para prender (V)' : 'Micrófono prendido — tocá para apagar (V)'; }
  if (spk) { spk.classList.toggle('off', !voice.spk); spk.title = voice.spk ? 'Escuchás a los demás — tocá para silenciarlos (M)' : 'Silenciaste a los demás — tocá para escucharlos (M)'; }
  $('voiceState').textContent = (voice.muted ? 'Mic apagado' : 'Mic prendido') + (voice.spk ? '' : ' · sin sonido');
  const badge = $('voiceBadge');
  if (badge) {
    let txt = 'CHAT DE VOZ ACTIVO';
    if (!voice.stream) txt += ' · SOLO ESCUCHÁS';
    else if (voice.muted) txt += ' · MIC APAGADO';
    if (!voice.spk) txt += ' · SIN SONIDO';
    badge.className = (!voice.stream ? 'sinmic' : '') + (!voice.spk ? ' mudo' : '');
    badge.innerHTML = '<span class="bdot"></span>' + txt;
  }
}

function updateVoiceDots() {
  for (const el of document.querySelectorAll('#list .prow')) {
    const spk = el.querySelector('.spk');
    if (!spk) continue;
    const id = el.dataset.pid;
    const mine = id === myId || id === 'me';
    const r = remotes.get(id);
    const inV = mine ? voice.on : !!(r && r.voice);
    const loud = mine ? voice.localSpeaking : !!voice.speaking.get(id);
    spk.classList.toggle('in', inV && !loud);
    spk.classList.toggle('on', inV && loud);
  }
}

// niveles de audio (para el indicador de "está hablando")
function updateVoiceLevels() {
  voice.localSpeaking = voice.on && !voice.muted && levelOf(voice.localAnalyser) > 0.022;
  for (const [id, p] of voice.peers) {
    voice.speaking.set(id, p.analyser ? levelOf(p.analyser) > 0.018 : false);
  }
  updateVoiceDots();
}

/* ── botones ── */
$('voiceJoin').onclick = () => joinVoice();
$('micBtn').onclick = () => { if (!voice.on) return joinVoice(); setMuted(!voice.muted); };
$('spkBtn').onclick = () => { if (!voice.on) return joinVoice(); setSpeaker(!voice.spk); };
$('voiceLeave').onclick = () => leaveVoice();
addEventListener('beforeunload', () => { if (voice.on) sendVoiceState(false); });

/* ══════════════════ INPUT ══════════════════ */
const isTouch = matchMedia('(pointer:coarse)').matches;

addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (k === 'v' && !e.repeat && voice.on) setMuted(!voice.muted);
  if (k === 'm' && !e.repeat && voice.on) setSpeaker(!voice.spk);
  if (k === 'q') camYaw += 0.055;                 // girar la vista con el teclado
  if (k === 'e') camYaw -= 0.055;
  if (k === ' ' || k === 'spacebar') { P.jumpBuf = 0.13; e.preventDefault(); }
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
});
addEventListener('keyup', e => {
  const k = e.key.toLowerCase();
  keys[k] = false;
});
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

/* ── MIRA CON EL MOUSE, sin bloquear nada ──
   Movés el mouse y la vista gira; si querés, también podés mantener apretado y arrastrar.
   El mouse queda libre: podés tocar cualquier botón del juego cuando quieras. */
let hintTimer = null;
function mostrarHintMouse() {
  const h = $('hint');
  if (!h) return;
  if (isTouch || !running) { h.style.display = 'none'; return; }
  h.style.display = 'block';
  h.style.opacity = 1;
  h.innerHTML = 'PARA MIRAR: mantené apretado y arrastrá · también <b>Q</b> / <b>E</b> · el mouse queda libre para los botones';
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => { h.style.opacity = 0; }, 6000);
}
function ocultarHintMouse() { const h = $('hint'); if (h) { h.style.display = 'none'; } }

function moverVista(dx, dy, sens) {
  camYaw -= dx * sens;
  camPitch = Math.max(-0.25, Math.min(1.15, camPitch + dy * sens * 0.72));
}

// el mouse queda libre (podés tocar cualquier botón); para mirar: mantené apretado y arrastrá
let dragging = false, lastX = 0, lastY = 0;
canvas.addEventListener('mousedown', e => {
  if (!running || isTouch) return;
  dragging = true; lastX = e.clientX; lastY = e.clientY;
  canvas.style.cursor = 'grabbing';
});
addEventListener('mouseup', () => { dragging = false; canvas.style.cursor = ''; });
addEventListener('mousemove', e => {
  if (!dragging || isTouch) return;
  moverVista(e.clientX - lastX, e.clientY - lastY, 0.0075);
  lastX = e.clientX; lastY = e.clientY;
}, { passive: true });
// por si soltás el botón fuera de la ventana
addEventListener('blur', () => { dragging = false; canvas.style.cursor = ''; });

addEventListener('wheel', e => {
  if (!running) return;
  camDist = Math.max(6, Math.min(20, camDist + e.deltaY * 0.012));
}, { passive: true });

/* ── táctil ── */
const touch = { active: false, x: 0, y: 0 };
function initTouch() {
  if (!isTouch) return;
  $('touch').classList.add('on');
  $('hint').style.display = 'none';
  const stick = $('stick'), nub = $('nub');
  let id = null, cx0 = 0, cy0 = 0;
  const R = 46;

  const start = e => {
    const t = e.changedTouches ? e.changedTouches[0] : e;
    const r = stick.getBoundingClientRect();
    id = t.identifier; cx0 = r.left + r.width / 2; cy0 = r.top + r.height / 2;
    touch.active = true;
    move(e);
  };
  const move = e => {
    if (!touch.active) return;
    let t = null;
    if (e.changedTouches) { for (const c of e.changedTouches) if (c.identifier === id) t = c; }
    else t = e;
    if (!t) return;
    let dx = t.clientX - cx0, dy = t.clientY - cy0;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = dx / d * R; dy = dy / d * R; }
    const j = aEspacioJuego(dx, dy);              // lo que el dedo marca, en el sentido del juego
    nub.style.transform = `translate(${j.x}px,${j.y}px)`;
    touch.x = j.x / R;
    touch.y = -j.y / R;
  };
  const end = () => {
    touch.active = false; touch.x = touch.y = 0;
    nub.style.transform = 'translate(0,0)';
  };
  stick.addEventListener('touchstart', e => { e.preventDefault(); start(e); }, { passive: false });
  stick.addEventListener('touchmove', e => { e.preventDefault(); move(e); }, { passive: false });
  stick.addEventListener('touchend', e => { e.preventDefault(); end(); }, { passive: false });
  stick.addEventListener('touchcancel', end);

  $('jump').addEventListener('touchstart', e => { e.preventDefault(); P.jumpBuf = 0.13; }, { passive: false });

  // mirar arrastrando en la mitad derecha
  const look = $('look');
  let lid = null, lx = 0, ly = 0;
  look.addEventListener('touchstart', e => {
    const t = e.changedTouches[0]; lid = t.identifier; lx = t.clientX; ly = t.clientY;
  }, { passive: true });
  look.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier !== lid) continue;
      const j = aEspacioJuego(t.clientX - lx, t.clientY - ly);
      camYaw -= j.x * 0.008;
      camPitch = Math.max(-0.25, Math.min(1.15, camPitch + j.y * 0.006));
      lx = t.clientX; ly = t.clientY;
    }
  }, { passive: true });
  look.addEventListener('touchend', () => lid = null);
}

/* ══════════════════ MENÚ ══════════════════ */
const nameInput = $('name');
const codeInput = $('joinCode');
const keyInput = $('key');
const roomKeyInput = $('roomKey');

try {
  nameInput.value = qs.get('n') || localStorage.getItem('obby_name') || '';
  keyInput.value = localStorage.getItem('obby_key') || '';
  roomKeyInput.value = localStorage.getItem('obby_roomkey') || '';
} catch (e) { nameInput.value = qs.get('n') || ''; }
codeInput.value = (qs.get('sala') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
{ const cq = (qs.get('clave') || '').trim(); if (cq && !roomKeyInput.value) roomKeyInput.value = cq; }

/* ── ¿quién soy: anfitrión con link propio, o jugador que solo entra? ── */
// Solo soy anfitrión si el link trae ?h=... El link general NUNCA deja crear,
// aunque este navegador ya haya sido anfitrión alguna vez.

function aplicarConfig(c) {
  if (c && c.keyRequired) $('keyWrap').style.display = 'block';
  canCreate = c.hostRequired ? !!c.isHost : true;
  const btn = $('create');
  if (btn) btn.style.display = canCreate ? '' : 'none';   // nace oculto; solo el anfitrión lo ve
  if (c.hostRequired && !c.isHost) {
    const hint = $('joinOnlyHint'); if (hint) hint.style.display = 'none';
    modoJugador();
  }
  if (canCreate && c.hostRequired) {
    const b = $('hostBadge'); if (b) b.style.display = 'inline-block';
    const jb = $('joinBlock'); if (jb) jb.style.display = 'none';   // el anfitrión crea, no entra con código
    const rkw = $('roomKeyWrap'); if (rkw) rkw.style.display = 'none';  // la clave la genera el juego
    const gap = rkw && rkw.nextElementSibling; if (gap && gap.className === 'gap') gap.style.display = 'none';
  }
  return c;
}
const pedirConfig = () => fetch('/api/config?h=' + encodeURIComponent(hostToken) + '&p=' + encodeURIComponent(adminPass))
  .then(r => r.json());

function desbloquearAnfitrion() {
  $('adminGate').style.display = 'none';
  const btn = $('create'); if (btn) btn.style.display = '';
  const hint = $('joinOnlyHint'); if (hint) hint.style.display = 'none';
  const rh = $('roomKeyHint'); if (rh) rh.textContent = 'Al crear la sala, la definís vos. Al entrar, es la que te pasaron.';
  const b = $('hostBadge'); if (b) b.style.display = 'inline-block';
  const jb = $('joinBlock'); if (jb) jb.style.display = 'none';
  const rkw = $('roomKeyWrap');
  if (rkw) { const gap = rkw.nextElementSibling; rkw.style.display = 'none'; if (gap && gap.className === 'gap') gap.style.display = 'none'; }
  canCreate = true;
}

function modoJugador() {
  const card = document.querySelector('.card');
  if (card) card.classList.add('player');
  const row = document.querySelector('#joinBlock .row');
  const rw = $('roomKeyWrap'), joinBtn = $('join'), or = $('orLabel'), codeLbl = $('codeLabel');
  if (row && rw && joinBtn && rw.parentElement !== row) row.insertBefore(rw, joinBtn);
  if (or) or.textContent = 'ENTRÁ A LA SALA';
  if (codeLbl) codeLbl.style.display = 'block';
  const opt = $('roomKeyOpt'); if (opt) opt.style.display = 'none';
  const rk = $('roomKey'); if (rk) rk.placeholder = 'opcional';
  const rh = $('roomKeyHint');
  if (rh) rh.textContent = 'Solo si la sala tiene clave: te la pasa el anfitrión.';
}

function cargarConfig(intento) {
  return pedirConfig().then(c => {
    usarConfig(c);
  }).catch(() => {
    if (intento < 2) return setTimeout(() => cargarConfig(intento + 1), 900);
    // no pudimos saber quién soy: por las dudas, sin botón de crear
    const btn = $('create'); if (btn) btn.style.display = 'none';
  });
}

function usarConfig(c) {
  aplicarConfig(c);
  // el link del anfitrión tiene contraseña → pedirla antes de dejar crear salas
  if (hostToken && c.hostRequired && c.passRequired && !c.isHost) {
    const gate = $('adminGate');
    gate.style.display = 'flex';
    $('gateErr').textContent = adminPass ? 'Contraseña incorrecta' : '';
    $('gatePass').value = '';
    const go = () => {
      adminPass = ($('gatePass').value || '').trim();
      pedirConfig().then(c2 => {
        if (c2 && c2.isHost) {
          localStorage.setItem('obby_adminpass', adminPass);
          desbloquearAnfitrion();
        } else {
          $('gateErr').textContent = 'Contraseña incorrecta';
          $('gatePass').value = '';
          $('gatePass').focus();
        }
      });
    };
    $('gateGo').onclick = go;
    $('gatePass').onkeydown = e => { if (e.key === 'Enter') go(); };
    setTimeout(() => $('gatePass').focus(), 300);
  }
}
/* ¿me recargaron estando en una sala? → entro solo, sin pasar por el menú */
(function autoReentrar() {
  let ses = null;
  try { ses = JSON.parse(sessionStorage.getItem('obby_sesion') || 'null'); } catch (e) { }
  const salaURL = (qs.get('sala') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  if (!ses || !ses.code) return;
  // solo vuelvo sola a la sala si el link me trae a ESA sala (o si recargué estando adentro);
  // así, cuando entrás al menú o a crear una sala nueva, siempre ves el menú.
  if (salaURL !== ses.code) return;
  if (Date.now() - (ses.t || 0) > 3 * 60 * 60 * 1000) return;
  const nombre = (localStorage.getItem('obby_name') || '').trim();
  if (!nombre) return;
  codeInput.value = ses.code;
  if (ses.clave && !roomKeyInput.value) roomKeyInput.value = ses.clave;
  nameInput.value = nombre;
  setTimeout(() => {
    toast('Volviendo a la sala ' + ses.code + '…');
    startGame(ses.code);
  }, 700);
})();

cargarConfig(0);

function myColor() {
  const palette = [0x67e8f9, 0xa78bfa, 0xfda4af, 0xfcd34d, 0x86efac, 0xfb923c, 0x60a5fa, 0xf472b6];
  return palette[Math.floor(Math.random() * palette.length)];
}

/* ── esperando que el anfitrión acepte ── */
let esperaTimer = null;

function detenerEspera() {
  if (esperaTimer) { clearInterval(esperaTimer); esperaTimer = null; }
}

// vigila por su cuenta si el anfitrión ya me aceptó (por si se pierde el aviso)
function vigilarEspera() {
  detenerEspera();
  const t0 = Date.now();
  let intentos = 0;
  esperaTimer = setInterval(async () => {
    if (!myId || played) { detenerEspera(); return; }
    try {
      const r = await fetch('/api/state?code=' + encodeURIComponent(roomCode) + '&id=' + encodeURIComponent(myId), { cache: 'no-store' });
      const m = await r.json();
      if (m && m.exists === false) {
        detenerEspera();
        $('waitSub').innerHTML = 'La sala se cerró o cambió el código.<br>Tocá CANCELAR y volvé a entrar.';
        return;
      }
      if (m && m.approved) { detenerEspera(); hideWaiting(); if (!played) beginPlay(); return; }
    } catch (e) { }
    const seg = Math.round((Date.now() - t0) / 1000);
    if (seg >= 14) {
      $('waitSub').innerHTML = 'El anfitrión todavía no te aceptó.<br>Ya le llegó el aviso 👍 — pedile que toque <b>ACEPTAR</b>.';
    }
    // si se cayó la conexión mientras esperábamos, reintentamos solos
    if (seg >= 18 && !intentos && mode === 'ws' && (!ws || ws.readyState > 1)) {
      intentos = 1;
      try { await fallbackHttp(); } catch (e) { }
    }
  }, 2500);
}

function showWaiting() {
  $('waiting').classList.add('on');
  $('waitSub').innerHTML = 'El anfitrión de la sala tiene que aceptarte.<br>Ya le avisamos 👍';
  vigilarEspera();
}

function hideWaiting() {
  detenerEspera();
  $('waiting').classList.remove('on');
  const sp = document.querySelector('#waiting .spin');
  if (sp) sp.style.display = 'block';
  const h = document.querySelector('#waiting h1');
  if (h) h.textContent = 'Esperando permiso';
}

function showRejected(msg) {
  kicked = true;
  if (ws) { try { ws.onclose = null; ws.close(); } catch (e) { } }
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  myId = null;
  const sp = document.querySelector('#waiting .spin');
  if (sp) sp.style.display = 'none';
  const h = document.querySelector('#waiting h1');
  if (h) h.textContent = 'No te aceptaron';
  $('waitSub').innerHTML = escapeHtml(msg || 'El anfitrión no te dejó entrar.');
  $('waiting').classList.add('on');
}

/* ── panel del anfitrión ── */
function setApprovals(list) {
  approvals.clear();
  for (const p of list) approvals.set(p.id, p);
  renderApprovals();
}

function addApproval(p) {
  if (!p || !p.id || approvals.has(p.id)) return;
  approvals.set(p.id, p);
  renderApprovals();
  toast(`🔔 ${p.name} quiere entrar`);
  beep(700, 0.09, 'sine', 0.05);
}

function renderApprovals() {
  const el = $('approve');
  if (!approvals.size) { el.classList.remove('on'); $('approveList').innerHTML = ''; return; }
  el.classList.add('on');
  $('approveList').innerHTML = [...approvals.values()].map(p => `
    <div class="apRow">
      <span class="dot" style="background:#${(p.color || 0xffffff).toString(16).padStart(6, '0')}"></span>
      <span class="apName">${escapeHtml(p.name)}</span>
      <button class="apYes" data-id="${escapeHtml(p.id)}" data-ok="1">ACEPTAR</button>
      <button class="apNo" data-id="${escapeHtml(p.id)}">✕</button>
    </div>`).join('');
}

function decide(id, accept) {
  approvals.delete(id);
  renderApprovals();
  if (mode === 'ws' && ws && ws.readyState === 1) {
    ws.send(JSON.stringify({ t: accept ? 'accept' : 'reject', target: id }));
  } else {
    fetch('/api/decide', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: myId, code: roomCode, target: id, accept: !!accept }),
    }).catch(() => { });
  }
  toast(accept ? '✓ Lo dejaste entrar' : '✗ Lo rechazaste');
  beep(accept ? 640 : 260, 0.08, 'sine', 0.04);
}

$('approveList').addEventListener('click', e => {
  const btn = e.target.closest('button');
  if (!btn) return;
  decide(btn.dataset.id, !!btn.dataset.ok);
});

$('waitCancel').onclick = () => { location.href = location.pathname; };

/* ── arranca la partida (una sola vez) ── */
function beginPlay() {
  if (played) return;
  played = true;
  hideWaiting();
  const appEl2 = document.getElementById('app');
  if (appEl2) appEl2.classList.add('playing');   // ahora sí: horizontal a la fuerza
  onResize();
  setTimeout(onResize, 120);
  setTimeout(onResize, 400);
  pantallaCompleta(true);      // y pantalla completa, sin barra (solo acá)
  P.name = (nameInput.value || '').trim().slice(0, 12) || 'Jugador';
  P.color = P.color || myColor();
  if (!avatar) { avatar = makeAvatar(P.color, P.name); scene.add(avatar.group); }
  $('menu').classList.add('hide');
  $('hud').classList.add('on');
  mostrarHintMouse();
  // recordamos la sala en la URL y en la sesión: si el celu recarga al volver, entrás solo
  try {
    sessionStorage.setItem('obby_sesion', JSON.stringify({ code: roomCode, clave: roomKeyValue, host: myHost, t: Date.now() }));
    const u = new URL(location.href);
    u.searchParams.set('sala', roomCode);
    if (roomKeyValue) u.searchParams.set('clave', roomKeyValue); else u.searchParams.delete('clave');
    history.replaceState(null, '', u.toString());
  } catch (e) { }
  running = true;
  last = performance.now();
  escalarHUD();
  updateHUD();
  updateVoiceUI(); renderList();
  if (isTouch) initTouch();
  beep(560, 0.09, 'sine', 0.05);
  setTimeout(() => beep(760, 0.1, 'sine', 0.05), 90);
  renderApprovals();
}

function startGame(withCode) {
  const name = (nameInput.value || '').trim().slice(0, 12);
  if (!name) {
    $('err').textContent = 'Poné tu nombre para entrar';
    nameInput.focus();
    $('create').disabled = false; $('join').disabled = false;
    return;
  }
  P.name = name;
  accessKey = (keyInput.value || '').trim();
  roomKeyValue = (roomKeyInput.value || '').trim();
  try {
    localStorage.setItem('obby_name', name);
    localStorage.setItem('obby_key', accessKey);
    localStorage.setItem('obby_roomkey', roomKeyValue);
  } catch (e) { }

  $('err').textContent = '';
  $('create').disabled = true; $('join').disabled = true;

  connect(name, withCode ? withCode : '', accessKey, roomKeyValue, res => {
    if (res && res.pending) showWaiting();
    else beginPlay();
  }, msg => {
    $('err').textContent = msg;
    $('create').disabled = false; $('join').disabled = false;
  });
}

$('create').onclick = () => startGame('');
$('join').onclick = () => {
  const c = codeInput.value.trim().toUpperCase();
  if (c.length !== 4) { $('err').textContent = 'El código tiene 4 letras'; return; }
  startGame(c);
};
codeInput.addEventListener('input', e => {
  e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
});
codeInput.addEventListener('keydown', e => { if (e.key === 'Enter') $('join').click(); });
nameInput.addEventListener('keydown', e => { if (e.key === 'Enter') $('create').click(); });

/* ── invitación: hoja con WhatsApp directo ── */
function textoInvitacion() {
  const url = location.origin + location.pathname + '?sala=' + encodeURIComponent(roomCode)
    + (roomKeyValue ? '&clave=' + encodeURIComponent(roomKeyValue) : '');
  const l = ['🎮 Obby Online — sumate a mi sala', url, 'Código: ' + roomCode];
  if (roomKeyValue) l.push('🔑 Clave: ' + roomKeyValue);
  l.push('Abrí el link, escribí tu nombre y tocá ENTRAR.');
  return { url, texto: l.join('\n') };
}

const hoja = $('share');

function abrirHoja() {
  const { url, texto } = textoInvitacion();
  $('shLink').textContent = url;
  $('shCode').textContent = roomCode || '····';
  $('shKey').textContent = roomKeyValue || '—';
  $('shWa').dataset.texto = texto;
  $('shWa').href = 'whatsapp://send?text=' + encodeURIComponent(texto);
  hoja.classList.add('on');
  $('shCopy').textContent = 'COPIAR MENSAJE';
  $('shCopy').classList.remove('ok');
}

function cerrarHoja() { hoja.classList.remove('on'); }

$('shWa').addEventListener('click', () => {
  const texto = $('shWa').dataset.texto || '';
  if (!texto) return;
  // el href ya apunta a whatsapp://send?text=... (abre la app sin cambiar de página).
  // Si a los 1,5 s seguimos acá (no hay app de WhatsApp), abrimos WhatsApp Web.
  let salio = false;
  const ver = () => { if (document.visibilityState === 'hidden') salio = true; };
  document.addEventListener('visibilitychange', ver);
  setTimeout(() => {
    document.removeEventListener('visibilitychange', ver);
    if (!salio && document.visibilityState === 'visible') {
      window.open('https://wa.me/?text=' + encodeURIComponent(texto), '_blank', 'noopener');
    }
  }, 1500);
});

$('copy').onclick = () => abrirHoja();
$('shClose').onclick = () => cerrarHoja();
hoja.addEventListener('click', e => { if (e.target === hoja) cerrarHoja(); });

$('shCopy').onclick = async () => {
  const { texto } = textoInvitacion();
  const listo = () => { $('shCopy').textContent = '¡COPIADO!'; $('shCopy').classList.add('ok'); };
  try { await navigator.clipboard.writeText(texto); listo(); }
  catch (e) {
    try {
      const ta = document.createElement('textarea');
      ta.value = texto; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); listo();
    } catch (e2) { prompt('Copiá y mandá esto a tus amigos:', texto); }
  }
};

$('waitRetry').onclick = () => {
  // volver a pedir permiso: recarga y el juego re-entra solo a la misma sala
  try { sessionStorage.setItem('obby_sesion', JSON.stringify({ code: roomCode, clave: roomKeyValue, host: myHost, t: Date.now() })); } catch (e) { }
  location.reload();
};

$('again').onclick = () => { location.href = location.pathname; };

function ajustarAreaRotada() {
  const vv = window.visualViewport;
  const vw = Math.round((vv && vv.width) || innerWidth);
  const vh = Math.round((vv && vv.height) || innerHeight);
  const r = document.documentElement.style;
  r.setProperty('--pw', vh + 'px');   // el alto visible pasa a ser el ancho del área girada
  r.setProperty('--ph', vw + 'px');
}

function escalarHUD() {
  ajustarAreaRotada();
  const w = viewW(), hh = viewH();
  const s = Math.max(0.62, Math.min(1, Math.min(w / 900, hh / 430)));
  document.documentElement.style.setProperty('--s', s.toFixed(3));
}

function onResize() {
  escalarHUD();
  const a = viewW() / viewH();
  camera.aspect = a;
  camera.fov = a < 1 ? 78 : 64;
  camera.updateProjectionMatrix();
  renderer.setSize(viewW(), viewH());
  camDist = a < 1 ? 12.5 : 10.5;
}
addEventListener('resize', onResize);
addEventListener('orientationchange', () => setTimeout(onResize, 220));
if (window.visualViewport) visualViewport.addEventListener('resize', () => onResize());
if (viewW() / viewH() < 1) camDist = 12.5;

// hook de depuración
try { updateVoiceUI(); } catch (e) { }
window.__OBBY = { P, level, remotes, voice, approvals, progress, vozAbierta: () => voiceOpen, modo: () => mode, touch, rotada: () => areaRotada(), aJuego: (dx, dy) => aEspacioJuego(dx, dy), cam: () => ({ camYaw, camPitch }), setYaw: v => { camYaw = v; }, toast };

// arrancamos el render (menú de fondo con nivel visible)
camera.position.set(0, 14, -22);
camera.lookAt(0, 1, 6);
requestAnimationFrame(loop);
