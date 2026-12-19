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
