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

// ---------- 🐍 Flexi Snake: print-in-place joints that bend side to side ----------
// Each joint is a "diamond" pin (fat in the middle) inside a matching socket with a gap all
// around, so the pin can't fall out but turns freely. A wedge-shaped slot lets the neck swing.
function flexiSnake() {
  const H = 7;            // how tall the snake is
  const P = 15;           // distance from one joint to the next
  const R = 6;            // half the body width (and the socket's outside radius)
  const GAP = 0.6;        // space between neighbors so they don't stick together
  const CLEAR = 0.45;     // space around the pin inside its socket
  const PIN_END = 1.9, PIN_MID = 2.75; // pin radius at the top/bottom and in the middle
  const NECK = 1.2;       // half the neck's width
  const WEDGE = 40;       // how wide the socket's slot opens (degrees each side)
  const SEGMENTS = 9;     // body pieces between the head and the tail
  const WIGGLE = 9;       // printed in a gentle S-curve (degrees at each joint)

  const pin = lathe([[0, 0], [PIN_END, 0], [PIN_MID, H / 2], [PIN_END, H], [0, H]]);
  const hole = lathe([[0, -1], [PIN_END + CLEAR, -1], [PIN_END + CLEAR, 0],
    [PIN_MID + CLEAR, H / 2], [PIN_END + CLEAR, H], [PIN_END + CLEAR, H + 1], [0, H + 1]]);
  const far = R * 3;
  const w = (WEDGE * Math.PI) / 180;
  const slot = new CrossSection([[[0, 0], [-far * Math.cos(w), far * Math.sin(w)], [-far * Math.cos(w), -far * Math.sin(w)]]])
    .intersect(circle(R + 1))
    .extrude(H + 2).translate([0, 0, -1]);

  // A socket at local (-P, 0) that the next piece's pin sits in.
  const socketCut = hole.add(slot).translate([-P, 0, 0]);
  // The front of a piece: a pin at (0,0) on a neck, with the body cut back to clear the socket.
  const frontClear = circle(R + GAP).extrude(H + 2).translate([0, 0, -1]);
  const neck = Manifold.cube([R + GAP + 1.5, NECK * 2, H]).translate([-(R + GAP + 1.5), -NECK, 0]);

  function piece(kind) {
    let outline;
    if (kind === "head") {
      // A round head out front with a body back to the first socket.
      outline = CrossSection.hull([circle(9, 6, 0), circle(R, -P, 0)]);
    } else if (kind === "tail") {
      outline = CrossSection.hull([circle(R, 0, 0), circle(R - 1, -10, 0), circle(1.6, -34, 0)]);
    } else {
      outline = CrossSection.hull([circle(R, 0, 0), circle(R, -P, 0)]);
    }
    let m = outline.extrude(H);
    if (kind !== "head") m = m.subtract(frontClear).add(neck).add(pin);
    if (kind !== "tail") m = m.subtract(socketCut);
    if (kind === "head") {
      // Two eyes (little dimples on top) and a smile groove.
      const eye = Manifold.cylinder(1.2, 1.7, 1.7, 48).translate([0, 0, H - 1]);
      m = m.subtract(eye.translate([9, 4.2, 0])).subtract(eye.translate([9, -4.2, 0]));
    }
    return m;
  }

  // Chain the pieces: each one hangs off the previous piece's socket, turned a little.
  const parts = [];
  let x = 0, y = 0, heading = 0;
  const kinds = ["head", ...Array(SEGMENTS).fill("body"), "tail"];
  kinds.forEach((kind, i) => {
    parts.push(piece(kind).rotate([0, 0, heading]).translate([x, y, 0]));
    // Move to this piece's socket, then turn for the next piece.
    const a = (heading * Math.PI) / 180;
    x -= P * Math.cos(a);
    y -= P * Math.sin(a);
    heading += WIGGLE * (Math.floor(i / 3) % 2 ? -1 : 1);
  });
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
  console.log(`${id}.3mf  ${parts.length} part(s)  ${size} mm  ~${grams} g  ~${minutes} min  ${ok ? "solid, parts apart ✓" : "⚠️ PARTS TOUCH OR BROKEN"}`);
}

const today = new Date().toISOString().slice(0, 10);
const base = { Designer: "Han", License: "Han's own design", CreationDate: today, Application: "han-site design-toys.mjs" };

if (!cubeIsSolvable()) throw new Error("Brain Cube pieces don't make a cube!");
console.log("Brain Cube: solvable ✓");

save3mf("snake", { ...base, Title: "Flexi Snake", Description: "Print-in-place articulated snake. 11 pieces joined by captive pins." }, flexiSnake());
save3mf("rings", { ...base, Title: "Spin Rings", Description: "Print-in-place fidget: four nested rings that spin around each other." }, spinRings());
save3mf("top", { ...base, Title: "Spinning Top", Description: "Printed upside down: handle on the bed, point up. No supports." }, spinningTop());
save3mf("cube", { ...base, Title: "Brain Cube", Description: "7 pieces that fit together into a 45 mm cube.", split: true }, brainCube());
