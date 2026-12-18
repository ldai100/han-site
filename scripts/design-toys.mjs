// Designs Han's own print-in-place toys and saves each one as a .3mf for Bambu Studio.
// Run: npm run design   → writes incoming/<id>.3mf, then `npm run import-toys` brings them into the shop.
//
// The toys follow the kinds of prints kids love most (articulated "flexi" animals,
// fidget rings, spinning tops, and block puzzles), but every shape here is designed from scratch.
// All sizes are millimeters, flat on the print bed (z = 0 is the bed).
//
// ✏️ Han: change the numbers at the top of each toy and run it again.
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import Module from "manifold-3d";

const wasm = await Module();
wasm.setup();
const { Manifold, CrossSection } = wasm;

const OUT = new URL("../incoming/", import.meta.url);
mkdirSync(OUT, { recursive: true });
const Q = 96; // circle smoothness (segments in a full circle)

// ---------- shape helpers ----------

// Turn a list of [radius, height] points into a ring/solid of revolution (counter-clockwise fixed for you).
function lathe(points) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    area += x1 * y2 - x2 * y1;
  }
  return Manifold.revolve([area < 0 ? [...points].reverse() : points], Q);
}

const circle = (r, x = 0, y = 0) => CrossSection.circle(r, Q).translate([x, y]);

// A flat shape from a list of [x, y] corners, in either winding order.
function poly(pts) {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    area += x1 * y2 - x2 * y1;
  }
  return new CrossSection([area < 0 ? [...pts].reverse() : pts]);
}
// The same shape mirrored to the other side (y → -y) when s = -1.
const side = (pts, s) => poly(pts.map(([x, y]) => [x, s * y]));

// ---------- Print-in-place joints (used by the snake, dragon, fox and octopus) ----------
// Each joint is a "diamond" pin (fat in the middle) inside a matching socket with a gap all
// around, so the pin can't fall out but turns freely. A wedge-shaped slot lets the neck swing.
// A piece is built facing +x: its pin (if any) is at (0, 0) and its body runs back toward -x.
const BIG = { H: 7, R: 6, GAP: 0.6, CLEAR: 0.45, PIN_END: 1.9, PIN_MID: 2.75, NECK: 1.2, WEDGE: 50 };
const SMALL = { H: 6, R: 4.5, GAP: 0.6, CLEAR: 0.45, PIN_END: 1.5, PIN_MID: 2.2, NECK: 1.0, WEDGE: 50 };

function jointKit(J) {
  const { H, R, GAP, CLEAR, PIN_END, PIN_MID, NECK, WEDGE } = J;
  const pin = lathe([[0, 0], [PIN_END, 0], [PIN_MID, H / 2], [PIN_END, H], [0, H]]);
  const hole = lathe([[0, -1], [PIN_END + CLEAR, -1], [PIN_END + CLEAR, 0],
    [PIN_MID + CLEAR, H / 2], [PIN_END + CLEAR, H], [PIN_END + CLEAR, H + 1], [0, H + 1]]);
  const w = (WEDGE * Math.PI) / 180, far = R * 3;
  const slot = poly([[0, 0], [-far * Math.cos(w), far * Math.sin(w)], [-far * Math.cos(w), -far * Math.sin(w)]])
    .intersect(circle(R + 1)).extrude(H + 2).translate([0, 0, -1]);
  const socketCut = hole.add(slot);
  const frontClear = circle(R + GAP).extrude(H + 20).translate([0, 0, -1]);
  const neck = Manifold.cube([R + GAP + 1.5, NECK * 2, H]).translate([-(R + GAP + 1.5), -NECK, 0]);
  return {
    J,
    // Give a piece a pin at its front (0, 0).
    withPin: (m) => m.subtract(frontClear).add(neck).add(pin),
    // Cut a socket into a piece at (x, y), its slot opening toward `deg` + 180°.
    withSocket: (m, x, y, deg = 0) => m.subtract(socketCut.rotate([0, 0, deg]).translate([x, y, 0])),
  };
}

// Place a chain of pieces. Each piece is { m, back } where `back` is its socket for the next
// piece, in its own coordinates ([x, y]); the first piece goes at (x, y) facing `heading` degrees,
// and each next piece turns by turns[i] degrees.
function chain(pieces, x, y, heading, turns = []) {
  const out = [];
  pieces.forEach((p, i) => {
    out.push(p.m.rotate([0, 0, heading]).translate([x, y, 0]));
    if (!p.back) return;
    const a = (heading * Math.PI) / 180;
    x += p.back[0] * Math.cos(a) - p.back[1] * Math.sin(a);
    y += p.back[0] * Math.sin(a) + p.back[1] * Math.cos(a);
    heading += turns[i] || 0;
  });
  return out;
}

// A plain body piece: pin in front, socket P mm behind, `bulge` = extra width in the middle.
function bodyPiece(kit, P, { bulge = 0, extras = [], last = false, tail = null } = {}) {
  const { R, H } = kit.J;
  let outline;
  if (tail) outline = CrossSection.hull([circle(R, 0, 0), circle(tail.mid, -tail.len * 0.4, 0), circle(tail.tip, -tail.len, 0)]);
  else {
    outline = CrossSection.hull([circle(R, 0, 0), circle(R + bulge, -P / 2, 0), circle(R, -P, 0)]);
    // Near the back joint, stay inside the socket's circle or a 60° fan pointing forward,
    // so the next piece can swing without bumping a wide body (matters for fat tail pieces).
    const fan = poly([[-P, 0], [-P + 60 * Math.cos(Math.PI / 3), 60 * Math.sin(Math.PI / 3)], [-P + 60, 0], [-P + 60 * Math.cos(Math.PI / 3), -60 * Math.sin(Math.PI / 3)]]);
    outline = outline.intersect(fan.add(circle(R, -P, 0)));
  }
  let m = outline.extrude(H);
  for (const e of extras) m = m.add(e);
  m = kit.withPin(m);
  if (!last && !tail) m = kit.withSocket(m, -P, 0);
  return { m, back: last || tail ? null : [-P, 0] };
}

// A wiggly up-and-down pattern of turns for printing in a gentle S-curve.
const wiggle = (n, deg) => Array.from({ length: n }, (_, i) => deg * (Math.floor(i / 3) % 2 ? -1 : 1));

// ---------- 🐍 Flexi Snake ----------
function flexiSnake() {
  const kit = jointKit(BIG), { H, R } = BIG, P = 15;
  let head = CrossSection.hull([circle(9, 6, 0), circle(R, -P, 0)]).extrude(H);
  const eye = Manifold.cylinder(1.2, 1.7, 1.7, 48).translate([0, 0, H - 1]);
  head = kit.withSocket(head.subtract(eye.translate([9, 4.2, 0])).subtract(eye.translate([9, -4.2, 0])), -P, 0);
  const pieces = [{ m: head, back: [-P, 0] }];
  for (let i = 0; i < 9; i++) pieces.push(bodyPiece(kit, P));
  pieces.push(bodyPiece(kit, P, { tail: { mid: R - 1, tip: 1.6, len: 34 } }));
  return chain(pieces, 0, 0, 0, wiggle(11, 9));
}

// ---------- 🐉 Crystal Dragon: like the famous articulated crystal dragons ----------
// Faceted crystal spikes down its back, horns, 4 legs, two big wings, and a spiky tail.
function crystalDragon() {
  const kit = jointKit(BIG), { H, R } = BIG, P = 15;
  const crystal = (x, h, r = 3.2) => Manifold.cylinder(h, r, 0, 4).rotate([0, 0, 45]).translate([x, 0, H]);
  // Head: wide skull, long snout, horns sweeping back, eye dimples, nostrils.
  let head = CrossSection.hull([circle(8.5, 4, 0), circle(5, 18, 0), circle(R, -P, 0)]).extrude(H);
  for (const s of [1, -1]) {
    head = head.add(side([[2, 6], [-8, 13], [-3, 5.5]], s).extrude(H));
    head = head.add(Manifold.cylinder(7, 2.2, 0, 4).translate([-1, s * 4.5, H]));                 // horn crystals
    head = head.subtract(Manifold.cylinder(1.2, 1.8, 1.8, 48).translate([8, s * 4.6, H - 1]));    // eyes
    head = head.subtract(Manifold.cylinder(1.2, 0.8, 0.8, 24).translate([19, s * 2.2, H - 1]));   // nostrils
  }
  head = kit.withSocket(head.add(crystal(-6, 5, 2.6)), -P, 0);
  const pieces = [{ m: head, back: [-P, 0] }];
  const leg = (s) => side([[-5.5, 0], [-9.5, 0], [-12, 15], [-6, 15]], s).add(circle(3.2, -9, s * 15)).extrude(H - 1.5);
  // Wings: thin bat-style wings that sweep back, joined to the body only at their root.
  const wing = (s) => {
    const pts = [[-4, 7], [-4, 16], [2, 30], [-6, 44], [-14, 36], [-20, 40], [-24, 30], [-30, 32], [-30, 22], [-11, 9], [-11, 7]];
    return side(pts, s).extrude(2.4).add(Manifold.cube([7, 4, H]).translate([-11, s > 0 ? 5 : -9, 0]));
  };
  for (let i = 0; i < 9; i++) {
    const extras = [crystal(-P / 2, 6 - Math.abs(i - 2) * 0.4)];
    if (i === 1 || i === 5) extras.push(leg(1), leg(-1));
    if (i === 2) extras.push(wing(1), wing(-1));
    pieces.push(bodyPiece(kit, P, { extras }));
  }
  // Tail with an arrowhead tip.
  const tip = poly([[-30, 0], [-40, 6], [-44, 0], [-40, -6]]).extrude(H - 2);
  pieces.push(bodyPiece(kit, P, { tail: { mid: R - 1, tip: 1.8, len: 32 }, extras: [tip, crystal(-12, 4, 2.4)] }));
  return chain(pieces, 0, 0, 0, wiggle(11, 7));
}

// ---------- 🦊 Flexi Fox: like the popular flexi foxes ----------
function flexiFox() {
  const kit = jointKit(BIG), { H, R } = BIG, P = 15;
  // Head: pointy snout, big ears standing up, eyes and a nose.
  let head = CrossSection.hull([circle(9, 2, 0), circle(2.5, 17, 0), circle(R, -P, 0)]).extrude(H);
  for (const s of [1, -1]) {
    head = head.add(side([[-6, 3], [2, 4], [-6, 13]], s).extrude(H + 5, 0, 0, 0.35)); // ears taper upward
    head = head.subtract(Manifold.cylinder(1.2, 1.6, 1.6, 48).translate([7, s * 4, H - 1]));
  }
  head = head.add(Manifold.sphere(2, 32).translate([17, 0, H - 1]).intersect(Manifold.cube([10, 10, 10]).translate([12, -5, H - 1])));
  head = kit.withSocket(head, -P, 0);
  const pieces = [{ m: head, back: [-P, 0] }];
  const leg = (s) => side([[-5, 0], [-10, 0], [-10, 14], [-5, 14]], s).add(circle(3, -7.5, s * 14.5)).extrude(H - 1.5);
  for (let i = 0; i < 5; i++) {
    const extras = i === 0 || i === 3 ? [leg(1), leg(-1)] : [];
    pieces.push(bodyPiece(kit, P, { extras }));
  }
  // A big bushy tail: three fat pieces, then a pointed tip.
  for (let i = 0; i < 3; i++) pieces.push(bodyPiece(kit, 17, { bulge: 3 + i * 1.2 }));
  pieces.push(bodyPiece(kit, 17, { tail: { mid: 8, tip: 1.5, len: 26 } }));
  return chain(pieces, 0, 0, 0, wiggle(10, 6));
}

// ---------- 🐙 Mini Octopus: like the famous cute mini octopus ----------
// A round head with 8 bendy tentacles, each made of 4 jointed pieces.
function miniOctopus() {
  const kit = jointKit(SMALL), { H, R } = SMALL;
  const HEAD = 15, TAB = HEAD + 3.5; // head radius, and where the tentacle sockets sit
  // Dome head on a flat base, with tabs around it holding the sockets.
  let head = lathe([[0, 0], [HEAD, 0], [HEAD, 3], [HEAD - 2, 9], [HEAD - 6, 15], [0, 18]]);
  for (let k = 0; k < 8; k++) head = head.add(Manifold.hull([
    Manifold.cylinder(H, R, R, Q).translate([TAB, 0, 0]), Manifold.cylinder(H, R, R, Q).translate([HEAD - 6, 0, 0]),
  ]).rotate([0, 0, k * 45 + 22.5]));
  for (let k = 0; k < 8; k++) head = kit.withSocket(head, TAB * Math.cos(((k * 45 + 22.5) * Math.PI) / 180), TAB * Math.sin(((k * 45 + 22.5) * Math.PI) / 180), k * 45 + 22.5 + 180);
  for (const s of [1, -1]) head = head.subtract(Manifold.sphere(1.8, 32).translate([5, s * 4.5, 15.5]));
  const parts = [head];
  for (let k = 0; k < 8; k++) {
    const deg = k * 45 + 22.5, a = (deg * Math.PI) / 180;
    const pieces = [bodyPiece(kit, 11), bodyPiece(kit, 10), bodyPiece(kit, 10), bodyPiece(kit, 10, { tail: { mid: R - 1, tip: 1.2, len: 16 } })];
    // The tentacle's first pin sits in the socket, pointing back toward the head.
    parts.push(...chain(pieces, TAB * Math.cos(a), TAB * Math.sin(a), deg + 180, [4, 5, 6]));
  }
  return parts;
}

// ---------- 🪐 Spin Rings: nested rings that spin around each other ----------
// Each ring has a pointed ridge that sits in a V-groove in the next ring out, printed together.
function spinRings() {
  const H = 8;                       // ring height
  const RIDGE = 1.5;                 // how far each ridge pokes out (45° sides, no supports)
  const CLEAR = 0.5;                 // gap between rings
  const FOOT = 0.4;                  // tiny bevel at the bottom so first layers don't fuse
  const HOLE = 6;                    // finger hole radius in the middle
  const SEAMS = [12.5, 19, 25.5];    // where one ring meets the next
  const OUTER = 31.5;                // outside radius (63 mm across)

  // The shape of a seam, bottom to top: straight, ridge out to the middle, straight.
  const seam = (r, foot) => [
    [r - foot, 0], [r, foot], [r, H / 2 - RIDGE], [r + RIDGE, H / 2], [r, H / 2 + RIDGE], [r, H],
  ];
  const rings = [];
  const edges = [HOLE, ...SEAMS, OUTER];
  for (let i = 0; i < edges.length - 1; i++) {
    const inner = i === 0 ? [[HOLE, 0], [HOLE, H]] : seam(edges[i] + CLEAR, 0);
    const outer = i === edges.length - 2 ? [[OUTER, H], [OUTER, 0]] : seam(edges[i + 1], FOOT).reverse();
    rings.push(lathe([...inner, ...outer]));
  }
  // Grip notches around the outside ring.
  let outerRing = rings.pop();
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * 360;
    outerRing = outerRing.subtract(
      Manifold.cylinder(H + 2, 1.4, 1.4, 32).translate([OUTER + 0.6, 0, -1]).rotate([0, 0, a]));
  }
  rings.push(outerRing);
  return rings;
}

// ---------- 🌪️ Spinning Top: printed upside down (handle on the bed, point up) ----------
function spinningTop() {
  const STEM_R = 4, STEM_H = 11;   // the handle you twist
  const RIM_R = 22, RIM_H = 5;     // the heavy rim that keeps it spinning
  const TIP_H = 13;                // how tall the cone to the point is
  const flare = RIM_R - STEM_R;    // 45° flare from the handle to the rim (no supports)
  const top = lathe([
    [0, 0], [STEM_R - 0.6, 0], [STEM_R, 0.6], [STEM_R, STEM_H],
    [RIM_R, STEM_H + flare], [RIM_R, STEM_H + flare + RIM_H],
    [1.2, STEM_H + flare + RIM_H + TIP_H], [0, STEM_H + flare + RIM_H + TIP_H + 0.4],
  ]);
  // Grip ridges on the handle.
  let m = top;
  for (let k = 0; k < 8; k++) {
    m = m.subtract(Manifold.cylinder(STEM_H - 2, 0.7, 0.7, 24)
      .translate([STEM_R + 0.25, 0, 1]).rotate([0, 0, k * 45]));
  }
  return [m];
}

// ---------- 🧊 Brain Cube: 7 pieces that fit together into one 3×3×3 cube ----------
// The classic 7-piece cube puzzle (invented in 1933 and free for anyone). Every piece
// is printed lying on a flat side with no supports.
const CUBE_PIECES = {
  V: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
  L: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 1, 0]],
  T: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [1, 1, 0]],
  Z: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [2, 1, 0]],
  A: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [1, 1, 1]],
  B: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [0, 1, 1]], // A's mirror twin
  P: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]],
};
function brainCube() {
  const S = 15, FIT = 0.15; // block size, and how much each outside face is shaved so pieces slide together
  const has = (cells, x, y, z) => cells.some((c) => c[0] === x && c[1] === y && c[2] === z);
  const parts = [];
  for (const cells of Object.values(CUBE_PIECES)) {
    const blocks = cells.map(([x, y, z]) => {
      const lo = [x, y, z].map((v, k) => {
        const n = [x, y, z]; n[k] -= 1;
        return v * S + (has(cells, ...n) ? 0 : FIT);
      });
      const hi = [x, y, z].map((v, k) => {
        const n = [x, y, z]; n[k] += 1;
        return (v + 1) * S - (has(cells, ...n) ? 0 : FIT);
      });
      return Manifold.cube([hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]).translate(lo);
    });
    let m = Manifold.union(blocks);
    const b = m.boundingBox(); // lay them out 4 across, 2 rows
    m = m.translate([(parts.length % 4) * 52 - b.min[0], Math.floor(parts.length / 4) * 40 - b.min[1], -b.min[2]]);
    parts.push(m);
  }
  return parts;
}

// Prove the 7 pieces really make a 3×3×3 cube (so nobody gets an impossible puzzle).
function cubeIsSolvable() {
  const rots = [];
  const rotX = ([x, y, z]) => [x, -z, y];
  const rotY = ([x, y, z]) => [z, y, -x];
  const rotZ = ([x, y, z]) => [-y, x, z];
  const key = (cells) => cells.map((c) => c.join()).sort().join(";");
  const norm = (cells) => {
    const m = [0, 1, 2].map((k) => Math.min(...cells.map((c) => c[k])));
    return cells.map((c) => c.map((v, k) => v - m[k]));
  };
  const orientations = (cells) => {
    const seen = new Map();
    let a = cells;
    for (let i = 0; i < 4; i++, a = a.map(rotX)) {
      let b = a;
      for (let j = 0; j < 4; j++, b = b.map(rotY)) {
        let c = b;
        for (let k = 0; k < 4; k++, c = c.map(rotZ)) { const n = norm(c); seen.set(key(n), n); }
      }
    }
    return [...seen.values()];
  };
  const placements = Object.values(CUBE_PIECES).map((cells) => {
    const out = [];
    for (const o of orientations(cells))
      for (let dx = 0; dx < 3; dx++) for (let dy = 0; dy < 3; dy++) for (let dz = 0; dz < 3; dz++) {
        const pos = o.map(([x, y, z]) => [x + dx, y + dy, z + dz]);
        if (pos.every((p) => p.every((v) => v < 3))) out.push(pos.reduce((m, [x, y, z]) => m | (1 << (x + 3 * y + 9 * z)), 0));
      }
    return out;
  });
  const solve = (i, used) => i === placements.length ||
    placements[i].some((m) => !(m & used) && solve(i + 1, used | m));
  return solve(0, 0);
}

// ---------- ⚙️ Gears (used by the Gear Bearing) ----------
// A real involute gear outline (the curve real machines use), `n` teeth, tooth size `m` (module).
// `add` = how far teeth poke out past the pitch circle, `ded` = how deep the gaps go.
function gearShape(n, m, { add = m, ded = 1.25 * m } = {}) {
  const PA = (20 * Math.PI) / 180; // pressure angle
  const r = (m * n) / 2, rb = r * Math.cos(PA), ra = r + add, rf = r - ded;
  const inv = (a) => Math.tan(a) - a;
  const flank = (rho) => Math.max(0.01, Math.PI / (2 * n) + inv(PA) - inv(Math.acos(Math.min(1, rb / Math.max(rho, rb)))));
  const radii = [];
  if (rf < rb) radii.push(rf);
  const r0 = Math.max(rb, rf);
  for (let k = 0; k <= 5; k++) radii.push(r0 + ((ra - r0) * k) / 5);
  const pts = [];
  const at = (rho, a) => pts.push([rho * Math.cos(a), rho * Math.sin(a)]);
  for (let t = 0; t < n; t++) {
    const c = (2 * Math.PI * t) / n;
    for (const rho of radii) at(rho, c - flank(rho));
    for (const rho of [...radii].reverse()) at(rho, c + flank(rho));
    const a0 = c + flank(radii[0]), a1 = c + (2 * Math.PI) / n - flank(radii[0]);
    for (let k = 1; k < 4; k++) at(rf, a0 + ((a1 - a0) * k) / 4);
  }
  return poly(pts);
}

// A herringbone (V-shaped) gear: the top half twists back the other way, so meshed gears
// can't slide apart up or down. That's what holds a print-in-place gear bearing together.
function herringbone(shape, H, twistDeg) {
  const lower = Manifold.extrude(shape, H / 2, 8, twistDeg);
  return Manifold.union([lower, lower.mirror([0, 0, 1]).translate([0, 0, H])]);
}

// ---------- ⚙️ Gear Bearing: a working planetary gearbox that prints already put together ----------
// A sun gear in the middle, 5 planet gears, and a ring gear around them, all herringbone.
// Turn the middle and every gear turns. It comes off the plate already working.
function gearBearing() {
  const M = 1.6;                    // tooth size (module)
  const SUN = 12, PLANET = 8;       // teeth (ring = sun + 2 × planet)
  const RING = SUN + 2 * PLANET;
  const COUNT = 5;                  // planets; (SUN + RING) must divide evenly by COUNT
  const H = 14;                     // height
  const HELIX = 30;                 // tooth slant, degrees
  const CLEAR = 0.25;               // shaved off every tooth face (0.5 mm between gears)
  const WALL = 4.5;                 // ring wall outside the teeth
  if ((SUN + RING) % COUNT) throw new Error("Gear Bearing: planets can't be spaced evenly");

  const twist = (teeth) => ((H / 2) * Math.tan((HELIX * Math.PI) / 180) / ((M * teeth) / 2)) * (180 / Math.PI);
  // Meshed outside gears twist opposite ways; the ring twists the same way as the planets.
  let sun = herringbone(gearShape(SUN, M).offset(-CLEAR, "Round"), H, twist(SUN));
  const hexKey = CrossSection.circle(3.2, 6); // hex hole for a finger, pencil or hex key
  sun = sun.subtract(Manifold.extrude(hexKey, H + 2).translate([0, 0, -1]));

  const outerR = (M * RING) / 2 + 1.25 * M + WALL;
  const ringHole = herringbone(gearShape(RING, M, { add: 1.25 * M, ded: 0.8 * M }).offset(CLEAR, "Round"), H, -twist(RING))
    .rotate([0, 0, 180 / RING]); // half a tooth, so a ring gap faces each planet tooth
  let ring = Manifold.cylinder(H, outerR, outerR, Q * 2).subtract(ringHole);
  for (let k = 0; k < 30; k++) { // grip bumps around the outside
    ring = ring.subtract(Manifold.cylinder(H + 2, 1.1, 1.1, 24).translate([outerR + 0.5, 0, -1]).rotate([0, 0, (k * 360) / 30]));
  }

  // Each planet has to be turned just right to mesh with the sun and the ring: try angles, keep the best.
  const planetGear = herringbone(gearShape(PLANET, M).offset(-CLEAR, "Round"), H, -twist(PLANET));
  const dist = (M * (SUN + PLANET)) / 2;
  const planets = [];
  for (let i = 0; i < COUNT; i++) {
    const a = (360 * i) / COUNT, ar = (a * Math.PI) / 180;
    const steps = 60, pitch = 360 / PLANET;
    const fits = [];
    for (let s = 0; s < steps; s++) {
      const p = planetGear.rotate([0, 0, (pitch * s) / steps]).translate([dist * Math.cos(ar), dist * Math.sin(ar), 0]);
      const vs = p.intersect(sun).volume(), vr = p.intersect(ring).volume();
      fits.push(vs + vr < 1e-6);
    }
    // the middle of the longest run of good angles = the most room on both sides
    let best = -1, bestLen = 0;
    for (let s = 0; s < steps; s++) {
      if (!fits[s] || fits[(s + steps - 1) % steps]) continue;
      let len = 0;
      while (len < steps && fits[(s + len) % steps]) len++;
      if (len > bestLen) { bestLen = len; best = s; }
    }
    if (process.env.DEBUG) console.log(i, fits.map((f) => (f ? "o" : ".")).join(""));
    if (fits.every(Boolean)) { best = 0; bestLen = steps; }
    if (best < 0) throw new Error(`Gear Bearing: planet ${i} doesn't fit`);
    const spin = (pitch * (best + (bestLen - 1) / 2)) / steps;
    planets.push(planetGear.rotate([0, 0, spin]).translate([dist * Math.cos(ar), dist * Math.sin(ar), 0]));
  }
  return [ring, sun, ...planets];
}

// ---------- 🌐 Gyro Sphere: 5 spinning shells around a ball, like a ship's gyroscope ----------
// Every shell is a slice of a sphere, so it can flip all the way over without hitting its
// neighbors. Each one swings on two cone pins, and the pins switch direction every shell.
function gyroSphere() {
  const H = 12;                 // height of the whole thing (it lies flat on the bed)
  const CORE = 10;              // radius of the ball in the middle
  const SHELL = 3, GAP = 0.5;   // shell thickness, and the gap between shells
  const SHELLS = 5;
  const PIN_IN = 1.6;           // how deep a pin pokes into the next shell in
  const PIN_CLEAR = 0.4;        // room around each pin
  const c = H / 2;              // sphere center height

  // A slice of a sphere between radius a and b, cut flat at the bed and at the top.
  const band = (a, b) => {
    const arc = (r) => Array.from({ length: 13 }, (_, k) => {
      const z = (H * k) / 12;
      return [Math.sqrt(r * r - (z - c) ** 2), z];
    });
    return lathe([...(a > 0 ? arc(a) : [[0, 0], [0, H]]), ...arc(b).reverse()]);
  };
  // A cone pointing toward the center along direction `deg`, apex at radius `tip`, 45° sides.
  const cone = (tip, base, deg) => Manifold.cylinder(base - tip, 0, base - tip, 48)
    .rotate([0, 90, 0]).translate([tip, 0, c]).rotate([0, 0, deg]);

  const radii = [[0, CORE]];
  for (let k = 0; k < SHELLS; k++) {
    const a = radii[k][1] + GAP;
    radii.push([a, a + SHELL]);
  }
  const parts = radii.map(([a, b]) => band(a, b));
  for (let k = 1; k < parts.length; k++) {
    const deg = k % 2 ? 0 : 90;            // pins switch direction every shell
    const inner = radii[k - 1][1], here = radii[k][0];
    for (const d of [deg, deg + 180]) {
      parts[k] = parts[k].add(cone(inner - PIN_IN, here + 1, d));
      // the socket is the same cone, pushed PIN_CLEAR away from every face
      parts[k - 1] = parts[k - 1].subtract(cone(inner - PIN_IN - PIN_CLEAR * Math.SQRT2, inner + 2, d));
    }
  }
  // Grip notches around the outside shell, and a dimple to spin the ball with a finger.
  const out = radii[SHELLS][1];
  for (let k = 0; k < 24; k++) {
    parts[SHELLS] = parts[SHELLS].subtract(Manifold.cylinder(H + 2, 0.9, 0.9, 24).translate([out + 0.2, 0, -1]).rotate([0, 0, k * 15]));
  }
  parts[0] = parts[0].subtract(Manifold.sphere(5, 48).translate([0, 0, H + 2.5]));
  return parts;
}

// The same Gyro Sphere with its shells flipped open, only for the shop's picture (not for printing).
function gyroSphereOpen() {
  const parts = gyroSphere();
  const c = 6, n = parts.length - 1;
  const swing = [0, 55, -60, 65, -55, 40];  // how far each shell is turned on its pins
  return parts.map((p, j) => {
    let m = p.translate([0, 0, -c]);
    for (let k = j + 1; k <= n; k++) m = m.rotate(k % 2 ? [swing[k], 0, 0] : [0, swing[k], 0]);
    return m.translate([0, 0, c]);
  });
}

// ---------- saving as .3mf ----------

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function zip(files) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, text] of files) {
    const data = Buffer.from(text);
    const packed = deflateRawSync(data);
    const nameBuf = Buffer.from(name);
    const crc = crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(8, 8);
    head.writeUInt32LE(crc, 14); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10); central.writeUInt32LE(crc, 16); central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24); central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(head, nameBuf, packed);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + packed.length;
  }
  const size = centrals.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(size, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

const xmlText = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

function save3mf(id, meta, parts) {
  // Center everything on the X2D's 256 × 256 mm plate.
  const all = Manifold.union(parts);
  const b = all.boundingBox();
  const shift = [128 - (b.min[0] + b.max[0]) / 2, 128 - (b.min[1] + b.max[1]) / 2, -b.min[2]];
  const objects = parts.map((part, i) => {
    const mesh = part.getMesh();
    const v = mesh.vertProperties, np = mesh.numProp, t = mesh.triVerts;
    const verts = [], tris = [];
    for (let k = 0; k < v.length; k += np) verts.push(`<vertex x="${v[k].toFixed(4)}" y="${v[k + 1].toFixed(4)}" z="${v[k + 2].toFixed(4)}"/>`);
    for (let k = 0; k < t.length; k += 3) tris.push(`<triangle v1="${t[k]}" v2="${t[k + 1]}" v3="${t[k + 2]}"/>`);
    return `<object id="${i + 1}" name="${xmlText(meta.Title)}${parts.length > 1 && meta.split ? ` ${i + 1}` : ""}" type="model"><mesh><vertices>${verts.join("")}</vertices><triangles>${tris.join("")}</triangles></mesh></object>`;
  });
  // Print-in-place toys stay one object; puzzles get one object per piece.
  const items = meta.split
    ? parts.map((_, i) => `<item objectid="${i + 1}" transform="1 0 0 0 1 0 0 0 1 ${shift.join(" ")}"/>`)
    : [`<item objectid="${parts.length + 1}" transform="1 0 0 0 1 0 0 0 1 ${shift.join(" ")}"/>`];
  if (!meta.split) {
    objects.push(`<object id="${parts.length + 1}" name="${xmlText(meta.Title)}" type="model"><components>${parts.map((_, i) => `<component objectid="${i + 1}"/>`).join("")}</components></object>`);
  }
  const metaXml = ["Title", "Designer", "License", "Description", "CreationDate", "Application"]
    .filter((k) => meta[k]).map((k) => `<metadata name="${k}">${xmlText(meta[k])}</metadata>`).join("");
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">${metaXml}<resources>${objects.join("")}</resources><build>${items.join("")}</build></model>`;
  const file = zip([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`],
    ["3D/3dmodel.model", model],
  ]);
  writeFileSync(new URL(`${id}.3mf`, OUT), file);

  // Rough print estimate for the X2D (Bambu Studio gives the exact one after slicing):
  // 2 walls + top/bottom shell (~0.85 mm) are solid, the inside is 15% infill.
  const vol = all.volume(), area = all.surfaceArea();
  const shell = Math.min(vol, area * 0.85);
  const plastic = shell + (vol - shell) * 0.15; // mm³
  const grams = Math.max(1, Math.round((plastic / 1000) * 1.24));
  const minutes = Math.round(8 + plastic / 7 / 60 + parts.length * 1.5);
  const size = [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]].map((n) => n.toFixed(0)).join(" × ");
  // Each part must be one solid piece, and no two parts may touch (or they'd print stuck together).
  let ok = parts.every((p) => p.status() === "NoError" && p.decompose().length === 1);
  for (let i = 0; i < parts.length; i++)
    for (let j = i + 1; j < parts.length; j++)
      if (parts[i].intersect(parts[j]).volume() > 1e-6) ok = false;
  // ...and at least 0.3 mm apart: slide each neighbor 0.3 mm in 8 directions and check again.
  let tight = 0;
  for (let i = 0; i < parts.length; i++) {
    const bi = parts[i].boundingBox();
    for (let j = i + 1; j < parts.length; j++) {
      const bj = parts[j].boundingBox();
      if (bi.min[0] > bj.max[0] + 1 || bj.min[0] > bi.max[0] + 1 || bi.min[1] > bj.max[1] + 1 || bj.min[1] > bi.max[1] + 1) continue;
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        if (parts[i].intersect(parts[j].translate([0.3 * Math.cos(a), 0.3 * Math.sin(a), 0])).volume() > 1e-6) { tight++; if (process.env.DEBUG) { const x = parts[i].intersect(parts[j].translate([0.3 * Math.cos(a), 0.3 * Math.sin(a), 0])).boundingBox(); console.log(`  too close: part ${i} and part ${j} near`, x.min.map((v) => v.toFixed(1)).join(','), 'to', x.max.map((v) => v.toFixed(1)).join(',')); } break; }
      }
    }
  }
  if (tight) ok = false;
  console.log(`${id}.3mf  ${parts.length} part(s)  ${size} mm  ~${grams} g  ~${minutes} min  ${ok ? "solid, parts ≥0.3 mm apart ✓" : `⚠️ PARTS TOUCH, TOO CLOSE (${tight} pairs) OR BROKEN`}`);
}

const today = new Date().toISOString().slice(0, 10);
const base = { Designer: "Han", License: "Han's own design", CreationDate: today, Application: "han-site design-toys.mjs" };

if (!cubeIsSolvable()) throw new Error("Brain Cube pieces don't make a cube!");
console.log("Brain Cube: solvable ✓");

if (!process.env.ONLY || process.env.ONLY === "snake") save3mf("snake", { ...base, Title: "Flexi Snake", Description: "Print-in-place articulated snake. 11 pieces joined by captive pins." }, flexiSnake());
if (!process.env.ONLY || process.env.ONLY === "dragon") save3mf("dragon", { ...base, Title: "Crystal Dragon", Description: "Print-in-place articulated dragon with crystal spikes, horns, legs and wings." }, crystalDragon());
if (!process.env.ONLY || process.env.ONLY === "fox") save3mf("fox", { ...base, Title: "Flexi Fox", Description: "Print-in-place articulated fox with a big bushy tail." }, flexiFox());
if (!process.env.ONLY || process.env.ONLY === "octopus") save3mf("octopus", { ...base, Title: "Mini Octopus", Description: "Print-in-place octopus: a dome head with 8 bendy tentacles." }, miniOctopus());
if (!process.env.ONLY || process.env.ONLY === "rings") save3mf("rings", { ...base, Title: "Spin Rings", Description: "Print-in-place fidget: four nested rings that spin around each other." }, spinRings());
if (!process.env.ONLY || process.env.ONLY === "top") save3mf("top", { ...base, Title: "Spinning Top", Description: "Printed upside down: handle on the bed, point up. No supports." }, spinningTop());
if (!process.env.ONLY || process.env.ONLY === "gears") save3mf("gears", { ...base, Title: "Gear Bearing", Description: "Print-in-place planetary gear bearing: a sun gear, 5 planets and a ring, all herringbone. Turn the middle and every gear turns." }, gearBearing());
if (!process.env.ONLY || process.env.ONLY === "gyro") save3mf("gyro", { ...base, Title: "Gyro Sphere", Description: "Print-in-place gyroscope: 5 sphere shells around a ball, each swinging on cone pins." }, gyroSphere());
if (!process.env.ONLY || process.env.ONLY === "gyro") save3mf("gyro-open", { ...base, Title: "Gyro Sphere (opened, for pictures)", Description: "Display pose for the shop picture. Print gyro.3mf, not this." }, gyroSphereOpen());
if (!process.env.ONLY || process.env.ONLY === "cube") save3mf("cube", { ...base, Title: "Brain Cube", Description: "7 pieces that fit together into a 45 mm cube.", split: true }, brainCube());
