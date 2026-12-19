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
import Module from "manifold-3d";
import { sub, dot, len, mix, clamp, mirrorY, smin, roundCone, ellipsoid, triangle, unit, Sculpture, hash, cells, noise, crcTable, crc32, zip, xml } from "./lib/sculpt.mjs";

const wasm = await Module();
wasm.setup();
const { Manifold } = wasm;
const OUT = new URL("../incoming/", import.meta.url);
const MODELS = new URL("../public/models/", import.meta.url);
mkdirSync(OUT, { recursive: true });
const EDGE = Number(process.env.EDGE || 0.45); // detail: smaller = finer (and slower)

// ---------- carving: surface → solid parts, one per color ----------
// figure.color(p, groups) returns which color number (0, 1, 2…) a surface point gets.
function carve(fig) {
  const { sculpt, detail, color, colors } = fig;
  let errs = 0;
  const field = (q) => { try { const p = [q[0], q[1], q[2]]; const g = {}; const d = sculpt.eval(p, g); return detail ? detail(p, d, g) : d; } catch (e) { if (errs++ < 3) console.log("field error", e.message, q); return 1; } };
  console.log(`  carving ${fig.id} at ${EDGE} mm…`);
  const t0 = Date.now();
  // levelSet keeps where the function is positive, so flip the sign (our distances are negative inside).
  const solid = Manifold.levelSet((q) => -field(q), sculpt.bounds, EDGE).simplify(fig.simplify ?? 0.02);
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
// 🐉 Cloud Dragon: a Chinese dragon (龙) coiled around a pillar of clouds, chasing the flaming pearl.
// A display piece: long scaly serpent body, deer antlers, flowing whiskers, mane and beard,
// four clawed legs, a fin crest down the back and a flame tail.
// Colors: 1 = body (the color the kid picks), 2 = gold (belly, mane, fins, antlers, whiskers,
// claws, eyes, flames, and the golden clouds, pearl and teeth).
// =====================================================================================
function dragon() {
  const s = new Sculpture();
  const BT = 11;                                         // top of the cloud base
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const UP = [0, 0, 1];
  // Catmull-Rom curve through [x, y, z, r] points, n samples per span.
  const spline = (pts, n) => {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(i - 1, 0)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(i + 2, pts.length - 1)];
      for (let j = 0; j < n; j++) {
        const t = j / n, t2 = t * t, t3 = t2 * t;
        out.push(p1.map((_, k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
      }
    }
    out.push(pts[pts.length - 1].slice());
    return out;
  };
  // A flame-shaped tuft: from base, out along dir, curling toward curl. Used for mane, fins, beard, fire.
  const flame = (group, base, dir, l, r, curl = [0, 0, 0], k = 0.8) => {
    const d = unit(dir);
    s.tube(group, [[...base, r], [...add(add(base, d, l * 0.45), curl, 0.35), r * 0.7], [...add(add(base, d, l * 0.8), curl, 0.8), r * 0.4], [...add(add(base, d, l), curl, 1.25), 0.3]], k);
  };

  // ---------- the body: a 1½-turn coil around the cloud pillar, then the neck over the top ----------
  const spine = [];   // { p, r, guide } — guide points roughly toward the belly
  const T0 = -2 * Math.PI, T1 = Math.PI;
  for (let th = T0; th <= T1 + 1e-6; th += 0.05) {
    const tau = (th - T0) / (T1 - T0);
    const R = mix(37, 23.5, ss(0, 0.4, tau));
    const r = 1.0 + 7.5 * Math.sin(Math.min(tau / 0.4, 1) * Math.PI / 2) - 1.2 * ss(0.55, 1, tau);
    const u = clamp((tau - 0.1) / 0.9, 0, 1);
    const z = BT + r * 0.75 + 64 * (0.3 * u * u * (3 - 2 * u) + 0.7 * u);
    const o = [Math.cos(th), Math.sin(th), 0];
    spine.push({ p: [R * o[0], R * o[1], z], r, guide: unit([-o[0] * 0.3, -o[1] * 0.3, -1]), tau, th });
  }
  const end = spine[spine.length - 1], prev = spine[spine.length - 3];
  const neckCtl = [[...prev.p, prev.r], [...end.p, end.r], [-20, -11, 90, 7.0], [-12, -15, 100, 6.6], [-2, -12, 107, 6.3], [6, -6, 110, 6.6]];
  const neck = spline(neckCtl, 8).slice(9);       // skip the span that repeats the coil
  neck.forEach((q, i) => spine.push({ p: q.slice(0, 3), r: q[3], guide: unit([mix(0.9, 0.25, i / neck.length), 0.1, -1]), tau: 1 + i / neck.length, neck: true }));
  // arc length and belly direction (guide made square to the body)
  let arc = 0;
  spine.forEach((q, i) => {
    const a = spine[Math.max(i - 1, 0)].p, b = spine[Math.min(i + 1, spine.length - 1)].p;
    q.t = unit(sub(b, a));
    q.belly = unit(sub(q.guide, scl(q.t, dot(q.guide, q.t))));
    q.side = cross(q.t, q.belly);
    if (i) arc += len(sub(q.p, spine[i - 1].p));
    q.s = arc;
  });
  s.tube("body", spine.map((q) => [...q.p, q.r]), 2.5);
  const at = (tau) => spine.reduce((a, b) => (Math.abs(b.tau - tau) < Math.abs(a.tau - tau) ? b : a));

  // Fin crest down the back, from behind the head to the tail, and a flame fan at the tail tip.
  for (let i = 3; i < spine.length - 10; i += 2) {
    const q = spine[i], back = scl(q.belly, -1), h = 1.2 + q.r * 0.55;
    const base = add(q.p, back, q.r * 0.8);
    s.tube("fin", [[...base, Math.max(0.8, q.r * 0.2)], [...add(add(base, back, h), q.t, -h * 0.75), 0.3]], 0.7);
  }
  const tip = spine[0];
  for (const a of [-0.9, -0.45, 0, 0.45, 0.9]) {
    const d = unit(add(scl(tip.t, -1), tip.side, a));
    flame("flame", add(tip.p, tip.t, 1.5), add(d, UP, 0.25), 13 - Math.abs(a) * 3, 1.5, scl(tip.side, a * 3 + 2));
  }
  // Mane: gold flames streaming back along the neck.
  for (let i = spine.length - 4; i > spine.length - 40; i -= 3) {
    const q = spine[i], back = scl(q.belly, -1);
    for (const sd of [-1, 1]) {
      const base = add(add(q.p, back, q.r * 0.55), q.side, sd * q.r * 0.45);
      flame("mane", base, add(add(back, q.side, sd * 0.7), q.t, -0.9), 11, 1.8, scl(q.t, -4));
    }
  }

  // ---------- clouds: a puffy base and a pillar of billows, with ruyi curls around the rim ----------
  s.blob("cloud", [0, 0, 3], [50, 47, 8], 3);
  for (let i = 0; i < 14; i++) {
    const a = i * Math.PI * 2 / 14 + 0.3 * Math.sin(i * 2.3);
    s.blob("cloud", [41 * Math.cos(a), 39 * Math.sin(a), 6], [11.5, 11.5, 6.5], 3);
    if (i % 2) { // a spiral curl on the rim, like carved Chinese clouds
      const c = [50.5 * Math.cos(a), 48 * Math.sin(a), 6.5], tg = [-Math.sin(a), Math.cos(a), 0], pts = [];
      for (let k = 0; k <= 16; k++) { const w = k / 16 * Math.PI * 2.4, rr = 5 * (1 - k / 20); pts.push([...add(add(c, tg, rr * Math.cos(w)), UP, rr * Math.sin(w)), 1.4 - k * 0.03]); }
      s.tube("cloud", pts, 0.6);
    }
  }
  for (let k = 0; k <= 10; k++) for (let j = 0; j < 3; j++) {
    const a = k * 1.1 + j * 2.09, rad = 11.5 - k * 0.25;
    s.blob("cloud", [5.5 * Math.cos(a), 5.5 * Math.sin(a), 12 + k * 6.8], [rad, rad, 6.5], 3);
  }
  // The flaming pearl, held up in the dragon's front claw beside its face.
  const PEARL = [33, -25, 90];
  s.blob("pearl", PEARL, [6.5, 6.5, 6.5], 0.5);
  for (const [a, l] of [[-1, 10], [-0.5, 13], [0, 15], [0.5, 13], [1, 10]]) flame("flame", add(PEARL, [-2.5 + Math.abs(a), a * 4, 3.5]), [-0.35, a * 0.7, 1], l, 2, [-4, a * 2.5, 0]);
  // ---------- legs ----------
  const claws = (palm, fwd, down, n = 4) => {
    const sideAx = unit(cross(fwd, down));
    for (let i = 0; i < n; i++) {
      const a = (i - (n - 1) / 2) * 0.42, d = unit(add(fwd, sideAx, Math.tan(a)));
      const knuckle = add(add(palm, d, 4.5), down, 0.5);
      s.tube("leg", [[...palm, 2], [...knuckle, 1.3]], 1);
      s.tube("claw", [[...knuckle, 1.15], [...add(add(knuckle, d, 2.4), down, 1.2), 0.8], [...add(add(knuckle, d, 3.4), down, 3.2), 0.25]], 0.4);
    }
  };
  const leg = (pts, tuftAt, tuftDir) => {
    s.tube("leg", pts, 2.5);
    for (const a of [-0.5, 0, 0.5]) flame("mane", pts[tuftAt].slice(0, 3), add(tuftDir, [0, 0, a]), 8, 1.4, [0, 0, a * 2]);
  };
  // Back legs: one stands on the cloud base, the other grips the pillar.
  const hb = at(0.3), o = [Math.cos(hb.th), Math.sin(hb.th), 0];
  const foot = [hb.p[0] + o[0] * 21 - hb.t[0] * 3, hb.p[1] + o[1] * 21 - hb.t[1] * 3, BT + 2.4];
  leg([[...add(hb.p, o, 3), 6.5], [...add(add(add(hb.p, o, 14), UP, 6), hb.t, -2), 4.6], [...add(foot, UP, 7), 3.2], [...foot, 2.6]], 1, scl(hb.t, -1));
  claws(foot, unit([hb.t[0], hb.t[1], 0]), [0, 0, -1]);
  const th2 = hb.th + 0.45, hp = [15.5 * Math.cos(th2), 15.5 * Math.sin(th2), hb.p[2] + 15];
  leg([[...add(hb.p, UP, 4), 6], [...add(add(add(hb.p, UP, 12), hb.t, 6), o, -2), 4.2], [...add(hp, o, 3), 3], [...add(hp, [Math.cos(th2), Math.sin(th2), 0], 1.5), 2.4]], 1, scl(hb.t, -1));
  claws(add(hp, [Math.cos(th2), Math.sin(th2), 0], 1.5), UP, [-Math.cos(th2), -Math.sin(th2), 0]);
  // Front legs: one grips the top of the pillar, one reaches for the pearl.
  leg([[-19, -4, 85, 5.6], [-12, 4, 92, 4.2], [-7, 7, 85, 3.1], [-4, 7, 82, 2.6]], 1, [-1, 0, 0.3]);
  claws([-4, 7, 82], unit([1, 0.3, 0]), [0, 0, -1]);
  leg([[-15, -17, 91, 5.6], [-2, -29, 94, 4.2], [16, -28, 88, 3.1], [24, -27, 86, 2.6]], 1, [-1, -0.3, 0.3]);
  claws([25, -27, 86], unit([1, 0.15, 0.35]), unit([0.2, 0.6, 0.2]));   // fingers curl around the pearl

  // ---------- head: built in its own frame (f = forward, sd = side, up) ----------
  const H0 = spine[spine.length - 1].p, f = unit([1, -0.12, -0.32]), sd = unit(cross(f, UP)), up = cross(sd, f);
  const L = (a, b, c) => add(add(add(H0, f, a), sd, b), up, c);
  const AX = [f, sd, up];
  s.blob("head", L(5, 0, 2), [10, 7.5, 7.5], 3, AX);                              // skull
  s.blob("head", L(13, 0, 5.5), [7, 5.5, 4], 2.5, AX);                            // forehead
  s.tube("head", [[...L(9, 0, 1), 6.2], [...L(21, 0, 0), 4.6], [...L(30, 0, 1), 4]], 2.5); // upper jaw
  s.blob("head", L(31.5, 0, 3), [4, 5.2, 3.4], 1.5, AX);                          // big upturned nose
  s.blob("head", L(24, 0, 4.2), [6, 3, 2], 1.5, AX);                              // nose ridge
  s.tube("head", [[...L(6, 0, -4), 4.6], [...L(17, 0, -9), 3.2], [...L(27, 0, -12), 2.4]], 2); // open lower jaw
  s.blob("head", L(27.5, 0, -12.5), [2.8, 3.2, 2.4], 1, AX);                     // chin
  s.tube("head", [[...L(12, 0, -3.5), 2], [...L(21, 0, -6), 1.6], [...L(29, 0, -4.5), 1.1], [...L(32, 0, -1.5), 0.7]], 1); // curled tongue
  for (const y of [1, -1]) {
    s.cut(L(34.5, 2.6 * y, 4.4), 1.4);                                            // nostril
    s.blob("head", L(15, 5 * y, 7.2), [5, 2.6, 2.2], 1.5, AX);                    // brow ridge
    s.blob("eye", L(16, 5.4 * y, 4.2), [2.9, 2.3, 2.7], 0.6, AX);                 // bulging eye
    s.cut(L(18.7, 6.2 * y, 4.6), 0.9);                                            // pupil (a dimple)
    s.blob("head", L(8, 6.8 * y, -1), [6, 3.2, 4.5], 2, AX);                      // cheek
    s.tube("tooth", [[...L(28, 3.2 * y, -2.5), 1.3], [...L(28.8, 3.2 * y, -7), 0.3]], 0.5);   // upper fang
    s.tube("tooth", [[...L(24.5, 2.6 * y, -10), 1.1], [...L(25, 2.6 * y, -6.5), 0.25]], 0.4); // lower fang
    for (const a of [14, 18, 22]) s.tube("tooth", [[...L(a, 4 * y, -3.4), 0.8], [...L(a, 4 * y, -5.5), 0.25]], 0.3);
    // flaming brows, cheek mane and the long whiskers
    s.tube("mane", [[...L(15, 5.5 * y, 8), 1.8], [...L(8, 8 * y, 12), 1.2], [...L(1, 9 * y, 13), 0.5]], 0.8);
    for (const [c, l] of [[2, 13], [-4, 12], [-9, 10]]) flame("mane", L(4, 7.5 * y, c), add(add(scl(f, -1), sd, 0.9 * y), up, c * 0.05), l, 1.9, scl(up, c < 0 ? -2 : 1.5));
    s.tube("whisker", spline([[...L(31, 4 * y, 0), 1.4], [...L(35, 11 * y, 3), 1.2], [...L(29, 18 * y, 1), 1.05], [...L(18, 21 * y, -5), 0.95], [...L(6, 20 * y, -2), 0.85], [...L(-6, 22 * y, -8), 0.75], [...L(-15, 19 * y, -4), 0.6]], 4), 0.6);
    // deer antlers, sweeping back, two tines each
    s.tube("antler", [[...L(3, 3.5 * y, 8), 2.4], [...L(-3, 6 * y, 15), 2], [...L(-11, 8 * y, 20), 1.6], [...L(-20, 8 * y, 22), 1.1], [...L(-27, 6 * y, 21), 0.6]], 1);
    s.tube("antler", [[...L(-3, 6 * y, 15), 1.4], [...L(0, 8 * y, 22), 0.9], [...L(-2, 9 * y, 26), 0.5]], 0.6);
    s.tube("antler", [[...L(-12, 8 * y, 20), 1.2], [...L(-12, 11 * y, 26), 0.5]], 0.6);
  }
  for (const b of [-2, 0, 2]) flame("mane", L(26, b, -14), add(scl(f, -0.6), up, -1), 9, 1.8, scl(f, -2)); // beard
  for (const b of [-3, 0, 3]) flame("mane", L(0, b, 7), add(scl(f, -1), up, 0.35), 12, 2, scl(up, -2));     // back of the head
  s.build();

  // Belly: the side of the body facing its guide direction, in gold plates.
  const nearest = (p) => {
    let best = 1e9, out = null;
    for (let i = 0; i < spine.length - 1; i++) {
      const a = spine[i], b = spine[i + 1], ab = sub(b.p, a.p), t = clamp(dot(sub(p, a.p), ab) / dot(ab, ab), 0, 1);
      const q = add(a.p, ab, t), d = len(sub(p, q));
      if (d < best) { best = d; out = { c: q, r: mix(a.r, b.r, t), belly: t < 0.5 ? a.belly : b.belly, s: mix(a.s, b.s, t) }; }
    }
    return out;
  };
  const isBelly = (p, g) => {
    if ((g.body ?? 99) > Math.min(g.leg ?? 99, g.head ?? 99, g.cloud ?? 99) + 0.5) return null;
    const n = nearest(p);
    return dot(sub(p, n.c), n.belly) > n.r * 0.3 ? n : null;
  };
  const GOLD = ["mane", "fin", "antler", "claw", "whisker", "eye", "flame"], WHITE = ["cloud", "pearl", "tooth"];
  const minOf = (g, ks) => Math.min(...ks.map((k) => g[k] ?? 99));
  return {
    id: "dragon3d", title: "Cloud Dragon", sculpt: s, simplify: 0.06, // keeps the files under the 25 MB limit; finer than the nozzle can print anyway
    description: "Multi-color Chinese dragon display piece: a long scaly dragon coiled around a pillar of clouds, chasing the flaming pearl. Color 1 = body, color 2 = gold clouds, pearl, belly, mane, fins, antlers, whiskers, claws and flames.",
    colors: [{ label: "Body (picked color)", hex: "#b91c1c" }, { label: "Gold clouds and details", hex: "#f5b82e" }],
    color: (p, g) => {
      const skin = minOf(g, ["body", "head", "leg"]), gold = minOf(g, GOLD), white = minOf(g, WHITE);
      if (white < Math.min(skin, gold) - 0.1) return 1;   // clouds, pearl and teeth are gold too (one fewer filament to swap)
      if (gold < skin - 0.15) return 1;
      return isBelly(p, g) ? 1 : 0;
    },
    detail: (p, d, g) => {
      if (Math.abs(d) > 1.2) return d;
      const skin = minOf(g, ["body", "head", "leg"]);
      if (skin > Math.min(minOf(g, GOLD), minOf(g, WHITE)) - 0.2) return d;
      const b = isBelly(p, g);
      if (b) return d + 0.35 * Math.abs(Math.sin(b.s * Math.PI / 3)) - 0.15;    // belly plates
      const [f1, f2] = cells(p, 1.7);
      return d + 0.32 * clamp((f2 - f1) * 3, 0, 1) - 0.18;                       // scales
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
