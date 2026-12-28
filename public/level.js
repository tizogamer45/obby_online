// level.js — genera el nivel de parkour (obby) de forma determinística.
// Todas las cajas son AABB alineadas a los ejes: { cx, cy, cz, hx, hy, hz }

const C = {
  spawn: 0x8ef0c8,
  a: 0x8ecae6,
  b: 0xffd166,
  c: 0xffa8d0,
  d: 0xb8a4ff,
  e: 0x9cf07a,
  mover: 0xffb703,
  bouncy: 0xff5d8f,
  deadly: 0xd7263d,
  cp: 0x2ec4b6,
  finish: 0xffe066,
  beam: 0x74c0fc,
};

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function buildLevel(seed = 20261228) {
  const rng = mulberry32(seed);
  const r = (a, b) => a + rng() * (b - a);
  const boxes = [];

  function add(cx, topY, cz, w, d, h, color, extra = {}) {
    const box = {
      id: boxes.length,
      cx, cy: topY - h / 2, cz,
      hx: w / 2, hy: h / 2, hz: d / 2,
      color,
      kind: extra.kind || 'solid',
      move: extra.move || null,
      bounce: extra.bounce || 0,
      baseX: cx, baseY: topY - h / 2, baseZ: cz,
      phase: extra.phase || 0,
      state: 'idle', timer: 0, mesh: null,
    };
    boxes.push(box);
    return box;
  }

  let z = 0, x = 0, y = 0;

  // ─────────── SPAWN ───────────
  add(0, 0, 0, 16, 16, 2.5, C.spawn);
  let cp = { x: 0, y: 1.05, z: 0 };
  z = 8;

  // ─────────── S1 · calentamiento ───────────
  for (let i = 0; i < 6; i++) {
    z += 5.6;
    x = clamp(x + r(-2.4, 2.4), -4, 4);
    add(x, y, z, 4.2, 4.2, 1.2, C.a);
  }
  z += 5.4; x = clamp(x, -2, 2);
  add(x, y, z, 5.5, 5.5, 1.6, C.cp, { kind: 'checkpoint' });
  cp = { x, y: y + 1.05, z };

  // ─────────── S2 · zigzag ───────────
  for (let i = 0; i < 7; i++) {
    z += 5.5;
    x = (i % 2 ? 3.0 : -3.0) + r(-0.5, 0.5);
    add(x, y, z, 3.6, 3.6, 1.2, C.b);
  }

  // ─────────── S3 · escalera ───────────
  for (let i = 0; i < 5; i++) {
    z += 4.9; y += 0.9;
    x = clamp(x + r(-1.6, 1.6), -3, 3);
    add(x, y, z, 4.0, 4.0, 1.2, C.e);
  }
  for (let i = 0; i < 3; i++) {
    z += 5.0; y -= 0.9;
    add(x + r(-1.2, 1.2), y, z, 4.0, 4.0, 1.2, C.e);
  }
  z += 5.2; x = x * 0.5;
  add(x, y, z, 5.5, 5.5, 1.6, C.cp, { kind: 'checkpoint' });
  cp = { x, y: y + 1.05, z };

  // ─────────── S4 · puente móvil ───────────
  z += 5.5;
  add(x, y, z, 4.0, 4.0, 1.2, C.d);
  const movA = z + 6.5;
  add(x, y, movA, 5.0, 5.0, 1.0, C.mover, {
    move: { type: 'linear', axis: 'z', amp: 3.2, speed: 1.15, phase: 0 },
  });
  z = movA + 6.5;
  add(x, y, z, 4.5, 4.5, 1.2, C.d);
  z += 5.0;
  add(x, y, z, 4.0, 4.0, 1.2, C.d);

  // ─────────── S5 · camas elásticas ───────────
  for (let i = 0; i < 3; i++) {
    z += 5.4; y += (i === 0 ? 1.2 : 3.0);
    add(x + r(-1.0, 1.0), y, z, 3.4, 3.4, 1.0, C.bouncy, { kind: 'bouncy', bounce: 26 });
  }
  z += 5.6; y -= 1.0;
  add(x, y, z, 5.5, 5.5, 1.6, C.cp, { kind: 'checkpoint' });
  cp = { x, y: y + 1.05, z };

  // ─────────── S6 · sala de obstáculos ───────────
  z += 6.0;
  add(x, y, z, 7.5, 22, 1.4, C.d);
  const hallCenter = z;
  add(x, y, hallCenter - 5, 1.1, 2.6, 2.6, C.deadly, {
    kind: 'deadly',
    move: { type: 'linear', axis: 'x', amp: 3.0, speed: 1.6, phase: 0 },
  });
  add(x, y, hallCenter + 1, 2.6, 1.1, 2.6, C.deadly, {
    kind: 'deadly',
    move: { type: 'linear', axis: 'x', amp: 3.0, speed: 1.9, phase: Math.PI },
  });
  add(x, y + 0.9, hallCenter + 6, 1.2, 1.2, 1.2, C.deadly, {
    kind: 'deadly',
    move: { type: 'orbit', radius: 3.2, speed: 2.0, phase: 0 },
  });
  add(x, y + 0.9, hallCenter + 8.5, 1.2, 1.2, 1.2, C.deadly, {
    kind: 'deadly',
    move: { type: 'orbit', radius: 3.2, speed: 2.0, phase: Math.PI },
  });
  z += 11;

  // ─────────── S7 · viga ───────────
  z += 5.5;
  const beamZ = z + 6;
  add(x, y, beamZ, 2.4, 18, 1.4, C.beam);
  add(x, y, beamZ - 4.5, 3.6, 1.0, 2.6, C.deadly, {
    kind: 'deadly',
    move: { type: 'linear', axis: 'x', amp: 1.8, speed: 2.4, phase: 0 },
  });
  add(x, y, beamZ + 2.5, 3.6, 1.0, 2.6, C.deadly, {
    kind: 'deadly',
    move: { type: 'linear', axis: 'x', amp: 1.8, speed: 2.4, phase: Math.PI },
  });
  z = beamZ + 9 + 3.0;
  add(x, y, z, 5.0, 5.0, 1.4, C.a);
  z += 5.4;
  add(x, y, z, 5.5, 5.5, 1.6, C.cp, { kind: 'checkpoint' });
  cp = { x, y: y + 1.05, z };

  // ─────────── S8 · plataformas que caen ───────────
  for (let i = 0; i < 6; i++) {
    z += 5.2;
    x = clamp(x + r(-1.8, 1.8), -3.5, 3.5);
    add(x, y, z, 3.6, 3.6, 1.0, C.c, { kind: 'fall' });
  }

  // ─────────── S9 · sprint final ───────────
  for (let i = 0; i < 4; i++) {
    z += 5.8;
    x = clamp(x + r(-2.0, 2.0), -4, 4);
    add(x, y, z, 3.4, 3.4, 1.2, C.a);
  }
  z += 7.0; x = clamp(x, -2.5, 2.5);
  add(x, y + 0.6, z, 14, 14, 2.4, C.finish, { kind: 'finish' });

  return {
    boxes,
    spawn: { x: 0, y: 1.05, z: 0 },
    finish: { x, y: y + 0.6, z },
    startZ: 0,
    endZ: z,
  };
}

export const COLORS = C;
