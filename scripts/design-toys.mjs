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

// ---------- 🌹 Rose Dragon: a sculpted, articulated dragon with a rose blooming on its tail ----------
// Unlike the other toys, every piece here is *sculpted*: its top is a smooth surface ("height map")
// with overlapping scales, a sharp ridge of back spikes, slit-pupil eyes, swept horns, bony wings
// and a spiral rose. A height map can't have overhangs, so it prints with no supports.

const smax = (a, b, k = 1) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };
const clamp01 = (v) => Math.max(0, Math.min(1, v));
// Distance from (x, y) to the segment a→b, and how far along it (0..1) the closest point is.
function seg(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = clamp01(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
  return [Math.hypot(x - ax - t * dx, y - ay - t * dy), t];
}
// A rounded ridge along a bent line of points: [x, y, half-width, height] at each point.
function limb(pts) {
  return (x, y) => {
    let best = -1;
    for (let i = 0; i < pts.length - 1; i++) {
      const [d, t] = seg(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      const w = pts[i][2] + (pts[i + 1][2] - pts[i][2]) * t, top = pts[i][3] + (pts[i + 1][3] - pts[i][3]) * t;
      if (d < w) best = Math.max(best, top * Math.sqrt(1 - (d / w) ** 2));
    }
    return best;
  };
}
// The flat outline under a limb (for cutting the piece's shape).
const limbOutline = (pts) => CrossSection.union(pts.slice(1).map((p, i) =>
  CrossSection.hull([circle(Math.max(pts[i][2], 0.3), pts[i][0], pts[i][1]), circle(Math.max(p[2], 0.3), p[0], p[1])])));
const ellipse = (rx, ry, x, y) => CrossSection.circle(1, Q).scale([rx, ry]).translate([x, y]);

// Overlapping scales, like shingles: the front-most scale covering a point is the one you see,
// and each scale rises toward its back edge.
function scales(x, y, px = 3.4, py = 3.1) {
  const row0 = Math.floor(x / px) + 1;
  for (let r = row0; r >= row0 - 2; r--) {
    const cx = r * px, off = r % 2 ? py / 2 : 0;
    const cy = Math.round((y - off) / py) * py + off;
    for (const yy of [cy, cy - py, cy + py]) {
      const u = (x - cx) / (px * 0.8), v = (y - yy) / (py * 0.62);
      if (u * u + v * v < 1) return 0.25 + 0.6 * clamp01((1 - u) / 2) * Math.sqrt(1 - v * v);
    }
  }
  return 0;
}

// A spiral rose seen from above, `r0` across its outer petals.
function rose(x, y, cx, cy, r0, top) {
  const dx = x - cx, dy = y - cy, rho = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
  const edge = r0 * (1 + 0.07 * Math.cos(5 * th));
  if (rho > edge) return -1;
  const t = rho / edge;
  let h = top * (0.08 + 0.92 * Math.pow(1 - t * t, 0.7));
  const L = 3.4 * (1 - t) * (1 + 0.06 * Math.cos(5 * th + 4 * t)) + th / (2 * Math.PI); // wavy spiral petal edges
  const f = L - Math.floor(L);
  h += 2.6 * f * f * (0.35 + 0.65 * t);
  if (t > 0.7) { const c = (t - 0.7) / 0.3; h += 2.4 * 4 * c * (1 - c); } // outer petals curl up near the rim
  h *= 0.2 + 0.8 * clamp01((1 - t) / 0.25);            // ...and thin down to a soft edge
  if (t > 0.55) h -= 1.4 * Math.max(0, -Math.cos(5 * th) - 0.75) * 4 * (t - 0.55); // gaps between outer petals
  if (t < 0.12) h += 1.2 * (1 - t / 0.12);         // the tight bud in the middle
  return h;
}
// A leaf from a to b: pointed at both ends, with a raised middle vein.
function leaf(x, y, ax, ay, bx, by, w, top) {
  const [d, t] = seg(x, y, ax, ay, bx, by);
  const hw = w * Math.pow(Math.sin(Math.PI * t), 0.7) + 0.01;
  if (d > hw) return -1;
  return top * Math.sqrt(1 - (d / hw) ** 2) * 0.8 + (d < 0.45 ? 0.6 : 0) + 0.3 * Math.max(0, Math.cos(((x + y) * Math.PI) / 1.6)) * (d / hw);
}
const leafOutline = (ax, ay, bx, by, w) => {
  const pts = [];
  for (let k = 0; k <= 16; k++) {
    const t = k / 16, hw = w * Math.pow(Math.sin(Math.PI * t), 0.7);
    const len = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / len, ny = (bx - ax) / len;
    pts.push([ax + (bx - ax) * t + nx * hw, ay + (by - ay) * t + ny * hw]);
  }
  for (let k = 15; k >= 1; k--) {
    const t = k / 16, hw = w * Math.pow(Math.sin(Math.PI * t), 0.7);
    const len = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / len, ny = (bx - ax) / len;
    pts.push([ax + (bx - ax) * t - nx * hw, ay + (by - ay) * t - ny * hw]);
  }
  return poly(pts);
};

// Turn a flat outline + a height map into a solid piece (flat bottom, sculpted top).
function sculpt(outline, height, zmax, edge = 0.3) {
  const b = outline.bounds();
  const box = { min: [b.min[0] - 1, b.min[1] - 1, -1], max: [b.max[0] + 1, b.max[1] + 1, zmax + 1] };
  const m = Manifold.levelSet(([x, y, z]) => Math.min(height(x, y) - z, z + 0.5), box, edge);
  // Keep only the main solid (drops crumbs smaller than a grain of sand from sharp tips).
  return biggest(m.intersect(outline.extrude(zmax + 2)).simplify(0.02));
}
const biggest = (m) => m.decompose().reduce((a, b) => (b.volume() > a.volume() ? b : a));

function roseDragon() {
  const kit = jointKit(BIG), { H, R } = BIG, P = 16;
  const COVER = (x, y, sx, sy) => { // keep a thick roof over every socket
    const d = Math.hypot(x - sx, y - sy);
    return d < 5.5 ? (H + 2.8) * Math.sqrt(1 - (d / 5.5) ** 2) + 1.5 : -1;
  };

  // ----- Head (faces +x; its socket for the neck is 14 mm behind) -----
  const HB = 14;
  const horn = (s) => [[-3, s * 6, 3.0, 12.5], [-10, s * 10.5, 2.4, 10.5], [-17, s * 13.5, 1.6, 8], [-24, s * 14.5, 0.7, 5]];
  const frill = (s) => [[[-3, s * 8, 2.2, 7], [-6, s * 15.5, 0.4, 4]], [[-9, s * 8, 2.2, 7], [-13.5, s * 15.5, 0.4, 4]]];
  let headOutline = CrossSection.hull([circle(R, -HB, 0), ellipse(12, 9.5, -3, 0), circle(6.5, 10, 0), circle(4.3, 22, 0)]);
  for (const s of [1, -1]) {
    headOutline = headOutline.add(limbOutline(horn(s)));
    for (const f of frill(s)) headOutline = headOutline.add(limbOutline(f));
  }
  const horns = [1, -1].map((s) => limb(horn(s)));
  const frills = [1, -1].flatMap((s) => frill(s).map(limb));
  const headH = (x, y) => {
    const ay = Math.abs(y);
    let h = -1;
    const sk = ((x + 3) / 12) ** 2 + (y / 9.5) ** 2;                         // skull
    if (sk < 1) h = 13.5 * Math.sqrt(1 - sk);
    const [dn, tn] = seg(x, y, -1, 0, 23, 0);                                 // snout
    const wn = 8 - 3.7 * tn, topn = 11.5 - 3.2 * tn;
    if (dn < wn) h = smax(h, topn * Math.sqrt(1 - (dn / wn) ** 2), 2);
    const [dk] = seg(x, y, -HB, 0, -3, 0);                                    // back of the head
    if (dk < 7) h = smax(h, 11 * Math.sqrt(1 - (dk / 7) ** 2), 2);
    const br = ((x - 4) / 3.6) ** 2 + ((ay - 4.8) / 2.6) ** 2;               // brow ridges
    if (br < 1) h = smax(h, 15 * Math.sqrt(1 - br), 1.2);
    for (const f of [...horns, ...frills]) {                                  // horns and cheek spikes
      const v = f(x, y);
      if (v > 0) h = smax(h, v + (f === horns[0] || f === horns[1] ? 0.35 * Math.cos(x * 1.9) : 0), 1.2);
    }
    const de = Math.hypot(x - 7.5, ay - 6.3);                                 // eyes with slit pupils
    if (de < 3.3) {
      h = Math.min(h, 8.6 + 1.6 * (de / 3.3) ** 2);
      if (de < 2.3) h = Math.max(h, 8.4 + 3 * Math.sqrt(1 - (de / 2.3) ** 2) - (Math.abs(x - 7.5) < 0.38 ? 0.7 : 0));
    }
    const dno = Math.hypot(x - 20.3, ay - 2.3);                               // nostrils
    if (dno < 1.05) h -= 1.6 * Math.sqrt(1 - (dno / 1.05) ** 2);
    const [dm] = seg(x, ay, 25, 3.2, 6, 8);                                   // mouth line
    if (dm < 0.5 && h > 2) h -= 1.4 * (1 - dm / 0.5);
    if (x > 2 && x < 21 && ay < 4.5 && sk >= 1) h += 0.35 * Math.cos(x * 2.2) * (1 - ay / 4.5); // snout ridges
    return smax(h, COVER(x, y, -HB, 0), 1);
  };
  const head = biggest(kit.withSocket(sculpt(headOutline, headH, 18, 0.25), -HB, 0));
  const pieces = [{ m: head, back: [-HB, 0] }];

  // ----- Body pieces: pin in front, socket 16 mm behind -----
  const widthAt = (x, W) => R + (W - R) * Math.sin(Math.PI * clamp01(-x / P));
  const bodyH = (W, top, spike) => (x, y) => {
    const w = widthAt(x, W) + 0.3;
    if (Math.abs(y) >= w) return -1;
    let h = 0.9 + (top - 0.9) * Math.pow(1 - (y / w) ** 2, 0.6);
    if (h > 4) h += scales(x, y) * clamp01((h - 4) / 2);
    const xs = -P / 2 - 1;                                                     // back spike, leaning back
    const sp = spike * (1 - Math.abs(y) / 1.7 - Math.max(0, x - xs) / 3.2 - Math.max(0, xs - x) / 7);
    return smax(smax(h, sp, 1.2), COVER(x, y, -P, 0), 1);
  };
  const bodyOutline = (W) => {
    const o = CrossSection.hull([circle(R, 0, 0), ellipse(P / 2, W, -P / 2, 0), circle(R, -P, 0)]);
    const fan = poly([[-P, 0], [-P + 30, 52], [-P + 60, 0], [-P + 30, -52]]);
    return o.intersect(fan.add(circle(R, -P, 0)));
  };
  // Legs: [x, y, half-width, height] along each bone, then toes.
  const frontLeg = (s) => [[[-9, s * 7, 3.8, 9], [-3, s * 15, 3, 7.5], [3, s * 18.5, 2.6, 6]],
    ...[[7.5, 21.5], [8.6, 18.3], [6.6, 15.2]].map(([tx, ty]) => [[3, s * 18.5, 1.3, 4.5], [tx, s * ty, 0.35, 2.6]])];
  const backLeg = (s) => [[[-10, s * 7, 4.5, 10], [-3, s * 15, 3.5, 8.5], [-9, s * 19.5, 2.4, 6.5], [-3, s * 23, 2.2, 5.5]],
    ...[[2, s > 0 ? 26.5 : 26.5], [2.8, 23], [1, 19.8]].map(([tx, ty]) => [[-3, s * 23, 1.2, 4.2], [tx, s * ty, 0.35, 2.4]])];
  // Wings: bones (arm + 4 fingers) over a thin membrane with scalloped edges.
  const wingBones = (s) => [
    [[-7, s * 9, 3, 6], [-2, s * 24, 2.2, 5], [-11, s * 38, 1.9, 4.6]],
    [[-11, s * 38, 1.5, 4.2], [-4, s * 56, 0.8, 3]],
    [[-11, s * 38, 1.4, 4], [-22, s * 58, 0.7, 2.8]],
    [[-11, s * 38, 1.3, 3.8], [-36, s * 49, 0.7, 2.6]],
    [[-11, s * 38, 1.2, 3.6], [-45, s * 31, 0.6, 2.4]],
    [[-10, s * 40, 1.0, 3.8], [-5, s * 43.5, 0.3, 2.5]], // thumb claw
  ];
  const membrane = (s) => {
    const pts = [[-3, 9], [1, 24], [-9, 40], [-4, 56]];
    const scallop = (a, b, c) => { for (let k = 1; k <= 6; k++) { const t = k / 7, u = 1 - t; pts.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]); } pts.push(b); };
    scallop([-4, 56], [-22, 58], [-15, 48]);
    scallop([-22, 58], [-36, 49], [-30, 45]);
    scallop([-36, 49], [-45, 31], [-35, 37]);
    scallop([-45, 31], [-17, 14], [-26, 26]);
    pts.push([-13, 11.6], [-12, 9]);
    return side(pts, s);
  };
  const membraneH = 1.6;

  const specs = [
    { W: 7.5, top: 11, spike: 15 },
    { W: 8, top: 11.5, spike: 16 },
    { W: 10, top: 12.5, spike: 17, legs: frontLeg },
    { W: 10.5, top: 13, spike: 18, wings: true },
    { W: 10.5, top: 13, spike: 18 },
    { W: 10, top: 12.5, spike: 17 },
    { W: 10, top: 12.5, spike: 16, legs: backLeg },
    { W: 8.5, top: 11, spike: 14 },
    { W: 7.5, top: 10.5, spike: 12 },
    { W: 6.8, top: 10, spike: 10 },
    { W: 6.3, top: 9.5, spike: 9 },
  ];
  for (const sp of specs) {
    let outline = bodyOutline(sp.W);
    const extra = [];
    if (sp.legs) for (const s of [1, -1]) for (const bone of sp.legs(s)) { outline = outline.add(limbOutline(bone)); extra.push(limb(bone)); }
    let wingFns = [];
    if (sp.wings) for (const s of [1, -1]) {
      outline = outline.add(membrane(s));
      wingFns.push(...wingBones(s).map(limb));
    }
    const base = bodyH(sp.W, sp.top, sp.spike);
    const inWing = sp.wings ? [membrane(1), membrane(-1)] : [];
    const h = (x, y) => {
      let v = base(x, y);
      if (sp.wings && Math.abs(y) > 7) {
        v = Math.max(v, membraneH);
        for (const f of wingFns) { const b = f(x, y); if (b > 0) v = smax(v, b + 0.6, 0.8); }
        v = smax(v, rose(x, Math.abs(y), -8, 10.5, 5.2, 11), 0.8);          // a rose on each shoulder
      }
      for (const f of extra) { const b = f(x, y); if (b > 0) v = smax(v, b + Math.max(0, 0.3 * Math.cos(x * 2.4) * Math.cos(y * 2.4)), 1.2); }
      return v;
    };
    if (sp.wings) outline = outline.add(circle(5.6, -8, 10.5)).add(circle(5.6, -8, -10.5));
    let m = sculpt(outline, h, 20, sp.wings ? 0.3 : 0.27);
    m = biggest(kit.withSocket(kit.withPin(m), -P, 0));
    pieces.push({ m, back: [-P, 0] });
    void inWing;
  }

  // ----- Tail tip: a stem with two leaves, ending in a big rose -----
  const RC = -31; // where the rose sits
  const tipOutline = CrossSection.hull([circle(R, 0, 0), circle(3, -20, 0)])
    .add(circle(13.5 * 1.08, RC, 0))
    .add(leafOutline(-8, 2, -12, 16, 3.8)).add(leafOutline(-12, -2, -17, -16, 3.8));
  const tipH = (x, y) => {
    let v = -1;
    const [d, t] = seg(x, y, 0, 0, -20, 0);
    const w = R + 0.6 - (R - 2.4) * t;
    if (d < w) v = 3 + (9 - 2.5 * t - 3) * Math.sqrt(1 - (d / w) ** 2);
    v = smax(v, leaf(x, y, -8, 2, -12, 16, 3.8, 3.4), 0.8);
    v = smax(v, leaf(x, y, -12, -2, -17, -16, 3.8, 3.4), 0.8);
    v = smax(v, rose(x, y, RC, 0, 13.5, 12), 1);
    return v;
  };
  const tip = biggest(kit.withPin(sculpt(tipOutline, tipH, 18, 0.25)));
  pieces.push({ m: tip, back: null });

  const TURNS = (process.env.TURNS || "-8,7,4,0,0,0,-3,9,9,9,9,9").split(",").map(Number);
  return chain(pieces, 0, 0, 0, TURNS);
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
  if (process.env.DEBUG) parts.forEach((p, i) => { const d = p.decompose(); if (d.length !== 1) console.log(`  part ${i}: ${d.length} pieces`, d.map((q) => q.volume().toFixed(2)).join(" ")); });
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
if (!process.env.ONLY || process.env.ONLY === "rose") { const rd = roseDragon(); save3mf("rose-lite", { ...base, Title: "Rose Dragon (lighter model for the shop preview)" }, rd.map((p) => biggest(p.simplify(0.1)))); if (process.env.DEBUG) { save3mf("_rose-front", base, rd.slice(0, 6)); save3mf("_rose-tail", base, rd.slice(9)); } save3mf("rose", { ...base, Title: "Rose Dragon", Description: "Sculpted print-in-place dragon: 13 jointed pieces with scales, back spikes, horns, slit-pupil eyes, bony wings with shoulder roses, and a rose blooming on its tail." }, rd); }
if (!process.env.ONLY || process.env.ONLY === "gears") save3mf("gears", { ...base, Title: "Gear Bearing", Description: "Print-in-place planetary gear bearing: a sun gear, 5 planets and a ring, all herringbone. Turn the middle and every gear turns." }, gearBearing());
if (!process.env.ONLY || process.env.ONLY === "gyro") save3mf("gyro", { ...base, Title: "Gyro Sphere", Description: "Print-in-place gyroscope: 5 sphere shells around a ball, each swinging on cone pins." }, gyroSphere());
if (!process.env.ONLY || process.env.ONLY === "gyro") save3mf("gyro-open", { ...base, Title: "Gyro Sphere (opened, for pictures)", Description: "Display pose for the shop picture. Print gyro.3mf, not this." }, gyroSphereOpen());
if (!process.env.ONLY || process.env.ONLY === "cube") save3mf("cube", { ...base, Title: "Brain Cube", Description: "7 pieces that fit together into a 45 mm cube.", split: true }, brainCube());
