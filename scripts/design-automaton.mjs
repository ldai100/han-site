// 🐉 The Flapping Dragon: a crank-powered automaton kit.
//
// The working mechanism (base, crankshaft, eccentrics, rods, pushers, links, wing and head
// hinges) is designed and checked in cadsmith (scripts/automaton/dragon_automaton.py): it
// proves every part keeps clear of every other one through a whole turn of the crank.
// This script dresses that mechanism as a dragon: a sculpted body, a sculpted head and bony
// wings in two colors. Wherever a moving part passes, the sculpture is cut away (with 0.6 mm
// to spare), so the decoration can never jam the mechanism. Then every part is laid flat for
// printing and saved as Bambu Studio projects (one per print plate), plus a colored model for
// the shop.
//
// Run: npm run automaton   (needs incoming/automaton/mech/ from `uv run mech run … -p frames=361`)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import Module from "manifold-3d";
import { sub, dot, len, mix, clamp, unit, Sculpture, cells, zip, xml } from "./lib/sculpt.mjs";

const wasm = await Module();
wasm.setup();
const { Manifold, CrossSection, Mesh } = wasm;
const MECH = new URL("../incoming/automaton/mech/", import.meta.url);
const OUT = new URL("../incoming/automaton/", import.meta.url);
const MODELS = new URL("../public/models/", import.meta.url);
mkdirSync(OUT, { recursive: true });
const EDGE = Number(process.env.EDGE || 0.55);  // sculpture detail (mm): smaller = finer, slower
const GAP = 0.6;                                 // room left around every moving part
const STEP = Number(process.env.STEP || 1);      // sweep every STEP-th degree of the crank
const log = (...a) => console.log(...a);
const t0 = Date.now();
const lap = (what) => log(`  ${what} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);

// ---------- the mechanism from cadsmith ----------
const scene = JSON.parse(readFileSync(new URL("scene.json", MECH)));
const TF = scene.studies[0].transforms;          // part → [frame] → column-major 4×4
function loadStl(name) {
  const b = readFileSync(new URL(`parts/${name}.stl`, MECH));
  const n = b.readUInt32LE(80), keys = new Map(), verts = [], tris = new Uint32Array(n * 3);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      const o = 84 + i * 50 + 12 + k * 12;
      const v = [b.readFloatLE(o), b.readFloatLE(o + 4), b.readFloatLE(o + 8)];
      const key = v.map((x) => x.toFixed(4)).join(",");
      if (!keys.has(key)) { keys.set(key, verts.length / 3); verts.push(...v); }
      tris[i * 3 + k] = keys.get(key);
    }
  const m = new Manifold(new Mesh({ numProp: 3, vertProperties: new Float32Array(verts), triVerts: tris }));
  if (m.status() !== "NoError") throw new Error(`${name}.stl is not a closed solid: ${m.status()}`);
  return m;
}
const mech = Object.fromEntries(scene.parts.map((p) => [p.id, loadStl(p.id)]));
const frames = TF.shaft.length;
// 4×4 helpers (column-major, like three.js and manifold)
const mul = (a, b) => { const r = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let rr = 0; rr < 4; rr++) for (let k = 0; k < 4; k++) r[c * 4 + rr] += a[k * 4 + rr] * b[c * 4 + k]; return r; };
const inv = (m) => { // rigid transform inverse
  const R = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]], t = [m[12], m[13], m[14]];
  const Rt = [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];
  const tt = [-(Rt[0] * t[0] + Rt[3] * t[1] + Rt[6] * t[2]), -(Rt[1] * t[0] + Rt[4] * t[1] + Rt[7] * t[2]), -(Rt[2] * t[0] + Rt[5] * t[1] + Rt[8] * t[2])];
  return [Rt[0], Rt[1], Rt[2], 0, Rt[3], Rt[4], Rt[5], 0, Rt[6], Rt[7], Rt[8], 0, ...tt, 1];
};
const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const pose = (part, f) => (TF[part] ? TF[part][f] : ID);
// Everywhere `shape` (riding on `part`) goes during a turn, seen from `viewer` (null = the world).
// Poses that move the shape's corners less than `tol` mm from one already used are skipped.
function sweep(shape, part, viewer = null, tol = 0.35) {
  const b = shape.boundingBox();
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]);
  const apply = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
  const kept = [], list = [];
  for (let f = 0; f < frames; f += STEP) {
    const m = viewer ? mul(inv(pose(viewer, f)), pose(part, f)) : pose(part, f);
    const pts = corners.map((c) => apply(m, c));
    if (kept.some((q) => q.every((p, i) => len(sub(p, pts[i])) < tol))) continue;
    kept.push(pts);
    list.push(shape.transform(m));
  }
  const out = Manifold.union(list);
  for (const m of list) m.delete();   // free the copies (wasm memory isn't garbage-collected)
  return out;
}
// Grow a solid by GAP in every direction (the safety gap), before sweeping it.
const ball = Manifold.sphere(GAP, 8);
const grow = (m, tol = 0.1) => m.simplify(tol).minkowskiSum(ball);
const growSweep = (shape, part, viewer = null) => { const g = grow(shape), out = sweep(g, part, viewer); g.delete(); return out; };

// ---------- key positions (from the cadsmith model) ----------
const J = Object.fromEntries(scene.joints.map((j) => [j.name, j]));
const HINGE = J.j_wing_l.origin;               // left wing hinge: axis along X
const PIVOT = J.j_head.origin;                 // head pivot: axis along Y
const LEV = scene.pins.find((p) => p.name === "p_head").point;   // neck lever end
const BASE_TOP = mech.base.boundingBox().max[2];
const DIHEDRAL = 20 * Math.PI / 180;
log(`hinge ${HINGE.map((v) => v.toFixed(1))}, pivot ${PIVOT.map((v) => v.toFixed(1))}, base top ${BASE_TOP.toFixed(1)}, ${frames} frames`);

const cylX = (r, x0, x1, y, z, seg = 24) => Manifold.cylinder(x1 - x0, r, r, seg).rotate([0, 90, 0]).translate([x0, y, z]);
const cylY = (r, y0, y1, x, z, seg = 24) => Manifold.cylinder(y1 - y0, r, r, seg).rotate([-90, 0, 0]).translate([x, y0, z]);
const box = (x0, x1, y0, y1, z0, z1) => Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
const PIN = 1.0;                                // pin holes ø2 (1.75 mm filament)

// =====================================================================================
// Wings: the cadsmith hinge tube and lever, plus a bat-like membrane with gold bones.
// Drawn flat in (x, d) where d = distance out from the hinge, then tilted up 20°.
// =====================================================================================
function wingParts(side) {
  const [_, hy, zh] = HINGE, s = side;
  // Mechanism core (same as cadsmith): tube along the hinge + lever to the link pin.
  const tube = [-8, 9.5], lever = [5.5, 9.5];
  // flat coords → world (left wing); n = height above the hinge plane
  const toWorld = (m) => m.warp((v) => {
    const x = v[0], d = v[1], n = v[2];
    v[0] = x;
    v[1] = hy + d * Math.cos(DIHEDRAL) - n * Math.sin(DIHEDRAL);
    v[2] = zh + d * Math.sin(DIHEDRAL) + n * Math.cos(DIHEDRAL);
  });
  const W = [22, 42];                                   // wrist
  const tips = [[8, 94], [-14, 84], [-32, 64], [-44, 40]];
  const curve = (a, b, c, n = 10) => Array.from({ length: n - 1 }, (_, i) => { const t = (i + 1) / n; return [0, 1].map((k) => (1 - t) ** 2 * a[k] + 2 * (1 - t) * t * c[k] + t * t * b[k]); });
  const scallop = (a, b) => { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return curve(a, b, [mix(m[0], W[0], 0.62), mix(m[1], W[1], 0.62)]); };
  const outline = [[tube[0], 2], [tube[1], 2], [tube[1], 4.8], [16, 10], [21, 26], W, [18, 66], tips[0],
    ...scallop(tips[0], tips[1]), tips[1], ...scallop(tips[1], tips[2]), tips[2], ...scallop(tips[2], tips[3]), tips[3],
    ...curve(tips[3], [-11, 6.5], [-36, 14], 8), [-11, 6.5], [tube[0], 4.8]];
  // the flat outline is drawn for the left wing; the right wing is its mirror image
  const membrane = toWorld(new CrossSection([outline]).extrude(2.4).translate([0, 0, -4]));
  const bone = (a, b, ra, rb) => CrossSection.hull([CrossSection.circle(ra, 16).translate(a), CrossSection.circle(rb, 16).translate(b)]);
  const boneShapes = [bone([0.75, 5], W, 2.4, 1.9), bone(W, [20, 54], 1.9, 1.7), ...tips.map((t) => bone(W, t, 1.6, 0.45)),
    CrossSection.circle(2.8, 20).translate(W)];
  const bones = toWorld(CrossSection.union(boneShapes).extrude(1.5).translate([0, 0, -1.6]))
    .add(toWorld(CrossSection.hull([CrossSection.circle(1.6, 12).translate(W), CrossSection.circle(0.3, 8).translate([31, 46])]).extrude(1.5).translate([0, 0, -1.6])));
  const core = cylX(4, tube[0], tube[1], hy, zh, 32)
    .add(Manifold.hull([cylX(3.5, ...lever, hy, zh), cylX(3.5, ...lever, 5, zh)]))
    .add(box(...lever, 5, hy, zh - 4, zh - 3.5));      // lever reaches the bed too, so it prints flat
  let red = core.add(membrane).subtract(bones);
  let gold = bones;
  // keep clear of the hinge posts and the link that drives it
  const n = s > 0 ? "l" : "r";
  const keep = growSweep(mech.mounts.intersect(box(-30, 30, 8, 30, 60, 120)), "base", "wing_l").add(growSweep(mech.link_wing_l, "link_wing_l", "wing_l"));
  const holes = cylX(PIN, tube[0] - 1, tube[1] + 1, hy, zh, 12).add(cylX(PIN, lever[0] - 1, lever[1] + 1, 5, zh, 12));
  red = red.subtract(keep).subtract(holes);
  gold = gold.subtract(keep);
  if (s < 0) { red = red.mirror([0, 1, 0]); gold = gold.mirror([0, 1, 0]); }
  return { red, gold, name: `wing_${n}` };
}

// =====================================================================================
// Head: sculpted skull, snout, open jaw, brows, gold horns and eyes. It pivots at PIVOT
// and is drawn pointing a little down: turning the crank lifts it up to roar.
// =====================================================================================
function headSculpture() {
  const s = new Sculpture();
  const tilt = -14 * Math.PI / 180;
  const dir = [Math.cos(tilt), 0, Math.sin(tilt)], up = [-Math.sin(tilt), 0, Math.cos(tilt)];
  const P = (u, y, w) => [PIVOT[0] + u * dir[0] + w * up[0], y, PIVOT[2] + u * dir[2] + w * up[2]];
  const T = (u, y, w, r) => [...P(u, y, w), r];
  s.blob("head", P(13, 0, 4), [11, 8.5, 8.5], 3);                         // skull
  s.tube("head", [T(18, 0, 5, 7), T(30, 0, 3.5, 5.2), T(39, 0, 1.6, 3.8)], 3); // snout
  s.tube("head", [T(14, 0, -2.5, 5.5), T(26, 0, -6.5, 3.6), T(36, 0, -9, 2.4)], 2); // lower jaw, mouth open
  s.blob("head", P(5, 0, 1), [8, 7, 9], 3);                                // back of the skull onto the neck
  for (const y of [1, -1]) {
    s.blob("head", P(19, 5.2 * y, 9.5), [5, 2.6, 2.2], 1.6);              // brow ridge
    s.blob("head", P(12, 7.4 * y, 1), [6, 2.8, 3.4], 2);                  // cheek
    s.blob("eye", P(20.5, 6.1 * y, 7), [2.2, 1.6, 1.8], 0.6);            // eye
    s.cut(P(39.5, 2.2 * y, 4.2), 1.0);                                    // nostril
    // horns: up and back, then curling forward at the tip (they stay above the neck as the head lifts)
    s.tube("horn", [T(13, 4.6 * y, 11, 2.7), T(10, 6.5 * y, 17, 2.1), T(6, 8 * y, 22, 1.4), T(5, 8.6 * y, 26, 0.8), T(8, 9 * y, 28, 0.3)], 1.2);
    s.tube("horn", [T(9, 7.6 * y, 7, 1.4), T(4, 11 * y, 9, 0.8), T(2, 12.5 * y, 12, 0.3)], 0.9);
    for (const u of [26, 30, 34]) s.tube("claw", [T(u, 3.4 * y, -0.6, 0.8), T(u + 0.4, 3.4 * y, -3.4, 0.25)], 0.3);  // upper teeth
    for (const u of [24, 29]) s.tube("claw", [T(u, 2.6 * y, -6, 0.7), T(u - 0.2, 2.6 * y, -3.6, 0.22)], 0.3);       // lower teeth
  }
  s.build(3);
  return s;
}

// =====================================================================================
// Body: a crouching dragon on the castle base. Haunches, forelegs planted, chest, neck up to
// the head pivot, tail curling along the castle wall; gold belly plates and back spikes.
// =====================================================================================
function bodySculpture() {
  const s = new Sculpture();
  const zb = BASE_TOP;
  // spine: tail tip → hips → back → neck → head pivot  [x, y, z, r]
  const spine = [
    [-26, 24, zb + 2.2, 1.6], [-40, 26, zb + 2.8, 2.6], [-52, 18, zb + 3.6, 3.4], [-55, 6, zb + 4.6, 4.2],
    [-48, -2, zb + 6.5, 5.2], [-36, 0, zb + 13, 7.5], [-24, 0, zb + 21, 10.5], [-10, 0, zb + 26, 13],
    [6, 0, zb + 27, 14], [22, 0, zb + 25, 13], [34, 0, zb + 28, 11], [44, 0, zb + 30, 10], [PIVOT[0] - 2, 0, PIVOT[2] - 1, 9.6],
  ];
  s.tube("body", spine, 4);
  s.blob("body", [4, 0, zb + 22], [26, 15, 15], 5);                // barrel chest and belly
  s.blob("body", [-22, 0, zb + 17], [14, 13, 13], 5);              // hips
  for (const y of [1, -1]) {
    // haunches folded: thigh, shin down to a big back foot on the base
    s.blob("leg", [-24, 12 * y, zb + 14], [13, 6, 11], 3);
    s.tube("leg", [[-30, 15 * y, zb + 8, 5], [-18, 17 * y, zb + 4, 3.6], [-8, 17 * y, zb + 2.8, 3]], 2.5);
    for (const dy of [-3.2, 0, 3.2]) {
      s.tube("leg", [[-8, 17 * y, zb + 2.6, 2], [-2, (17 + dy) * y, zb + 1.8, 1.4]], 1);
      s.tube("claw", [[-2, (17 + dy) * y, zb + 1.8, 1.05], [1.4, (17 + dy * 1.15) * y, zb + 0.8, 0.28]], 0.4);
    }
    // forelegs: shoulder → elbow → wrist → paw planted under the chin, wrapped around the head posts
    const px = PIVOT[0], py = 9 * y;
    s.tube("leg", [[26, 10 * y, zb + 24, 6.5], [38, 13 * y, zb + 15, 5], [px - 2, py, zb + 8, 4.6], [px, py, zb + 3, 4.4]], 3);
    s.tube("leg", [[px, py, zb + 3, 4.4], [px, py, PIVOT[2] - 9, 4.4]], 2);     // forearm hugging the post
    for (const dy of [-2.8, 0, 2.8]) {
      s.tube("leg", [[px + 2, py, zb + 2.6, 2], [px + 7, (9 + dy) * y, zb + 1.7, 1.4]], 1);
      s.tube("claw", [[px + 7, (9 + dy) * y, zb + 1.7, 1.05], [px + 10.4, (9 + dy * 1.2) * y, zb + 0.8, 0.27]], 0.4);
    }
    // shoulders that wrap the wing hinge posts (the wing's swing is carved out of them later)
    s.blob("body", [0, 14 * y, HINGE[2] - 2], [16, 5, 7], 3);
    for (const x of [-11.5, 13]) s.tube("leg", [[x, 16.5 * y, BASE_TOP + 3, 4.6], [x, 16.8 * y, HINGE[2] - 6, 4.2], [x * 0.6, 14 * y, HINGE[2] - 3, 4.5]], 3);
  }
  // back spikes from the neck to the tail tip
  for (let i = 1; i < spine.length - 1; i++) {
    const [x, y, z, r] = spine[i], [nx, ny, nz] = spine[i + 1];
    const d = unit([nx - x, ny - y, nz - z]);
    const h = clamp(r * 0.62, 2.2, 7);
    for (const t of [0, 0.5]) {
      const bx = mix(x, nx, t), by = mix(y, ny, t), bz = mix(z, nz, t) + mix(r, spine[i + 1][3], t) * 0.82;
      s.tube("spike", [[bx, by, bz, Math.max(1, h * 0.32)], [bx + d[0] * h * 0.5, by + d[1] * h * 0.5, bz + h * 1.1, 0.35]], 0.9);
    }
  }
  s.build(3);
  return { s, spine };
}

// ---------- carving helpers ----------
function carveSolid(s, detail, bounds) {
  const solid = Manifold.levelSet((q) => { const p = [q[0], q[1], q[2]]; const g = {}; const d = s.eval(p, g); return -(detail ? detail(p, d, g) : d); }, bounds || s.bounds, EDGE).simplify(0.02);
  return solid;
}
function colorRegion(s, pick, bounds) {   // where pick(p, groups) is true, near the surface
  return Manifold.levelSet((q) => { const p = [q[0], q[1], q[2]], g = {}; if (s.eval(p, g) > 1.5) return -1; return pick(p, g) ? 1 : -1; }, bounds || s.bounds, EDGE);
}
const near = (g, ...names) => Math.min(...names.map((n) => g[n] ?? 99));
const scales = (p, d, g, size = 1.9) => {
  if (Math.abs(d) > 1.2) return d;
  if (near(g, "body", "head", "leg") > near(g, "horn", "spike", "claw", "eye") - 0.2) return d;
  const [f1, f2] = cells(p, size);
  return d + 0.3 * clamp((f2 - f1) * 3, 0, 1) - 0.16;
};
// =====================================================================================
log("🐉 Flapping Dragon");
const wl = wingParts(1), wr = wingParts(-1);
lap("wings");

// ---- head ----
const hs = headSculpture();
hs.bounds = { min: [PIVOT[0] - 22, -26, PIVOT[2] - 22], max: [PIVOT[0] + 46, 26, PIVOT[2] + 34] };
let head = carveSolid(hs, (p, d, g) => scales(p, d, g, 1.6));
const headGold = head.intersect(colorRegion(hs, (p, g) => near(g, "horn", "claw", "eye") < near(g, "head") - 0.15));
lap(`head sculpted: ${head.numTri()} triangles`);
// mechanism core: the two cheeks from the lever end to past the pivot
const cheeks = mech.head.intersect(box(LEV[0] - 6, PIVOT[0] + 12, -7, 7, PIVOT[2] - 9, PIVOT[2] + 9));
const headKeep = Manifold.union([
  growSweep(mech.mounts.intersect(box(PIVOT[0] - 30, PIVOT[0] + 30, -30, 30, BASE_TOP, 140)), "base", "head"),
  growSweep(mech.link_head, "link_head", "head"), growSweep(mech.pusher_head, "pusher_head", "head"),
]);
const headHoles = cylY(PIN, -20, 20, PIVOT[0], PIVOT[2], 12).add(cylY(PIN, -20, 20, LEV[0], LEV[2], 12));
// the space between the cheeks stays open for the link
const linkSlot = box(LEV[0] - 8, PIVOT[0] - 4, -2.5, 2.5, PIVOT[2] - 14, PIVOT[2] + 8);
const headAll = head.subtract(linkSlot).add(cheeks).subtract(headKeep).subtract(headHoles);
const headG = headGold.intersect(headAll);
const headR = headAll.subtract(headG);
lap("head carved around the mechanism");

// ---- body ----
const { s: bs, spine } = bodySculpture();
{
  const ev = bs.eval.bind(bs);
  bs.eval = (p, g) => Math.max(ev(p, g), BASE_TOP + 0.2 - p[2]); // flat bottom, standing on the castle
  bs.bounds = { min: [-62, -34, BASE_TOP - 1], max: [PIVOT[0] + 6, 34, PIVOT[2] + 26] };
}
const under = (p) => {   // belly side of the spine
  let best = 1e9, c = null, r = 0;
  for (let i = 0; i < spine.length - 1; i++) {
    const a = spine[i], b = spine[i + 1], ab = sub(b, a), t = clamp(dot(sub(p, a), ab) / dot(ab, ab), 0, 1);
    const q = [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], d = len(sub(p, q));
    if (d < best) { best = d; c = q; r = mix(a[3], b[3], t); }
  }
  return p[2] < c[2] - r * 0.3 && Math.abs(p[1]) < 11;
};
const bodyDetail = (p, d, g) => {
  if (Math.abs(d) > 1.2) return d;
  if (near(g, "body") <= near(g, "leg") + 0.5 && under(p) && near(g, "spike", "claw") > near(g, "body") + 0.2)
    return d + 0.35 * Math.abs(Math.sin((p[0] + p[2] * 0.3) * Math.PI / 3)) - 0.15;    // belly plates
  return scales(p, d, g);
};
let body = carveSolid(bs, bodyDetail);
const bodyGold = colorRegion(bs, (p, g) => near(g, "spike", "claw") < near(g, "body", "leg") - 0.15 ||
  (near(g, "body") <= near(g, "leg") + 0.5 && under(p)));
lap(`body sculpted: ${body.numTri()} triangles`);
// carve away everything that moves, as it moves
const movers = [
  [wl.red.add(wl.gold).intersect(box(-60, 40, 0, 50, 60, 140)), "wing_l"],
  [wr.red.add(wr.gold).intersect(box(-60, 40, -50, 0, 60, 140)), "wing_r"],
  [mech.link_wing_l, "link_wing_l"], [mech.link_wing_r, "link_wing_r"], [mech.pusher_wing, "pusher_wing"],
  [headAll, "head"], [mech.link_head, "link_head"], [mech.pusher_head, "pusher_head"],
];
const bodyKeep = Manifold.union(movers.map(([m, part]) => growSweep(m, part)));
lap("swept the moving parts");
const bodyHoles = Manifold.union([
  cylX(PIN, -30, 30, HINGE[1], HINGE[2], 12), cylX(PIN, -30, 30, -HINGE[1], HINGE[2], 12),     // wing hinge pins
  cylY(PIN, -30, 30, PIVOT[0], PIVOT[2], 12),                                                  // head pivot pin
]);
let bodyAll = body.subtract(bodyKeep).add(mech.mounts).subtract(bodyHoles);
const bodyG = bodyAll.intersect(bodyGold).subtract(mech.mounts);
const bodyR = bodyAll.subtract(bodyG);
lap("body carved around the mechanism");

// =====================================================================================
// Small mechanism fixes: a flange on each eccentric keeps its rod's ring on; the hand crank sits
// right against the wall and a collar on the far end of the shaft stops it sliding sideways.
// =====================================================================================
const shaftD = (x0, x1) => cylX(4, x0, x1, 0, J.j_crank.origin[2], 32).subtract(box(x0 - 1, x1 + 1, -5, 5, J.j_crank.origin[2] - 6, J.j_crank.origin[2] - 3));
function flanged(crank) {
  const b = crank.boundingBox(), c = [(b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2], R = (b.max[1] - b.min[1]) / 2;
  return crank.add(cylX(R + 3, b.min[0] - 1, b.min[0], c[0], c[1], 48).subtract(shaftD(b.min[0] - 2, b.min[0] + 1)));
}
const crankWing = flanged(mech.crank_wing), crankHead = flanged(mech.crank_head);
const wallL = mech.base.boundingBox().min[0], wallR = mech.base.boundingBox().max[0];
const handle = mech.handle.translate([wallL - 0.5 - mech.handle.boundingBox().max[0], 0, 0]);
const shaft = mech.shaft.add(shaftD(wallR - 1, wallR + 7));
const collar = cylX(7, wallR + 0.5, wallR + 4.5, 0, J.j_crank.origin[2], 48).subtract(shaftD(wallR, wallR + 5));

// =====================================================================================
// Castle base: the cadsmith base with stone bricks pressed into its outer faces.
// =====================================================================================
function castle() {
  const b = mech.base.boundingBox(), H = 7, L = 14, g = 0.45, dep = 0.6, grooves = [];
  for (const x of [b.min[0], b.max[0]]) {           // the two end walls
    const x0 = x < 0 ? x - 1 : x - dep;
    for (let k = 1; k * H < b.max[2]; k++) grooves.push(box(x0, x0 + 1 + dep, b.min[1] - 1, b.max[1] + 1, k * H - g, k * H + g));
    for (let k = 0; k * H < b.max[2]; k++)
      for (let y = b.min[1] + (k % 2 ? L / 2 : 0); y < b.max[1]; y += L) grooves.push(box(x0, x0 + 1 + dep, y - g, y + g, k * H, k * H + H));
  }
  for (const y of [b.min[1], b.max[1]]) {           // the long edges of the top
    const y0 = y < 0 ? y - 1 : y - dep;
    for (let x = b.min[0] + 7; x < b.max[0]; x += L) grooves.push(box(x - g, x + g, y0, y0 + 1 + dep, b.max[2] - 6, b.max[2] + 1));
  }
  return mech.base.subtract(Manifold.union(grooves));
}
const base = castle();
lap("castle base");

// =====================================================================================
// Check: nothing that moves may touch anything it doesn't turn on, at any crank angle.
// =====================================================================================
const finals = {
  base, shaft: shaft.add(crankWing).add(crankHead).add(handle).add(collar),
  rod_wing: mech.rod_wing, rod_head: mech.rod_head, pusher_wing: mech.pusher_wing, pusher_head: mech.pusher_head,
  link_wing_l: mech.link_wing_l, link_wing_r: mech.link_wing_r, link_head: mech.link_head,
  wing_l: wl.red.add(wl.gold), wing_r: wr.red.add(wr.gold), head: headAll, body: bodyAll,
};
const poseOf = { base: "base", body: "base", shaft: "shaft" };
// parts that slide or turn in a snug fit (shaft in its bearings, pushers in their guides, rods on the
// eccentrics) touch by design; every other pair must never overlap
const hinged = new Set(["base|shaft", "base|pusher_wing", "base|pusher_head", "shaft|rod_wing", "shaft|rod_head"]);
let worst = 0, worstPair = "";
const CHECK = !process.env.SKIP_CHECK;
const names = Object.keys(finals);
const simple = Object.fromEntries(names.map((n) => [n, finals[n].simplify(0.05)]));
for (let f = 0; CHECK && f < frames; f += 3) {
  const placed = Object.fromEntries(names.map((n) => [n, simple[n].transform(pose(poseOf[n] || n, f))]));
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const a = names[i], b = names[j];
    if (hinged.has(`${a}|${b}`) || hinged.has(`${b}|${a}`)) continue;
    const A = placed[a], B = placed[b];
    const ba = A.boundingBox(), bb = B.boundingBox();
    if ([0, 1, 2].some((k) => ba.max[k] < bb.min[k] || bb.max[k] < ba.min[k])) continue;
    const v = A.intersect(B).volume();
    if (v > worst) { worst = v; worstPair = `${a}/${b} at ${f}°`; }
  }
}
if (CHECK) log(worst > 0.5 ? `  ⚠️ parts collide: ${worst.toFixed(2)} mm³ (${worstPair})` : `  ✓ no collisions over a full turn (largest overlap ${worst.toFixed(2)} mm³)`);
lap("checked");

// =====================================================================================
// Shop model: the whole automaton put together (at a pose with the wings up), as a colored STL.
// Each face is marked with its color part (0 dragon, 1 details, 2 castle, 3 mechanism: the toy's `parts` in
// src/catalog.js) and the shop paints every part in the color the kid picked (public/render-toy.js).
// =====================================================================================
const GOLD = "#f5b82e", STONE = "#9ca3af", WHITE = "#e5e7eb", BRASS = "#d97706";
function writeColoredStl(file, parts, simplify = 0.3) {
  const tris = [];
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const { mesh, part } of parts) {
    const m = mesh.simplify(simplify).getMesh(), v = m.vertProperties, np = m.numProp, t = m.triVerts;
    const packed = part | (31 << 10); // red = part number, green = shadow (none), blue = 31
    for (let k = 0; k < t.length; k += 3) {
      const pts = [t[k], t[k + 1], t[k + 2]].map((q) => [v[q * np], v[q * np + 1], v[q * np + 2]]);
      for (const p of pts) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
      tris.push([pts, packed]);
    }
  }
  const shift = [-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]];
  const buf = Buffer.alloc(84 + tris.length * 50);
  buf.write("COLOR=", 0); buf.writeUInt8(255, 6); buf.writeUInt8(0, 7); buf.writeUInt8(255, 8); buf.writeUInt8(255, 9);
  buf.writeUInt32LE(tris.length, 80);
  tris.forEach(([[a, b, c], packed], i) => {
    const o = 84 + i * 50, u = sub(b, a), w = sub(c, a);
    const n = unit([u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]].map((x) => x || 1e-9));
    [...n, ...a, ...b, ...c].forEach((x, j) => buf.writeFloatLE(x + (j >= 3 ? shift[j % 3] : 0), o + j * 4));
    buf.writeUInt16LE(packed, o + 48);
  });
  writeFileSync(file, buf);
  log(`  ${file.pathname.split("/").slice(-2).join("/")}: ${(buf.length / 1e6).toFixed(1)} MB, ${hi.map((h, i) => (h - lo[i]).toFixed(0)).join(" × ")} mm`);
}
const SHOW = Number(process.env.SHOW_FRAME || 250);      // crank angle for the shop picture
const at = (m, part) => m.transform(pose(part, SHOW));
writeColoredStl(new URL("automaton.stl", MODELS), [
  { mesh: bodyR, part: 0 }, { mesh: bodyG, part: 1 },
  { mesh: at(headR, "head"), part: 0 }, { mesh: at(headG, "head"), part: 1 },
  { mesh: at(wl.red, "wing_l"), part: 0 }, { mesh: at(wl.gold, "wing_l"), part: 1 },
  { mesh: at(wr.red, "wing_r"), part: 0 }, { mesh: at(wr.gold, "wing_r"), part: 1 },
  { mesh: base, part: 2 },
  { mesh: at(finals.shaft, "shaft"), part: 3 },
  ...["rod_wing", "rod_head"].map((n) => ({ mesh: at(mech[n], n), part: 3 })),
  ...["pusher_wing", "pusher_head", "link_wing_l", "link_wing_r", "link_head"].map((n) => ({ mesh: at(mech[n], n), part: 3 })),
]);
lap("saved the shop model");

// =====================================================================================
// Printing: lay every part flat and save one Bambu Studio project per plate.
// The body splits across at the wing-hinge height, like a bearing cap: the bottom shell drops onto
// the castle over the pushers, the links, wings and head are pinned in from above, then the top
// shell drops on and captures the wing hinge pins. The head splits down the middle (glued, with
// pins). Pegs from the feet go into the castle.
// =====================================================================================
const SPLIT = HINGE[2];
const halfBox = (side) => box(-1e3, 1e3, side > 0 ? 0 : -1e3, side > 0 ? 1e3 : 0, -1e3, 1e3);
// Pin holes across the y = 0 split, only where a pin has solid material all around.
function splitPins(solid, want = 3, spacing = 18) {
  const b = solid.boundingBox(), found = [];
  for (let x = b.min[0] + 4; x < b.max[0] - 4; x += 2)
    for (let z = b.min[2] + 4; z < b.max[2] - 4; z += 2) {
      const probe = cylY(2.8, -6.5, 6.5, x, z, 16);
      if (solid.intersect(probe).volume() >= probe.volume() * 0.995) found.push([x, z]);
    }
  // spread them out: start from the two ends, then fill in
  const picks = [];
  found.sort((a, b) => a[0] - b[0]);
  for (const c of [found[0], found[found.length - 1], ...found]) {
    if (!c || picks.length >= want) break;
    if (!picks.some(([px, pz]) => Math.hypot(px - c[0], pz - c[1]) < spacing)) picks.push(c);
  }
  return picks;
}
const pinHoles = (picks) => Manifold.union(picks.map(([x, z]) => cylY(PIN, -5.5, 5.5, x, z, 12)));
// the same, for pins standing up across the body's split at z = SPLIT
function capPins(solid, want = 4, spacing = 25) {
  const b = solid.boundingBox(), found = [];
  for (let x = b.min[0] + 4; x < b.max[0] - 4; x += 2)
    for (let y = b.min[1] + 4; y < b.max[1] - 4; y += 2) {
      const probe = Manifold.cylinder(13, 2.8, 2.8, 16).translate([x, y, SPLIT - 6.5]);
      if (solid.intersect(probe).volume() >= probe.volume() * 0.995) found.push([x, y]);
    }
  const picks = [];
  found.sort((a, b) => a[0] - b[0]);
  for (const c of [found[0], found[found.length - 1], ...found]) {
    if (!c || picks.length >= want) break;
    if (!picks.some(([px, py]) => Math.hypot(px - c[0], py - c[1]) < spacing)) picks.push(c);
  }
  return picks;
}
const bodyAllF = bodyR.add(bodyG);
const bodyPins = capPins(bodyAllF, 4, 25), headPins = splitPins(headR.add(headG), 2, 10);
log(`  pins: body cap ${bodyPins.length}, head halves ${headPins.length}`);
// feet pegs: vertical holes up into the feet and down into the castle top
const pegs = [];
{
  const bb = bodyAllF.boundingBox();
  for (let x = bb.min[0] + 3; x < bb.max[0] - 3; x += 2)
    for (let y = bb.min[1] + 3; y < bb.max[1] - 3; y += 2) {
      const up = Manifold.cylinder(4, 2.2, 2.2, 16).translate([x, y, BASE_TOP + 0.2]);
      const down = Manifold.cylinder(5, 2.2, 2.2, 16).translate([x, y, BASE_TOP - 5]);
      if (pegs.some(([px, py]) => Math.hypot(px - x, py - y) < 22)) continue;
      if (bodyAllF.intersect(up).volume() > up.volume() * 0.99 && base.intersect(down).volume() > down.volume() * 0.99) pegs.push([x, y]);
    }
}
const pegHoles = Manifold.union(pegs.map(([x, y]) => Manifold.cylinder(9.5, PIN, PIN, 12).translate([x, y, BASE_TOP - 5])));
log(`  feet pegs: ${pegs.length}`);
const cutBody = (m) => m.subtract(Manifold.union(bodyPins.map(([x, y]) => Manifold.cylinder(11, PIN, PIN, 12).translate([x, y, SPLIT - 5.5])))).subtract(pegHoles);
const cutHead = (m) => m.subtract(pinHoles(headPins));
const baseP = base.subtract(pegHoles);

// lay flat: rotate, then sit on the bed
const flat = (m) => { const b = m.boundingBox(); return m.translate([-b.min[0], -b.min[1], -b.min[2]]); };
const lay = (parts, rot, about = [0, 0, 0]) => {
  const r = parts.map((p) => ({ ...p, mesh: p.mesh.translate(about.map((v) => -v)).rotate(rot) }));
  const all = Manifold.union(r.map((p) => p.mesh)), b = all.boundingBox();
  return r.map((p) => ({ ...p, mesh: p.mesh.translate([-b.min[0], -b.min[1], -b.min[2]]) }));
};
const half = (red, gold, side, pinsCut) => lay([
  { mesh: pinsCut(red.intersect(halfBox(side))), slot: 1 }, { mesh: pinsCut(gold.intersect(halfBox(side))), slot: 2 },
], [side > 0 ? 90 : -90, 0, 0]);
const shell = (red, gold, top) => {
  const keep = top ? box(-1e3, 1e3, -1e3, 1e3, SPLIT, 1e3) : box(-1e3, 1e3, -1e3, 1e3, -1e3, SPLIT);
  return lay([{ mesh: cutBody(red).intersect(keep), slot: 1 }, { mesh: cutBody(gold).intersect(keep), slot: 2 }], top ? [180, 0, 0] : [0, 0, 0]);
};
const wingFlat = (w, side) => lay([{ mesh: w.red, slot: 1 }, { mesh: w.gold, slot: 2 }], [-20 * side, 0, 0], [0, side * HINGE[1], HINGE[2]]);
const one = (mesh, rot, slot = 1) => lay([{ mesh, slot }], rot);
const plates = [
  { id: "automaton-wings", title: "Flapping Dragon - wings and head", colors: ["#b91c1c", GOLD], objects: [
    ["Left wing", wingFlat(wl, 1)], ["Right wing", wingFlat(wr, -1)],
    ["Head (left half)", half(headR, headG, 1, cutHead)], ["Head (right half)", half(headR, headG, -1, cutHead)],
  ] },
  { id: "automaton-body", title: "Flapping Dragon - body", colors: ["#b91c1c", GOLD], objects: [
    ["Body (bottom)", shell(bodyR, bodyG, false)], ["Body (top)", shell(bodyR, bodyG, true)],
  ] },
  { id: "automaton-castle", title: "Flapping Dragon - castle and mechanism", colors: [STONE, BRASS], objects: [
    ["Castle base", one(baseP, [180, 0, 0])],
    ["Crankshaft", one(shaft, [0, 0, 0], 2)], ["Shaft collar", one(collar, [0, 90, 0], 2)], ["Hand crank", one(handle, [0, 90, 0], 2)],
    ["Wing eccentric", one(crankWing, [0, -90, 0], 2)], ["Head eccentric", one(crankHead, [0, -90, 0], 2)],
    ["Wing rod", one(mech.rod_wing, [0, 90, 0], 2)], ["Head rod", one(mech.rod_head, [0, 90, 0], 2)],
    ["Wing pusher", one(mech.pusher_wing, [0, 90, 0], 2)], ["Head pusher", one(mech.pusher_head, [0, 90, 0], 2)],
    ["Wing link (left)", one(mech.link_wing_l, [0, 90, 0], 2)], ["Wing link (right)", one(mech.link_wing_r, [0, 90, 0], 2)],
    ["Head link", one(mech.link_head, [90, 0, 0], 2)],
  ] },
];
const bboxOf = (parts) => parts.reduce((acc, p) => { const b = p.mesh.boundingBox();
  return { min: acc.min.map((v, i) => Math.min(v, b.min[i])), max: acc.max.map((v, i) => Math.max(v, b.max[i])) }; }, { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] });
// Bambu Studio project: each object is placed in a row; slicing re-arranges them on the plate.
function savePlate(plate) {
  let nextId = 1, x = 0, y = 0, rowH = 0;
  const objects = [], items = [], configs = [], mats = plate.colors.map((hex, i) => `<base name="Filament ${i + 1}" displaycolor="${hex}FF"/>`);
  for (const [name, parts] of plate.objects) {
    const live = parts.filter((p) => !p.mesh.isEmpty() && p.mesh.volume() > 1);
    const ids = [];
    for (const p of live) {
      const m = p.mesh.getMesh(), v = m.vertProperties, np = m.numProp, t = m.triVerts, vs = [], ts = [];
      for (let k = 0; k < v.length; k += np) vs.push(`<vertex x="${v[k].toFixed(4)}" y="${v[k + 1].toFixed(4)}" z="${v[k + 2].toFixed(4)}"/>`);
      for (let k = 0; k < t.length; k += 3) ts.push(`<triangle v1="${t[k]}" v2="${t[k + 1]}" v3="${t[k + 2]}"/>`);
      const id = nextId++;
      objects.push(`<object id="${id}" name="${xml(name)} ${p.slot}" type="model" pid="100" pindex="${p.slot - 1}"><mesh><vertices>${vs.join("")}</vertices><triangles>${ts.join("")}</triangles></mesh></object>`);
      ids.push([id, p.slot]);
    }
    const main = nextId++, b = bboxOf(live);
    objects.push(`<object id="${main}" name="${xml(name)}" type="model"><components>${ids.map(([id]) => `<component objectid="${id}"/>`).join("")}</components></object>`);
    const w = b.max[0] - b.min[0], h = b.max[1] - b.min[1];
    if (x + w > 240) { x = 0; y += rowH + 8; rowH = 0; }
    items.push(`<item objectid="${main}" transform="1 0 0 0 1 0 0 0 1 ${(x + 8).toFixed(2)} ${(y + 8).toFixed(2)} 0"/>`);
    x += w + 8; rowH = Math.max(rowH, h);
    configs.push(`  <object id="${main}">\n    <metadata key="name" value="${xml(name)}"/>\n    <metadata key="extruder" value="${ids[0][1]}"/>\n${ids.map(([id, slot]) =>
      `    <part id="${id}" subtype="normal_part">\n      <metadata key="name" value="${xml(name)} ${slot}"/>\n      <metadata key="extruder" value="${slot}"/>\n    </part>`).join("\n")}\n  </object>`);
  }
  const meta = { Title: plate.title, Designer: "Han", License: "Han's own design", CreationDate: new Date().toISOString().slice(0, 10), Application: "han-site design-automaton.mjs" };
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">${Object.entries(meta).map(([k, v]) => `<metadata name="${k}">${xml(v)}</metadata>`).join("")}<resources><basematerials id="100">${mats.join("")}</basematerials>${objects.join("")}</resources><build>${items.join("")}</build></model>`;
  writeFileSync(new URL(`${plate.id}.3mf`, OUT), zip([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="text/xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`],
    ["3D/3dmodel.model", model],
    ["Metadata/model_settings.config", `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n${configs.join("\n")}\n</config>`],
  ]));
  const sizes = plate.objects.map(([n, parts]) => { const b = bboxOf(parts); return `${n} ${[0, 1, 2].map((i) => (b.max[i] - b.min[i]).toFixed(0)).join("×")}`; });
  log(`  ${plate.id}.3mf: ${sizes.join(", ")}`);
}
for (const plate of plates) savePlate(plate);
lap("saved the print plates");
