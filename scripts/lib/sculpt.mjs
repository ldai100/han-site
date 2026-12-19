// Shared sculpting tools for Han's 3D designs: vector helpers, smooth shapes (signed distances,
// negative = inside), the Sculpture grid, surface textures, and a tiny zip writer for .3mf files.
import { deflateRawSync } from "node:zlib";

// ---------- little vector helpers ----------
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a) => Math.sqrt(dot(a, a));
export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const mirrorY = (pts) => pts.map(([x, y, z, ...r]) => [x, -y, z, ...r]);
// Smooth minimum: melts two shapes together with a fillet of size k.
export const smin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

// ---------- shape distance functions (negative = inside) ----------
// A tube from a (radius ra) to b (radius rb), with round ends (Inigo Quilez's round cone).
export function roundCone(p, a, b, r1, r2) {
  const ba = sub(b, a), l2 = dot(ba, ba), rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  const pa = sub(p, a), y = dot(pa, ba), z = y - l2;
  const q = [pa[0] * l2 - ba[0] * y, pa[1] * l2 - ba[1] * y, pa[2] * l2 - ba[2] * y];
  const x2 = dot(q, q), y2 = y * y * l2, z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
// An ellipsoid with radii r along its own axes u, v, w (unit vectors).
export function ellipsoid(p, c, r, axes) {
  const d = sub(p, c);
  const l = axes ? [dot(d, axes[0]), dot(d, axes[1]), dot(d, axes[2])] : d;
  const k0 = Math.hypot(l[0] / r[0], l[1] / r[1], l[2] / r[2]);
  const k1 = Math.hypot(l[0] / (r[0] * r[0]), l[1] / (r[1] * r[1]), l[2] / (r[2] * r[2]));
  return k1 === 0 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
}
// Distance to a flat triangle (for wing skins), minus half its thickness.
export function triangle(p, a, b, c, half) {
  const ba = sub(b, a), pa = sub(p, a), cb = sub(c, b), pb = sub(p, b), ac = sub(a, c), pc = sub(p, c);
  const n = [ba[1] * ac[2] - ba[2] * ac[1], ba[2] * ac[0] - ba[0] * ac[2], ba[0] * ac[1] - ba[1] * ac[0]];
  const side = (e, q) => { const c2 = [e[1] * n[2] - e[2] * n[1], e[2] * n[0] - e[0] * n[2], e[0] * n[1] - e[1] * n[0]]; return Math.sign(dot(c2, q)); };
  let d2;
  if (side(ba, pa) + side(cb, pb) + side(ac, pc) < 2) {
    const edge = (e, q) => { const t = clamp(dot(e, q) / dot(e, e), 0, 1); const r = [e[0] * t - q[0], e[1] * t - q[1], e[2] * t - q[2]]; return dot(r, r); };
    d2 = Math.min(edge(ba, pa), edge(cb, pb), edge(ac, pc));
  } else d2 = (dot(n, pa) * dot(n, pa)) / dot(n, n);
  return Math.sqrt(d2) - half;
}
export const unit = (v) => { const l = len(v); return [v[0] / l, v[1] / l, v[2] / l]; };

// ---------- a sculpture = shapes sorted into a coarse grid so carving is fast ----------
export class Sculpture {
  constructor() { this.shapes = []; this.cuts = []; }
  // group: which body part it belongs to (used for coloring); k: how softly it melts in
  add(group, k, box, f) { this.shapes.push({ group, k, box, f }); return this; }
  tube(group, pts, k = 2) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      const A = a.slice(0, 3), B = b.slice(0, 3), ra = a[3], rb = b[3];
      const m = Math.max(ra, rb);
      this.add(group, k, [Math.min(a[0], b[0]) - m, Math.min(a[1], b[1]) - m, Math.min(a[2], b[2]) - m,
        Math.max(a[0], b[0]) + m, Math.max(a[1], b[1]) + m, Math.max(a[2], b[2]) + m], (p) => roundCone(p, A, B, ra, rb));
    }
    return this;
  }
  blob(group, c, r, k = 2, axes = null) {
    const m = Math.max(...r);
    return this.add(group, k, [c[0] - m, c[1] - m, c[2] - m, c[0] + m, c[1] + m, c[2] + m], (p) => ellipsoid(p, c, r, axes));
  }
  skin(group, a, b, c, thick, k = 0.8) {
    const box = [0, 1, 2].map((i) => Math.min(a[i], b[i], c[i]) - thick)
      .concat([0, 1, 2].map((i) => Math.max(a[i], b[i], c[i]) + thick));
    return this.add(group, k, box, (p) => triangle(p, a, b, c, thick / 2));
  }
  cut(c, r) { this.cuts.push({ c, r }); return this; } // scoop out a sphere (nostrils, eye sockets)
  build(pad = 3) {
    const C = 8;
    this.cell = C;
    this.grid = new Map();
    for (const s of this.shapes) {
      const [x0, y0, z0, x1, y1, z1] = s.box.map((v, i) => (i < 3 ? v - pad - s.k : v + pad + s.k));
      for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++)
        for (let j = Math.floor(y0 / C); j <= Math.floor(y1 / C); j++)
          for (let k = Math.floor(z0 / C); k <= Math.floor(z1 / C); k++) {
            const key = `${i},${j},${k}`;
            if (!this.grid.has(key)) this.grid.set(key, []);
            this.grid.get(key).push(s);
          }
    }
    const lo = [Infinity, Infinity, 0], hi = [-Infinity, -Infinity, -Infinity];
    for (const s of this.shapes) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], s.box[i]); hi[i] = Math.max(hi[i], s.box[i + 3]); }
    this.bounds = { min: [lo[0] - 2, lo[1] - 2, -0.5], max: [hi[0] + 2, hi[1] + 2, hi[2] + 2] };
    return this;
  }
  // Distance to the surface, and per group the distance to that group's own shapes.
  eval(p, groups) {
    const list = this.grid.get(`${Math.floor(p[0] / this.cell)},${Math.floor(p[1] / this.cell)},${Math.floor(p[2] / this.cell)}`);
    if (!list) return 3;
    let d = 3;
    for (const s of list) {
      const v = s.f(p);
      d = smin(d, v, s.k);
      if (groups) groups[s.group] = Math.min(groups[s.group] ?? 99, v);
    }
    for (const { c, r } of this.cuts) d = Math.max(d, r - len(sub(p, c)));
    return Math.max(d, -p[2]); // flat on the bed
  }
}

// ---------- surface texture ----------
// 3D cell pattern: distance to the nearest random point → bumps that look like scales.
export const hash = (i, j, k, s) => { let h = (i * 374761393 + j * 668265263 + k * 2147483647 + s * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function cells(p, size) {
  const x = p[0] / size, y = p[1] / size, z = p[2] / size;
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let f1 = 9, f2 = 9;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
    const cx = xi + i + hash(xi + i, yi + j, zi + k, 1), cy = yi + j + hash(xi + i, yi + j, zi + k, 2), cz = zi + k + hash(xi + i, yi + j, zi + k, 3);
    const d = (cx - x) ** 2 + (cy - y) ** 2 + (cz - z) ** 2;
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  return [Math.sqrt(f1), Math.sqrt(f2)];
}
// Smooth value noise, for fur.
export function noise(p, size) {
  const x = p[0] / size, y = p[1] / size, z = p[2] / size;
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const s = (t) => t * t * (3 - 2 * t);
  const u = s(fx), v = s(fy), w = s(fz);
  const h = (i, j, k) => hash(xi + i, yi + j, zi + k, 7);
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), u), mix(h(0, 1, 0), h(1, 1, 0), u), v),
    mix(mix(h(0, 0, 1), h(1, 0, 1), u), mix(h(0, 1, 1), h(1, 1, 1), u), v), w);
}

// ---------- saving ----------
export const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(files) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, text] of files) {
    const data = Buffer.from(text), packed = deflateRawSync(data), nameBuf = Buffer.from(name), crc = crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(8, 8);
    head.writeUInt32LE(crc, 14); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(head, nameBuf, packed); centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + packed.length;
  }
  const size = centrals.reduce((n, b) => n + b.length, 0), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(size, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}
export const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

