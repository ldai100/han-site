// ✏️ Han: this is your shop menu! Everything the printer needs for each toy lives here.
//
// TOYS
// - id:           a short name with no spaces (never change it after people have ordered)
// - model:        the 3D model (an .stl in public/models/). It's shown in the shop and used to print.
//                 null = "coming soon": the toy shows in the shop but can't be ordered yet.
// - price:        in cents (200 = $2.00) — pretend coins for now
// - file:         the sliced print file in public/print-files/ (grown-ups only), made in Bambu Studio
//                 for the X2D (File → Export → Export plate sliced file). null = not sliced yet;
//                 the grown-up slices the model at print time using the settings below.
// - view:         optional camera direction [x, y, z] for the toy's pictures (upright figures look best from the side)
// - display:      optional model shown in the shop only (e.g. a toy posed opened up); printing uses `model`
// - settings:     slicer settings that differ from PRINT_DEFAULTS (below) for this toy
// - pictures:     true = the shop shows pictures from public/toy-pictures/ (made by `npm run pictures`)
//                 instead of the spinnable 3D model, because the model file must stay private
// - source:       who designed it, where it's from, and its license (shown in the shop)
// - printMinutes: the print time Bambu Studio shows after slicing (`npm run check-x2d` slices every toy)
// - grams:        the filament weight Bambu Studio shows after slicing
// - parts:        the toy's color parts, one per filament: [{ id, name, color }]. The kid picks a color
//                 for every part. `color` is the part's usual color (an id from COLORS below). Add
//                 `colors: [...]` to a part to allow only some colors for it.
//                 The order matters: part 1 is filament 1 in the print file, part 2 is filament 2, …
//                 and the shop's 3D model marks its faces with the same part numbers.
// - filaments:    only for a print file that doesn't use every part in order: the part ids on its
//                 filaments 1, 2, … (see the Flapping Dragon)
// - project:      optional unsliced Bambu Studio project in public/print-files/, for slicing again (grown-ups only)
// - extraFiles:   more print files for a toy that needs several plates: [{ file, about, filaments }]
// - assembly:     steps for putting a kit together (shown on the print ticket)
export const TOYS = [
  // ---- A moving machine: crank it and the dragon flaps and roars (scripts/design-automaton.mjs) ----
  // Mechanism designed and motion-checked in cadsmith (scripts/automaton/dragon_automaton.py).
  { id: "automaton", name: "Flapping Dragon", emoji: "🐉", price: 1500,
    about: "Turn the crank and the dragon flaps its wings and lifts its head to roar! A real moving machine on a castle, with 19 parts to put together.",
    model: "/models/automaton.stl", file: "automaton-body-x2d.gcode.3mf", printMinutes: 705, grams: 186,
    parts: [
      { id: "dragon", name: "Dragon", color: "red" },
      { id: "details", name: "Spikes, belly, horns and wing bones", color: "yellow" },
      { id: "castle", name: "Castle", color: "gray" },
      { id: "mechanism", name: "Crank and moving parts", color: "orange" },
    ],
    filaments: ["dragon", "details"],
    source: { designer: "Han", license: "Han's own design", commercialUse: true },
    extraFiles: [
      { file: "automaton-wings-x2d.gcode.3mf", about: "plate 2: wings and head", filaments: ["dragon", "details"] },
      { file: "automaton-castle-x2d.gcode.3mf", about: "plate 3: castle and mechanism", filaments: ["castle", "mechanism"] },
    ],
    settings: { process: "0.16mm Standard @BBL X2D (castle plate: 0.20mm Standard)",       supports: "Body and head: tree (auto), on build plate only. Castle plate: none.", infill: "15% gyroid", walls: 3,
      notes: "3 ready-made X2D projects (sliced and checked in Bambu Studio 2.09), about 12 h in all. Each plate uses two filaments: map them to the ordered colors listed on the ticket. Pins are 1.75 mm filament cut to length (about 20 pins); see ASSEMBLY." },
    assembly: [
      "You need: the 3 printed plates, PLA filament (1.75 mm) for pins, side cutters, a little glue. Cut pins to the lengths below; a dab of glue on one end keeps a pin from wandering.",
      "1. Crankshaft: slide the shaft (flat side down) in through the HEAD-end wall. On the way thread on the small eccentric with the head rod's ring around it, then, past the middle wall, the big eccentric with the wing rod's ring. Flanges face the crank end. Push the shaft through the crank-end wall.",
      "2. Press the hand crank onto the crank end, snug against the wall, and the collar onto the other end.",
      "3. Turn the eccentrics on the shaft so that when the big one's bump points sideways, the small one's bump points straight up. A drop of glue holds them.",
      "4. Pushers: drop the T-topped wing pusher into the middle slot and the fork-topped head pusher into the front slot. Reach in from the open side and pin each rod's top to its pusher (10 mm pins).",
      "5. Bottom body: put the 6 foot pegs (9.5 mm) in the castle top, then set the bottom body on them with the pushers coming up inside.",
      "6. Links: pin the two small wing links to the T-top (9 mm pins) and the head link into the fork (13 mm pin).",
      "7. Head: glue the two head halves together with their 2 pins (11 mm). Slip the head's cheeks around the head link's top and pin it (13 mm).",
      "8. Wings: lay each wing's tube in its shoulder groove with the lever pointing inward. Pin the lever's end to the wing link (8 mm). Lay a 30 mm hinge pin in the groove through the tube.",
      "9. Top body: put the 3 body pins (11 mm) in, lower the top body on, and push the head's pivot pin (about 24 mm) through the neck.",
      "10. Turn the crank slowly. The wings flap and the head lifts. If something rubs, check every pin sits flush.",
    ] },
  // ---- Real 3D figures in several colors (scripts/design-figures.mjs) ----
  // The print file already has each color part on its own filament, in the order of `parts`.
  { id: "dragon3d", name: "Cloud Dragon", emoji: "🐲", price: 800,
    about: "A Chinese dragon statue for your shelf! It coils twice around a pillar of swirling clouds and rears up with a roaring head: golden antlers, a wild golden mane, long whiskers, a beard, golden fangs and golden eyes with dark pupils. Hundreds of carved scales, cream belly plates, a crest of flame fins down its back, four legs with cream talons, and a tail that ends in a fan of flames. It stands on a round golden base with a carved key pattern.",
    model: "/models/dragon3d.stl", file: "dragon3d-x2d.gcode.3mf", view: [-0.55, 0.22, 1], printMinutes: 1092, grams: 254,
    parts: [
      { id: "scales", name: "Scales, legs and face", color: "red" },
      { id: "trim", name: "Mane, antlers, whiskers and base", color: "gold" },
      { id: "clouds", name: "Clouds, belly, fins and talons", color: "cream" },
      { id: "pupils", name: "Pupils of the eyes", color: "black" },
    ],
    source: { designer: "Han, with AI tools", license: "Made for Han. The body, scales, legs, crest, tail, clouds and base are built by our own scripts (scripts/ai-figure). The head starts from generative AI: concept picture by FLUX.1 Krea [dev] (outputs allowed for any use), shape by Tencent Hunyuan3D 2.1 (Tencent Hunyuan 3D 2.1 Community License), then trimmed, given new whiskers and colored by our scripts. Files stay private: not shared.", commercialUse: false },
    settings: { process: "0.20mm Standard @BBL X2D",       supports: "On: tree (auto), on build plate only. The head, whiskers, legs and tail flames need them.", infill: "15%", walls: 2,
      notes: "Ready-made X2D print file (sliced and checked in Bambu Studio 2.09: 0.20mm Standard, tree supports, prime tower). Open it in Bambu Studio and print; when you send it, map its 4 filaments to the ordered colors listed on the ticket. 92 × 103 × 191 mm, about 18.2 h: start it in the evening. Filament 2 is only in the base and the head and filament 3 only in between, so the AMS swaps filament only about 20 times in the whole print. The antlers, whiskers and flame tips are thin: peel supports off them slowly." } },
  // ---- A Bambu Studio project of our own, painted in 4 filaments (scripts/project-toy/painted3mf.py makes its shop model) ----
  { id: "tidekeeper", name: "Tidekeeper Dragon", emoji: "🌊", price: 2000,
    about: "A big Chinese dragon curled in a ring, guarding a flaming pearl on a pile of clouds. Rows of carved scales, a row of fins all the way down its back, tall antlers, long curling whiskers and a wild mane. Four colors, and you pick every one!",
    model: "/models/tidekeeper.stl", file: "tidekeeper-x2d.gcode.3mf", project: "tidekeeper-x2d.3mf", view: [0.1, 0.75, 1], printMinutes: 2595, grams: 592,
    parts: [
      { id: "scales", name: "Scales and body", color: "jade" },
      { id: "trim", name: "Antlers, whiskers and cloud swirls", color: "gold" },
      { id: "clouds", name: "Clouds, belly and claws", color: "cream" },
      { id: "fins", name: "Fins, mane and pearl", color: "red" },
    ],
    source: { designer: "Han's family", license: "Our own design", commercialUse: true },
    settings: { process: "0.20mm High Quality @BBL X2D", layerHeight: "0.20 mm", supports: "On: tree (auto). Remove them carefully around the whiskers and jaws.", infill: "12% lightning", walls: 2,
      notes: "Ready-made X2D print file, sliced from our own Bambu Studio project exactly as saved (checked in Bambu Studio 2.09). 188 × 200 × 107 mm. It is a very long print: about 43 hours and about 592 g of filament, of which about 240 g ends up in the dragon. Filament 3 (ivory in the design) is on the second nozzle, fed from the external spool; filaments 1, 2 and 4 are on the first nozzle from the AMS, and almost every layer uses all of them, so the AMS swaps filament about 870 times. The purge amounts were worked out for jade, gold, ivory and red: if an order puts a light color where a dark one was, open the project file instead and slice again so Bambu Studio works out new purge amounts." } },
  { id: "deer3d", name: "Real Deer", emoji: "🦌", price: 800,
    about: "A real 3D stag with big antlers, standing on a little base. Brown coat, cream belly and antlers, black nose and hooves.",
    model: "/models/deer3d.stl", file: "deer3d-x2d.gcode.3mf", view: [0.75, 0.3, 1], printMinutes: 433, grams: 100,
    parts: [
      { id: "coat", name: "Coat", color: "brown" },
      { id: "light", name: "Belly, muzzle, tail and antlers", color: "cream" },
      { id: "dark", name: "Eyes, nose, hooves and base", color: "black" },
    ],
    source: { designer: "Han", license: "Han's own design", commercialUse: true },
    settings: { process: "0.16mm Standard @BBL X2D",
      supports: "On: tree (auto), on build plate only. The belly, head, chin and antlers need them.", infill: "15% gyroid", walls: 3,
      notes: "Ready-made X2D project (sliced and checked in Bambu Studio 2.09: 0.16mm Standard, tree supports, prime tower). Open it in Bambu Studio, Slice, Print. 106 × 44 × 152 mm, about 7.2 h; filaments 2 and 3 share a nozzle, so the AMS swaps them about 250 times (a bit of purge waste). Antler tips are thin: peel supports off gently." } },
];

// Slicer settings used for every toy unless the toy's own `settings` change them.
// These are what to pick in Bambu Studio before slicing for the X2D.
export const PRINT_DEFAULTS = {
  printer: "Bambu Lab X2D",
  nozzle: "0.4 mm, main (right) nozzle",
  plate: "Textured PEI plate",
  process: "0.20mm Standard",
  layerHeight: "0.20 mm",
  walls: 2,
  infill: "15% grid",
  supports: "Off",
  brim: "Auto",
  notes: "",
};

// COLORS = the filament spools you own. Kids can pick any of them for any part of a toy,
// so keep this list the same as the spools on your shelf.
// - hex:      the color shown in the shop: make it look like the real spool
// - inStock:  false hides the color from the shop (e.g. the spool ran out)
// - material: what the spool is (PLA is easiest and safest for toys)
// - amsSlot:  where it's loaded: "A1".."A4" in the AMS, or "Ext" for the external spool (it feeds the second
//             nozzle). null = not loaded; swap it in before printing. Last checked on the printer: 2026-12-21.
export const COLORS = [
  { id: "red",    name: "Red",    hex: "#ef4444", material: "PLA", inStock: true, amsSlot: "A3" },
  { id: "blue",   name: "Blue",   hex: "#3b82f6", material: "PLA", inStock: true, amsSlot: "A2" },
  { id: "green",  name: "Green",  hex: "#22c55e", material: "PLA", inStock: true, amsSlot: null },
  { id: "yellow", name: "Yellow", hex: "#facc15", material: "PLA", inStock: true, amsSlot: null },
  { id: "purple", name: "Purple", hex: "#a855f7", material: "PLA", inStock: true, amsSlot: null },
  { id: "black",  name: "Black",  hex: "#111827", material: "PLA", inStock: true, amsSlot: "Ext" },
  { id: "white",  name: "White",  hex: "#f9fafb", material: "PLA", inStock: true, amsSlot: "A1" },
  { id: "brown",  name: "Brown",  hex: "#8b5a2b", material: "PLA", inStock: true, amsSlot: null },
  { id: "gold",   name: "Gold",   hex: "#f5b82e", material: "PLA", inStock: true, amsSlot: null },
  { id: "cream",  name: "Cream",  hex: "#f3e6c8", material: "PLA", inStock: true, amsSlot: null },
  { id: "orange", name: "Orange", hex: "#d97706", material: "PLA", inStock: true, amsSlot: "A4" },
  { id: "jade",   name: "Jade Green", hex: "#065352", material: "PLA", inStock: true, amsSlot: null },
  { id: "gray",   name: "Gray",   hex: "#9ca3af", material: "PLA", inStock: true, amsSlot: null },
];

// What a 1 kg spool of filament costs you, in cents. Used to show the real material cost of each print.
export const FILAMENT_CENTS_PER_KG = 2000;



// A toy can be ordered once it has a 3D model to print from.
export function isOrderable(toy) {
  return Boolean(toy.model);
}

// The colors a kid can pick for one part of a toy right now.
export function colorsForPart(part) {
  return COLORS.filter((c) => c.inStock && (!part.colors || part.colors.includes(c.id)));
}

// A part's usual color, or the first color it can have if that spool is out.
export function defaultColor(part) {
  const ok = colorsForPart(part);
  return ok.find((c) => c.id === part.color) || ok[0] || null;
}

// A toy can be ordered when every part has at least one color in stock.
export function hasColors(toy) {
  return toy.parts.every((p) => colorsForPart(p).length);
}

// "A3" -> 2: the tray number a Bambu printer uses for an AMS slot (unit A-D, slot 1-4). null = not loaded.
export function amsTray(slot) {
  const m = /^([A-D])([1-4])$/.exec(slot || "");
  return m ? (m[1].charCodeAt(0) - 65) * 4 + Number(m[2]) - 1 : null;
}

// Everything needed to print this toy in these colors, frozen into the order when it's placed.
// `picks` has one color (from COLORS) for each of the toy's parts, in order.
export function printSpec(toy, picks) {
  const colors = toy.parts.map((p, i) => {
    const c = picks[i];
    return { part: p.id, name: p.name, colorId: c.id, color: c.name, hex: c.hex, material: c.material, amsSlot: c.amsSlot };
  });
  // One print job per file: which color goes on each of the file's filaments.
  const job = (file, about, ids) => ({
    file: `/print-files/${file}`, about,
    filaments: (ids || toy.parts.map((p) => p.id)).map((id, i) => ({ filament: i + 1, ...colors.find((c) => c.part === id) })),
  });
  return {
    toy: { id: toy.id, name: toy.name, emoji: toy.emoji },
    model: toy.model,
    printFile: toy.file ? `/print-files/${toy.file}` : null,
    projectFile: toy.project ? `/print-files/${toy.project}` : null,
    extraFiles: (toy.extraFiles || []).map((f) => ({ url: `/print-files/${f.file}`, about: f.about })),
    assembly: toy.assembly || null,
    printMinutes: toy.printMinutes,
    grams: toy.grams,
    filament: { color: colors[0].color, hex: colors[0].hex, material: colors[0].material, amsSlot: colors[0].amsSlot }, // part 1, as older orders had
    colors,
    jobs: toy.file ? [job(toy.file, "plate 1", toy.filaments), ...(toy.extraFiles || []).map((f) => job(f.file, f.about, f.filaments))] : [],
    source: toy.source || null,
    settings: { ...PRINT_DEFAULTS, ...(toy.settings || {}) },
  };
}
