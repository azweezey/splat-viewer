// Generates public/sample-coupe.splat — an original, procedurally built generic
// sports-coupe made of 3D gaussians. No third-party scan data, no brand.
// Released as CC0-1.0 along with the rest of this repo's sample content.
// .splat layout (32 bytes/splat): pos f32x3, scale f32x3, rgba u8x4, quat u8x4 ((q*128)+128, w,x,y,z)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let seed = 1234;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const splats = [];
const IDENT = [1, 0, 0, 0];

function add(p, s, color, opacity = 0.95, q = IDENT) {
  splats.push({ p, s, color, opacity, q });
}
const jitter = (c, amt) => c.map((v) => Math.max(0, Math.min(255, Math.round(v + (rnd() - 0.5) * amt))));

// quaternion rotating local +Z onto normal n
function quatFromZ(n) {
  const [nx, ny, nz] = n;
  const d = nz; // dot((0,0,1), n)
  if (d < -0.9999) return [0, 1, 0, 0];
  const cx = -ny, cy = nx, cz = 0; // cross((0,0,1), n) = (-ny, nx, 0)
  const q = [1 + d, cx, cy, cz];
  const l = Math.hypot(...q);
  return q.map((v) => v / l);
}

// ---------- body profile (x = length, car faces +x) ----------
const L = 2.25; // half length
// top of body as function of x (hood/deck line)
function topLine(x) {
  const t = x / L;
  if (x > 0.9) return 0.80 - (x - 0.9) * 0.10;        // hood sloping to nose
  if (x < -1.35) return 0.86 - (-1.35 - x) * 0.06;    // rear deck
  return 0.84;
}
function bottomLine(x) { return 0.20; }
function halfWidth(x) {
  const t = Math.abs(x) / L;
  return 0.92 * (1 - 0.22 * Math.pow(t, 3)) * (x > 1.6 ? 1 - 0.12 * (x - 1.6) : 1);
}
// superellipse cross-section exponent
function section(x, a) {
  // a in [0, 2pi)
  const w = halfWidth(x), yb = bottomLine(x), yt = topLine(x);
  const cy = (yb + yt) / 2, hy = (yt - yb) / 2;
  const c = Math.cos(a), s = Math.sin(a);
  const e = 0.45; // squarer sides
  const zz = Math.sign(c) * Math.pow(Math.abs(c), e) * w;
  const yy = cy + Math.sign(s) * Math.pow(Math.abs(s), e) * hy;
  return [x, yy, zz];
}

const PAINT = [196, 38, 42];
const PAINT_DARK = [120, 20, 24];

// body shell: sample along length and around the section
for (let x = -L; x <= L; x += 0.028) {
  const per = Math.max(24, Math.round(150 * halfWidth(x)));
  for (let i = 0; i < per; i++) {
    const a = (i / per) * Math.PI * 2 + rnd() * 0.02;
    const p = section(x, a);
    p[0] += (rnd() - 0.5) * 0.02;
    // normal approx from section gradient
    const w = halfWidth(x);
    const n = [0, Math.sin(a) / Math.max(0.1, (topLine(x) - bottomLine(x)) / 2), Math.cos(a) / w];
    const nl = Math.hypot(...n); n[0] /= nl; n[1] /= nl; n[2] /= nl;
    // fake lighting: brighter on top, darker low on the sides
    const lit = 0.62 + 0.38 * Math.max(0, n[1]) + 0.08 * Math.max(0, n[2]);
    const base = n[1] < -0.6 ? PAINT_DARK : PAINT;
    const col = jitter(base.map((v) => v * Math.min(1.15, lit)), 10);
    add(p, [0.034, 0.034, 0.008], col, 0.97, quatFromZ(n));
  }
}
// nose and tail caps
for (const [xEnd, dir] of [[L, 1], [-L, -1]]) {
  for (let k = 0; k < 900; k++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd());
    const w = halfWidth(xEnd * 0.98), yb = bottomLine(xEnd), yt = topLine(xEnd);
    const p = [xEnd * 0.995, (yb + yt) / 2 + Math.sin(a) * r * (yt - yb) / 2, Math.cos(a) * r * w];
    add(p, [0.008, 0.03, 0.03], jitter(PAINT.map((v) => v * 0.8), 10), 0.97, quatFromZ([dir, 0, 0]));
  }
}

// ---------- cabin (greenhouse) ----------
// roof from x=-0.95..0.25 at y ~1.28, windshield slopes down to x=0.95, rear glass to x=-1.45
function cabinHalfWidth(x) { return 0.70 - 0.05 * Math.max(0, Math.abs(x + 0.3) - 0.4); }
function roofY(x) {
  if (x > 0.25) return 1.28 - (x - 0.25) * (0.44 / 0.70);   // windshield
  if (x < -0.85) return 1.28 - (-0.85 - x) * (0.42 / 0.60); // rear glass
  return 1.29 - 0.02 * Math.abs(x + 0.3);
}
const GLASS = [28, 36, 48];
const GLASS_HI = [70, 90, 115];
for (let x = -1.45; x <= 0.95; x += 0.024) {
  const hw = cabinHalfWidth(x);
  const yTop = roofY(x), yBot = 0.83;
  const isRoof = x <= 0.25 && x >= -0.85;
  // roof / glass top surface
  const across = Math.round(hw / 0.022);
  for (let j = -across; j <= across; j++) {
    const z = (j / across) * hw;
    const dome = 0.03 * (1 - (z / hw) ** 2);
    const col = isRoof ? jitter(PAINT.map((v) => v * 1.02), 8) : jitter(rnd() < 0.15 ? GLASS_HI : GLASS, 12);
    add([x, yTop + dome, z], [0.03, 0.008, 0.03], col, 0.97);
  }
  // side glass + pillars
  const rows = Math.round((yTop - yBot) / 0.024);
  for (const side of [-1, 1]) {
    for (let r = 0; r <= rows; r++) {
      const y = yBot + (r / rows) * (yTop - yBot);
      const z = side * (hw + 0.06 * (1 - r / rows));
      const pillar = Math.abs(x + 0.3) < 0.035 || x > 0.86 || x < -1.36;
      const col = pillar ? jitter(PAINT.map((v) => v * 0.85), 8) : jitter(rnd() < 0.12 ? GLASS_HI : GLASS, 10);
      add([x, y, z], [0.028, 0.028, 0.008], col, 0.96);
    }
  }
}

// ---------- wheels ----------
const WHEEL_R = 0.34, TIRE_W = 0.13;
for (const xw of [1.38, -1.42]) {
  for (const side of [-1, 1]) {
    const zw = side * 0.80;
    // tire tread + sidewalls
    for (let k = 0; k < 2600; k++) {
      const a = rnd() * Math.PI * 2;
      const onSide = rnd() < 0.45;
      const rr = onSide ? WHEEL_R * (0.62 + 0.38 * rnd()) : WHEEL_R * (0.985 + 0.015 * rnd());
      const zz = onSide ? zw + side * TIRE_W : zw + (rnd() * 2 - 1) * TIRE_W;
      add([xw + Math.cos(a) * rr, WHEEL_R + Math.sin(a) * rr, zz], [0.022, 0.022, 0.012], jitter([22, 22, 24], 8), 0.98);
    }
    // rim: silver disc with spokes
    for (let k = 0; k < 900; k++) {
      const a = rnd() * Math.PI * 2;
      const rr = WHEEL_R * 0.62 * Math.sqrt(rnd());
      const spoke = Math.abs(Math.sin(a * 5)) > 0.55 || rr < 0.06;
      const col = spoke ? jitter([190, 192, 198], 14) : jitter([40, 40, 44], 8);
      add([xw + Math.cos(a) * rr, WHEEL_R + Math.sin(a) * rr, zw + side * (TIRE_W + 0.005)], [0.02, 0.02, 0.006], col, 0.98);
    }
    // wheel arch shadow gap
  }
}

// ---------- lights, grille, trim ----------
for (const side of [-1, 1]) {
  for (let k = 0; k < 160; k++) {
    const z = side * (0.42 + rnd() * 0.32), y = 0.62 + rnd() * 0.08;
    add([L - 0.02 - Math.abs(z) * 0.08, y, z], [0.02, 0.015, 0.02], jitter([245, 240, 210], 10), 0.98);
  }
  for (let k = 0; k < 160; k++) {
    const z = side * (0.30 + rnd() * 0.48), y = 0.66 + rnd() * 0.06;
    add([-L + 0.01, y, z], [0.015, 0.015, 0.02], jitter([210, 24, 28], 12), 0.98);
  }
  // side mirrors
  add([0.78, 0.92, side * 0.98], [0.07, 0.04, 0.05], jitter(PAINT.map((v) => v * 0.9), 6), 0.98);
  // door handle
  add([-0.25, 0.72, side * 0.925], [0.06, 0.012, 0.008], jitter([60, 12, 14], 6), 0.98);
}
// front grille
for (let k = 0; k < 260; k++) {
  add([L - 0.005, 0.36 + rnd() * 0.12, (rnd() * 2 - 1) * 0.42], [0.01, 0.015, 0.02], jitter([18, 18, 20], 6), 0.98);
}
// lower side skirt
for (let x = -1.0; x <= 1.0; x += 0.03) for (const side of [-1, 1]) {
  add([x, 0.22, side * 0.925], [0.03, 0.02, 0.008], jitter([24, 24, 26], 6), 0.98);
}

// ---------- write ----------
const buf = Buffer.alloc(splats.length * 32);
splats.forEach((s, i) => {
  const o = i * 32;
  buf.writeFloatLE(s.p[0], o); buf.writeFloatLE(s.p[1], o + 4); buf.writeFloatLE(s.p[2], o + 8);
  buf.writeFloatLE(s.s[0], o + 12); buf.writeFloatLE(s.s[1], o + 16); buf.writeFloatLE(s.s[2], o + 20);
  buf[o + 24] = s.color[0]; buf[o + 25] = s.color[1]; buf[o + 26] = s.color[2];
  buf[o + 27] = Math.round(s.opacity * 255);
  for (let k = 0; k < 4; k++) buf[o + 28 + k] = Math.max(0, Math.min(255, Math.round(s.q[k] * 128 + 128)));
});
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'sample-coupe.splat');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, buf);
console.log('wrote', out, splats.length, 'splats', buf.length, 'bytes');
