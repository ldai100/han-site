// Sculpts Han's multi-color 3D figures (a dragon and a deer) and saves each one as a
// Bambu Studio .3mf with its color parts already assigned to filaments, plus a colored STL
// for the shop's 3D preview.
//
// Run: npm run figures   → writes incoming/<id>.3mf and public/models/<id>.stl
//
// How it works: each figure is described as a list of smooth shapes (tubes that change
// thickness, ellipsoids, thin wing skins) that melt into each other like clay. A computer
// "carves" the outside surface from that description, adds scales or fur, then cuts it into
// color parts (for example the dragon's gold belly, horns and wings).
// All sizes are millimeters; z = 0 is the print bed, figures face +x.
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import Module from "manifold-3d";

const wasm = await Module();
wasm.setup();
const { Manifold } = wasm;
const OUT = new URL("../incoming/", import.meta.url);
const MODELS = new URL("../public/models/", import.meta.url);
mkdirSync(OUT, { recursive: true });
const EDGE = Number(process.env.EDGE || 0.45); // detail: smaller = finer (and slower)

// ---------- little vector helpers ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.sqrt(dot(a, a));
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mirrorY = (pts) => pts.map(([x, y, z, ...r]) => [x, -y, z, ...r]);
// Smooth minimum: melts two shapes together with a fillet of size k.
const smin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

// ---------- shape distance functions (negative = inside) ----------
// A tube from a (radius ra) to b (radius rb), with round ends (Inigo Quilez's round cone).
function roundCone(p, a, b, r1, r2) {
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
function ellipsoid(p, c, r, axes) {
  const d = sub(p, c);
  const l = axes ? [dot(d, axes[0]), dot(d, axes[1]), dot(d, axes[2])] : d;
  const k0 = Math.hypot(l[0] / r[0], l[1] / r[1], l[2] / r[2]);
  const k1 = Math.hypot(l[0] / (r[0] * r[0]), l[1] / (r[1] * r[1]), l[2] / (r[2] * r[2]));
  return k1 === 0 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
}
// Distance to a flat triangle (for wing skins), minus half its thickness.
function triangle(p, a, b, c, half) {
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
const unit = (v) => { const l = len(v); return [v[0] / l, v[1] / l, v[2] / l]; };

// ---------- a sculpture = shapes sorted into a coarse grid so carving is fast ----------
class Sculpture {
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
const hash = (i, j, k, s) => { let h = (i * 374761393 + j * 668265263 + k * 2147483647 + s * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function cells(p, size) {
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
function noise(p, size) {
  const x = p[0] / size, y = p[1] / size, z = p[2] / size;
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const s = (t) => t * t * (3 - 2 * t);
  const u = s(fx), v = s(fy), w = s(fz);
  const h = (i, j, k) => hash(xi + i, yi + j, zi + k, 7);
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), u), mix(h(0, 1, 0), h(1, 1, 0), u), v),
    mix(mix(h(0, 0, 1), h(1, 0, 1), u), mix(h(0, 1, 1), h(1, 1, 1), u), v), w);
}

// ---------- carving: surface → solid parts, one per color ----------
// figure.color(p, groups) returns which color number (0, 1, 2…) a surface point gets.
function carve(fig) {
  const { sculpt, detail, color, colors } = fig;
  let errs = 0;
  const field = (q) => { try { const p = [q[0], q[1], q[2]]; const g = {}; const d = sculpt.eval(p, g); return detail ? detail(p, d, g) : d; } catch (e) { if (errs++ < 3) console.log("field error", e.message, q); return 1; } };
  console.log(`  carving ${fig.id} at ${EDGE} mm…`);
  const t0 = Date.now();
  // levelSet keeps where the function is positive, so flip the sign (our distances are negative inside).
  const solid = Manifold.levelSet((q) => -field(q), sculpt.bounds, EDGE).simplify(0.02);
  console.log(`  solid: ${(Date.now() - t0) / 1000}s, ${solid.numTri()} triangles`);
  // Color regions: for color c, everything closer to color c than to lower-numbered colors.
  const parts = [];
  let rest = solid;
  for (let c = colors.length - 1; c >= 1; c--) {
    const region = Manifold.levelSet((p) => {
      const g = {}, q = [p[0], p[1], p[2]];
      if (sculpt.eval(q, g) > 1.5) return -1; // only matters inside the figure: keeps the region small
      return color(q, g) >= c ? 1 : -1;
    }, sculpt.bounds, EDGE);
    const part = rest.intersect(region);
    rest = rest.subtract(region);
    parts[c] = part;
  }
  parts[0] = rest;
  return parts.map((m, i) => ({ mesh: m, color: colors[i] }));
}

// ---------- saving ----------
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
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
const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

// One object made of color parts. Bambu Studio reads Metadata/model_settings.config and puts each
// part on its own filament (1, 2, 3…), so the colors are already set when the file opens.
function save3mf(fig, parts) {
  const all = Manifold.union(parts.map((p) => p.mesh));
  const b = all.boundingBox();
  const shift = [128 - (b.min[0] + b.max[0]) / 2, 128 - (b.min[1] + b.max[1]) / 2, -b.min[2]];
  const n = parts.length, main = n + 1;
  const objects = parts.map((p, i) => {
    const mesh = p.mesh.getMesh(), v = mesh.vertProperties, np = mesh.numProp, t = mesh.triVerts;
    const verts = [], tris = [];
    for (let k = 0; k < v.length; k += np) verts.push(`<vertex x="${v[k].toFixed(4)}" y="${v[k + 1].toFixed(4)}" z="${v[k + 2].toFixed(4)}"/>`);
    for (let k = 0; k < t.length; k += 3) tris.push(`<triangle v1="${t[k]}" v2="${t[k + 1]}" v3="${t[k + 2]}"/>`);
    return `<object id="${i + 1}" name="${xml(`${fig.title} - ${p.color.label}`)}" type="model" pid="100" pindex="${i}"><mesh><vertices>${verts.join("")}</vertices><triangles>${tris.join("")}</triangles></mesh></object>`;
  });
  objects.push(`<object id="${main}" name="${xml(fig.title)}" type="model"><components>${parts.map((_, i) => `<component objectid="${i + 1}"/>`).join("")}</components></object>`);
  const materials = `<basematerials id="100">${parts.map((p) => `<base name="${xml(p.color.label)}" displaycolor="${p.color.hex}FF"/>`).join("")}</basematerials>`;
  const meta = { Title: fig.title, Designer: "Han", License: "Han's own design", Description: fig.description,
    CreationDate: new Date().toISOString().slice(0, 10), Application: "han-site design-figures.mjs" };
  const metaXml = Object.entries(meta).map(([k, v]) => `<metadata name="${k}">${xml(v)}</metadata>`).join("");
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">${metaXml}<resources>${materials}${objects.join("")}</resources><build><item objectid="${main}" transform="1 0 0 0 1 0 0 0 1 ${shift.join(" ")}"/></build></model>`;
  const config = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <object id="${main}">
    <metadata key="name" value="${xml(fig.title)}"/>
    <metadata key="extruder" value="1"/>
${parts.map((p, i) => `    <part id="${i + 1}" subtype="normal_part">
      <metadata key="name" value="${xml(`${fig.title} - ${p.color.label}`)}"/>
      <metadata key="extruder" value="${i + 1}"/>
    </part>`).join("\n")}
  </object>
</config>`;
  writeFileSync(new URL(`${fig.id}.3mf`, OUT), zip([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="text/xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`],
    ["3D/3dmodel.model", model],
    ["Metadata/model_settings.config", config],
  ]));

  // Colored STL for the shop: color 1 ("main") faces are left for the shop to paint in the picked
  // color; the other parts carry their fixed colors (VisCAM-style face colors).
  const tris = [];
  parts.forEach((p, i) => {
    const mesh = p.mesh.simplify(Number(process.env.SHOP_SIMPLIFY || 0.35)).getMesh(), v = mesh.vertProperties, np = mesh.numProp, t = mesh.triVerts;
    const hex = p.color.hex.replace("#", ""), r = parseInt(hex.slice(0, 2), 16) >> 3, g = parseInt(hex.slice(2, 4), 16) >> 3, bl = parseInt(hex.slice(4, 6), 16) >> 3;
    const packed = i === 0 ? 0x8000 : (r | (g << 5) | (bl << 10)); // 0x8000 = "use the default (main) color"
    for (let k = 0; k < t.length; k += 3) tris.push([t[k], t[k + 1], t[k + 2]].map((q) => [v[q * np], v[q * np + 1], v[q * np + 2]]), packed);
  });
  const count = tris.length / 2, buf = Buffer.alloc(84 + count * 50);
  buf.write("COLOR=", 0); buf.writeUInt8(255, 6); buf.writeUInt8(0, 7); buf.writeUInt8(255, 8); buf.writeUInt8(255, 9); // default = magenta marker
  buf.writeUInt32LE(count, 80);
  for (let i = 0; i < count; i++) {
    const [a, bb, c] = tris[i * 2], packed = tris[i * 2 + 1], o = 84 + i * 50;
    const u = sub(bb, a), w = sub(c, a), nn = unit([u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]].map((x) => x || 1e-9));
    [...nn, ...a, ...bb, ...c].forEach((x, j) => buf.writeFloatLE(x + (j >= 3 ? shift[j % 3] : 0), o + j * 4));
    buf.writeUInt16LE(packed, o + 48);
  }
  writeFileSync(new URL(`${fig.id}.stl`, MODELS), buf);

  const size = [0, 1, 2].map((i) => (b.max[i] - b.min[i]).toFixed(0)).join(" × ");
  const vol = all.volume(), area = all.surfaceArea(), shell = Math.min(vol, area * 0.85);
  const grams = Math.round(((shell + (vol - shell) * 0.15) / 1000) * 1.24);
  const ok = parts.every((p) => p.mesh.status() === "NoError" && !p.mesh.isEmpty());
  console.log(`${fig.id}.3mf  ${size} mm  ~${grams} g (+ supports)  parts: ${parts.map((p) => `${p.color.label} ${Math.round(p.mesh.volume() / 1000 * 1.24 * 0.4)}g`).join(", ")}  ${ok ? "✓" : "⚠️ EMPTY OR BROKEN PART"}`);
}

// =====================================================================================
// 🐉 Dragon: a standing western dragon, wings raised, tail curled on the ground.
// Colors: 1 = body (the color the kid picks), 2 = gold belly, horns, spines, claws, wing skin and eyes.
// =====================================================================================
function dragon() {
  const s = new Sculpture();
  // Spine from tail tip to the back of the head: [x, y, z, radius]
  const spine = [
    [-98, 26, 3.4, 1.4], [-92, 36, 3.6, 2.2], [-80, 42, 4.2, 3], [-66, 40, 5, 4], [-53, 30, 6.2, 5.2],
    [-42, 17, 9, 6.6], [-30, 7, 16, 8.6], [-18, 1, 25, 11.5], [-4, 0, 30, 13.5], [10, 0, 32, 14],
    [20, 0, 35, 12.5], [27, 0, 43, 9.2], [31, 0, 53, 7.6], [33, 0, 62, 6.8], [37, 0, 70, 6.6], [43, 0, 75, 7.4],
  ];
  s.tube("body", spine, 4);
  s.blob("body", [2, 0, 29], [22, 13.5, 12.5], 4);             // barrel chest / belly
  s.blob("body", [-14, 0, 28], [13, 12, 11], 4);               // hips
  // Head: skull, snout, jaw, brows, cheek bones.
  s.blob("head", [47, 0, 78], [9, 7.2, 7], 3);
  s.tube("head", [[50, 0, 78.5, 6.2], [60, 0, 76.8, 4.9], [69, 0, 74.6, 3.7]], 2.5);
  s.tube("head", [[46, 0, 73.5, 5], [57, 0, 71.6, 3.6], [67, 0, 70.6, 2.6]], 2);
  for (const y of [1, -1]) {
    s.blob("head", [53, 4.6 * y, 82.6], [4, 2.4, 2], 1.6);       // brow ridge
    s.blob("head", [48, 6.4 * y, 76], [5, 2.6, 3], 2);           // cheek
    s.blob("eye", [54.3, 5.3 * y, 80.4], [1.9, 1.5, 1.6], 0.6);  // eye
    s.cut([68.8, 2.1 * y, 76.2], 0.9);                           // nostril
    // Horns sweep back and curl down; smaller horns below them.
    s.tube("horn", [[46, 4.2 * y, 84, 2.5], [39, 7 * y, 90, 2], [31, 9 * y, 92, 1.4], [24, 10.5 * y, 89, 0.9], [21, 11 * y, 84, 0.35]], 1.2);
    s.tube("horn", [[46, 7 * y, 78.5, 1.5], [39, 11 * y, 78, 0.9], [34, 13 * y, 76, 0.3]], 1);
    s.tube("horn", [[43, 7.4 * y, 74.5, 1.2], [37, 11 * y, 72, 0.7], [33, 12.5 * y, 69, 0.25]], 0.8);
    // Teeth poking down from the upper jaw.
    for (const x of [58, 61.5, 65]) s.tube("claw", [[x, 3.1 * y, 73.2, 0.7], [x + 0.4, 3.1 * y, 70.6, 0.2]], 0.3);
  }
  // Back spines: from the head to the tail tip, biggest over the shoulders.
  for (let i = 1; i < spine.length - 2; i++) {
    const [x, y, z, r] = spine[i], [nx, ny, nz] = spine[i + 1];
    const dir = unit([nx - x, ny - y, nz - z]);
    const h = clamp(r * 0.95, 2.6, 10);
    for (const t of [0, 0.5]) {
      const bx = mix(x, nx, t), by = mix(y, ny, t), bz = mix(z, nz, t) + r * 0.7;
      s.tube("spike", [[bx, by, bz, Math.max(1.1, h * 0.3)], [bx - dir[0] * h * 0.6, by - dir[1] * h * 0.6, bz + h * 1.15 - dir[2] * h * 0.6, 0.35]], 0.9);
    }
  }
  for (const y of [1, -1]) {
    // Front legs: shoulder → elbow → wrist → paw, with 3 clawed toes.
    s.tube("leg", [[18, 9 * y, 30, 7], [21, 14 * y, 18, 4.6], [24, 14 * y, 7, 3.4], [27, 14 * y, 2.6, 3.1]], 3);
    for (const dy of [-3, 0, 3]) {
      s.tube("leg", [[27, 14 * y, 2.6, 2], [33, (14 + dy) * y, 1.6, 1.3]], 1);
      s.tube("claw", [[33, (14 + dy) * y, 1.6, 1], [36.2, (14 + dy * 1.15) * y, 0.8, 0.25]], 0.4);
    }
    // Back legs: big thigh, knee forward, hock back, foot forward.
    s.tube("leg", [[-16, 10 * y, 28, 10], [-6, 15 * y, 17, 6.4], [-17, 15 * y, 8, 3.9], [-10, 15 * y, 2.6, 3.4]], 3.5);
    for (const dy of [-3.2, 0, 3.2]) {
      s.tube("leg", [[-10, 15 * y, 2.6, 2.2], [-3.5, (15 + dy) * y, 1.7, 1.4]], 1);
      s.tube("claw", [[-3.5, (15 + dy) * y, 1.7, 1.05], [-0.2, (15 + dy * 1.15) * y, 0.8, 0.25]], 0.4);
    }
    // Wings: arm bone up and out, then 4 finger bones; skin stretched between them.
    const sh = [12, 9 * y, 42], el = [-2, 27 * y, 58], wr = [8, 38 * y, 80];
    const tips = [[-18, 64 * y, 92], [-34, 56 * y, 72], [-40, 42 * y, 52], [-30, 24 * y, 42]];
    s.tube("wingbone", [[...sh, 4.2], [...el, 2.6], [...wr, 2.1]], 2.5);
    s.tube("claw", [[...wr, 1.4], [wr[0] + 4, wr[1] + 1.5 * y, wr[2] + 3.5, 0.3]], 0.5); // thumb claw
    for (const tp of tips) s.tube("wingbone", [[...wr, 1.6], [...tp, 0.55]], 0.8);
    const skinPts = [wr, ...tips];
    for (let i = 1; i < skinPts.length - 1; i++) s.skin("wing", wr, skinPts[i], skinPts[i + 1], 1.3);
    s.skin("wing", wr, el, tips[3], 1.3);
    s.skin("wing", el, tips[3], sh, 1.3);
    s.skin("wing", sh, tips[3], [-14, 8 * y, 38], 1.3);
    // Scalloped trailing edge: scoop out the skin between finger tips.
    for (let i = 0; i < tips.length - 1; i++) {
      const a = tips[i], b = tips[i + 1], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      const toward = unit(sub(m, wr)), span = len(sub(a, b));
      s.cut([m[0] + toward[0] * span * 0.42, m[1] + toward[1] * span * 0.42, m[2] + toward[2] * span * 0.42], span * 0.5);
    }
  }
  s.build();

  // Gold underside: below the body's centerline, as overlapping belly plates.
  const under = (p) => {
    let best = 1e9, c = null, r = 0;
    for (let i = 0; i < spine.length - 1; i++) {
      const a = spine[i], b = spine[i + 1], ab = sub(b, a), t = clamp(dot(sub(p, a), ab) / dot(ab, ab), 0, 1);
      const q = [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], d = len(sub(p, q));
      if (d < best) { best = d; c = q; r = mix(a[3], b[3], t); }
    }
    const chest = 4 * clamp((p[0] + 30) / 10, 0, 1) * clamp((30 - p[0]) / 8, 0, 1); // the barrel chest hangs lower
    return p[2] < c[2] - r * 0.35 - chest;
  };
  return {
    id: "dragon3d", title: "Real Dragon", sculpt: s,
    description: "Multi-color 3D dragon figure: standing on four clawed legs, wings raised, tail curled. Color 1 = body, color 2 = belly, horns, spines, claws, wing skin and eyes.",
    colors: [{ label: "Body (picked color)", hex: "#b91c1c" }, { label: "Gold details", hex: "#f5b82e" }],
    color: (p, g) => {
      const near = Math.min(g.body ?? 99, g.head ?? 99, g.leg ?? 99, g.wingbone ?? 99);
      const gold = Math.min(g.horn ?? 99, g.spike ?? 99, g.claw ?? 99, g.wing ?? 99, g.eye ?? 99);
      if (gold < near - 0.15) return 1;
      if ((g.body ?? 99) <= Math.min(g.leg ?? 99, g.head ?? 99, g.wingbone ?? 99) + 0.5 && under(p)) return 1;
      return 0;
    },
    // Scales on the body, head and legs; ridged plates on the belly.
    detail: (p, d, g) => {
      if (Math.abs(d) > 1.2) return d;
      g.belly = (g.body ?? 99) <= Math.min(g.leg ?? 99, g.head ?? 99, g.wingbone ?? 99) + 0.5 && under(p);
      const skin = Math.min(g.body ?? 99, g.head ?? 99, g.leg ?? 99) < Math.min(g.wing ?? 99, g.horn ?? 99, g.spike ?? 99, g.claw ?? 99, g.eye ?? 99) - 0.2;
      if (!skin) return d;
      if (g.belly) return d + 0.35 * Math.abs(Math.sin((p[0] + p[2] * 0.4) * Math.PI / 2.6)) - 0.15; // belly plates
      const [f1, f2] = cells(p, 1.9);
      return d + 0.32 * clamp((f2 - f1) * 3, 0, 1) - 0.18; // raised scales with grooves between them
    },
  };
}

// =====================================================================================
// 🦌 Deer: a standing stag with antlers on a little round base.
// Colors: 1 = brown coat, 2 = cream belly, throat, muzzle, ears, tail and antlers, 3 = black eyes, nose, hooves and base.
// =====================================================================================
function deer() {
  const s = new Sculpture();
  s.tube("body", [[-34, 0, 66, 10.5], [-22, 0, 68, 12.5], [-4, 0, 68, 13], [12, 0, 67, 13], [20, 0, 69, 11]], 5);
  s.blob("body", [-28, 0, 67], [12, 11.5, 11.5], 4);                       // rump
  s.blob("body", [14, 0, 66], [11, 11.5, 13], 4);                         // chest
  s.tube("body", [[18, 0, 70, 10], [25, 0, 79, 7.2], [30, 0, 89, 6.2], [33, 0, 96, 6.2]], 3.5); // neck
  s.blob("head", [37, 0, 99], [7.5, 6, 6.6], 3);                           // skull
  s.tube("head", [[39, 0, 98.5, 5.4], [47, 0, 94.5, 4.2], [53, 0, 91.5, 3.3]], 2.5); // muzzle
  s.blob("nose", [55.6, 0, 91.8], [2.2, 2.9, 2.4], 0.8);
  s.tube("body", [[-40, 0, 68, 3.6], [-44, 0, 64, 3], [-45, 0, 59, 2]], 2);  // tail
  for (const y of [1, -1]) {
    s.blob("eye", [42.3, 5 * y, 101], [1.5, 1.2, 1.5], 0.5);
    s.cut([57.4, 1.5 * y, 91.6], 0.75);                                       // nostril
    // Ears: thin cupped leaves pointing out and up.
    const ear = [unit([-0.3, 0.55 * y, 0.78]), unit([0.95, 0, 0.3]), [0, 1, 0]];
    ear[2] = unit([ear[0][1] * ear[1][2] - ear[0][2] * ear[1][1], ear[0][2] * ear[1][0] - ear[0][0] * ear[1][2], ear[0][0] * ear[1][1] - ear[0][1] * ear[1][0]]);
    s.blob("ear", [34, 9.5 * y, 106], [8, 3, 1.3], 1.2, ear);
    // Antlers: main beam back and up, with 4 tines curving forward/up.
    const beam = [[36, 3.5 * y, 105, 2.3], [34, 8 * y, 113, 1.9], [30, 12 * y, 122, 1.7], [28, 14 * y, 132, 1.5], [31, 13 * y, 142, 1.2], [36, 11 * y, 149, 0.6]];
    s.tube("antler", beam, 1.2);
    s.tube("antler", [[35, 6 * y, 109, 1.4], [42, 7 * y, 114, 1.0], [45, 7 * y, 118, 0.5]], 0.8);  // brow tine
    s.tube("antler", [[30, 12 * y, 122, 1.3], [37, 13 * y, 129, 0.9], [40, 13 * y, 135, 0.45]], 0.8);
    s.tube("antler", [[28.5, 14 * y, 131, 1.2], [24, 18 * y, 139, 0.8], [23, 19 * y, 145, 0.4]], 0.8);
    s.tube("antler", [[30, 13.5 * y, 139, 1.0], [26, 15 * y, 147, 0.6], [25, 15 * y, 152, 0.3]], 0.6);
    // Front legs (straight, slim) and back legs (hock bends backward), each ending in a hoof.
    s.tube("leg", [[14, 7.5 * y, 62, 6.2], [16, 7.5 * y, 46, 4], [16.5, 7 * y, 30, 2.9], [17, 7 * y, 14, 2.3], [18, 7 * y, 5, 2.3]], 3);
    s.tube("hoof", [[18, 7 * y, 5, 2.4], [19.5, 7 * y, 1.4, 2.9]], 1);
    s.tube("leg", [[-26, 7.5 * y, 62, 9], [-21, 8.5 * y, 46, 5.6], [-30, 7.5 * y, 30, 3.2], [-28, 7 * y, 14, 2.4], [-27, 7 * y, 5, 2.3]], 3.5);
    s.tube("hoof", [[-27, 7 * y, 5, 2.4], [-25.5, 7 * y, 1.4, 2.9]], 1);
  }
  s.add("base", 1.2, [-50, -24, 0, 40, 24, 3], (p) => Math.max(ellipsoid([p[0], p[1], 0], [-4, 0, 0], [44, 22, 10]), p[2] - 2.6)); // round base
  s.build();
  return {
    id: "deer3d", title: "Real Deer", sculpt: s,
    description: "Multi-color 3D stag figure with antlers on a round base. Color 1 = brown coat, color 2 = cream (belly, throat, muzzle, ears, tail, antlers), color 3 = black (eyes, nose, hooves, base).",
    colors: [{ label: "Coat (brown)", hex: "#8b5a2b" }, { label: "Cream", hex: "#f3e6c8" }, { label: "Black", hex: "#1f1f1f" }],
    color: (p, g) => {
      const near = (k) => g[k] ?? 99;
      if (Math.min(near("eye"), near("nose"), near("hoof"), near("base")) < Math.min(near("body"), near("head"), near("leg"), near("ear"), near("antler")) - 0.1) return 2;
      if (near("antler") < Math.min(near("head"), near("body")) - 0.1) return 1;
      if (near("ear") < near("head") - 0.1 && p[1] * 0 === 0 && near("ear") < 99) {
        // inside of the ear (the side facing forward) is cream
        return p[0] > 33 ? 1 : 0;
      }
      if (near("body") < 99 && near("body") <= near("leg") + 1) {
        if (p[2] < 59 + 2.5 * Math.cos((p[0] + 5) / 16) && p[0] > -32 && p[0] < 22) return 1; // belly
        if (ellipsoid(p, [29, 0, 78], [9, 5, 10]) < 0) return 1;                // throat patch
        if (p[0] < -40 && p[2] < 66) return 1;                                  // under the tail
      }
      if (near("head") < 99 && p[0] > 50) return 1;                             // light muzzle tip
      if (near("leg") < near("body") && p[2] < 50 && ((p[0] > 0 && p[0] < 16) || (p[0] < -25 && p[0] > -40)) && p[2] > 30) return 0;
      return 0;
    },
    // Soft fur texture on the coat.
    detail: (p, d, g) => {
      if (Math.abs(d) > 1) return d;
      const fur = Math.min(g.body ?? 99, g.head ?? 99, g.leg ?? 99) < Math.min(g.antler ?? 99, g.hoof ?? 99, g.base ?? 99, g.eye ?? 99, g.nose ?? 99) - 0.2;
      if (!fur) return d;
      return d - 0.22 * (noise([p[0] * 2.2, p[1], p[2] * 0.7], 1.1) - 0.5);
    },
  };
}

if (process.env.PROBE) { const fig = dragon(); const b = fig.sculpt.bounds; console.log(b); let bad = 0, inside = 0; for (let i = 0; i < 200000; i++) { const p = [0, 1, 2].map((k) => b.min[k] + Math.random() * (b.max[k] - b.min[k])); const g = {}; let d; try { d = fig.sculpt.eval(p, g); d = fig.detail(p, d, g); fig.color(p, g); } catch (e) { console.log("error", p, e.message); process.exit(); } if (!Number.isFinite(d)) { bad++; if (bad < 3) console.log("bad", p, d); } if (d < 0) inside++; } console.log({ bad, inside }); process.exit(); }
const ONLY = process.env.ONLY;
for (const make of [dragon, deer]) {
  const fig = make();
  if (ONLY && ONLY !== fig.id) continue;
  save3mf(fig, carve(fig));
}
