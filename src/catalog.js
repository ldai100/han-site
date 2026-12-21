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
// - colors:       which colors this toy can be printed in (ids from COLORS below)
// - extraFiles:   more print files for a toy that needs several plates: [{ file, about }]
// - assembly:     steps for putting a kit together (shown on the print ticket)
export const TOYS = [
  // ---- A moving machine: crank it and the dragon flaps and roars (scripts/design-automaton.mjs) ----
  // Mechanism designed and motion-checked in cadsmith (scripts/automaton/dragon_automaton.py).
  { id: "automaton", name: "Flapping Dragon", emoji: "🐉", price: 1500,
    about: "Turn the crank and the dragon flaps its wings and lifts its head to roar! A real moving machine on a castle, with 19 parts to put together.",
    model: "/models/automaton.stl", file: "automaton-body-x2d.gcode.3mf", printMinutes: 705, grams: 186,
    colors: ["red", "green", "blue", "purple", "black"],
    source: { designer: "Han", license: "Han's own design", commercialUse: true },
    extraFiles: [
      { file: "automaton-wings-x2d.gcode.3mf", about: "plate 2: wings and head" },
      { file: "automaton-castle-x2d.gcode.3mf", about: "plate 3: castle and mechanism (gray + orange or yellow)" },
    ],
    settings: { process: "0.16mm Standard @BBL X2D (castle plate: 0.20mm Standard)", filaments: "Body and wing plates: filament 1 = the picked color, filament 2 = Yellow (spikes, belly, horns, eyes, wing bones). Castle plate: filament 1 = Gray (castle), filament 2 = Orange or Yellow (mechanism).",
      supports: "Body and head: tree (auto), on build plate only. Castle plate: none.", infill: "15% gyroid", walls: 3,
      notes: "3 ready-made X2D projects (sliced and checked in Bambu Studio 2.09), about 12 h in all. Set filament 1 to the ordered color on the body and wing plates. Pins are 1.75 mm filament cut to length (about 20 pins); see ASSEMBLY." },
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
  // The .3mf already has each color part on its own filament: 1 = the color the kid picks,
  // 2 (and 3, 4) = the fixed detail colors below. The shop's model shows the details in their colors.
  { id: "dragon3d", name: "Cloud Dragon", emoji: "🐲", price: 800,
    about: "A Chinese dragon statue for your shelf! It coils twice around a pillar of swirling clouds and rears up with a roaring head: golden antlers, a wild golden mane, long whiskers, a beard, golden fangs and golden eyes with dark pupils. Hundreds of carved scales, cream belly plates, a crest of flame fins down its back, four legs with cream talons, and a tail that ends in a fan of flames. It stands on a round golden base with a carved key pattern.",
    model: "/models/dragon3d.stl", file: "dragon3d-x2d.gcode.3mf", view: [-0.55, 0.22, 1], printMinutes: 1092, grams: 254,
    colors: ["red", "green", "blue", "purple", "black"],
    source: { designer: "Han, with AI tools", license: "Made for Han. The body, scales, legs, crest, tail, clouds and base are built by our own scripts (scripts/ai-figure). The head starts from generative AI: concept picture by FLUX.1 Krea [dev] (outputs allowed for any use), shape by Tencent Hunyuan3D 2.1 (Tencent Hunyuan 3D 2.1 Community License), then trimmed, given new whiskers and colored by our scripts. Files stay private: not shared.", commercialUse: false },
    settings: { process: "0.20mm Standard @BBL X2D", filaments: "4 filaments. Filament 1 = the picked color (scales, legs, face). Filament 2 = Yellow or gold (base, antlers, mane, whiskers, beard, fangs, eyes, chest plates). Filament 3 = White or cream (clouds, belly, back fins, talons, tail flames). Filament 4 = Black or dark brown (the two pupils only). Bambu Studio puts them on the two nozzles by itself.",
      supports: "On: tree (auto), on build plate only. The head, whiskers, legs and tail flames need them.", infill: "15%", walls: 2,
      notes: "Ready-made X2D print file (sliced and checked in Bambu Studio 2.09: 0.20mm Standard, tree supports, prime tower). Open it in Bambu Studio and print; when you send it, put the ordered color on filament 1. 92 × 103 × 191 mm, about 18.2 h: start it in the evening. Gold is only in the base and the head and cream only in between, so the AMS swaps filament only about 20 times in the whole print. The antlers, whiskers and flame tips are thin: peel supports off them slowly." } },
  { id: "deer3d", name: "Real Deer", emoji: "🦌", price: 800,
    about: "A real 3D stag with big antlers, standing on a little base. Brown coat, cream belly and antlers, black nose and hooves.",
    model: "/models/deer3d.stl", file: "deer3d-x2d.gcode.3mf", view: [0.75, 0.3, 1], printMinutes: 433, grams: 100,
    colors: ["brown"],
    source: { designer: "Han", license: "Han's own design", commercialUse: true },
    settings: { process: "0.16mm Standard @BBL X2D", filaments: "Filament 1 (main nozzle) = Brown (coat). Filament 2 = White or cream (belly, throat, muzzle, tail, antlers) and filament 3 = Black (eyes, nose, hooves, base): both on the second nozzle, swapped by the AMS.",
      supports: "On: tree (auto), on build plate only. The belly, head, chin and antlers need them.", infill: "15% gyroid", walls: 3,
      notes: "Ready-made X2D project (sliced and checked in Bambu Studio 2.09: 0.16mm Standard, tree supports, prime tower). Open it in Bambu Studio, Slice, Print. 106 × 44 × 152 mm, about 7.2 h; cream and black share the second nozzle, so the AMS swaps them about 250 times (a bit of purge waste). Antler tips are thin: peel supports off gently." } },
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

// COLORS = the filament spools you own.
// - inStock:  false hides the color from the shop (e.g. the spool ran out)
// - material: what the spool is (PLA is easiest and safest for toys)
// - amsSlot:  where it's loaded in the AMS, like "A1".."A4". null = not loaded; swap it in before printing.
export const COLORS = [
  { id: "red",    name: "Red",    hex: "#ef4444", material: "PLA", inStock: true, amsSlot: null },
  { id: "blue",   name: "Blue",   hex: "#3b82f6", material: "PLA", inStock: true, amsSlot: null },
  { id: "green",  name: "Green",  hex: "#22c55e", material: "PLA", inStock: true, amsSlot: null },
  { id: "yellow", name: "Yellow", hex: "#facc15", material: "PLA", inStock: true, amsSlot: null },
  { id: "purple", name: "Purple", hex: "#a855f7", material: "PLA", inStock: true, amsSlot: null },
  { id: "black",  name: "Black",  hex: "#111827", material: "PLA", inStock: true, amsSlot: null },
  { id: "white",  name: "White",  hex: "#f9fafb", material: "PLA", inStock: true, amsSlot: null },
  { id: "brown",  name: "Brown",  hex: "#8b5a2b", material: "PLA", inStock: true, amsSlot: null },
];

// What a 1 kg spool of filament costs you, in cents. Used to show the real material cost of each print.
export const FILAMENT_CENTS_PER_KG = 2000;



// A toy can be ordered once it has a 3D model to print from.
export function isOrderable(toy) {
  return Boolean(toy.model);
}

// Everything needed to print this toy in this color, frozen into the order when it's placed.
export function printSpec(toy, color) {
  return {
    toy: { id: toy.id, name: toy.name, emoji: toy.emoji },
    model: toy.model,
    printFile: toy.file ? `/print-files/${toy.file}` : null,
    extraFiles: (toy.extraFiles || []).map((f) => ({ url: `/print-files/${f.file}`, about: f.about })),
    assembly: toy.assembly || null,
    printMinutes: toy.printMinutes,
    grams: toy.grams,
    filament: { color: color.name, hex: color.hex, material: color.material, amsSlot: color.amsSlot },
    source: toy.source || null,
    settings: { ...PRINT_DEFAULTS, ...(toy.settings || {}) },
  };
}

// Colors a toy can actually be ordered in right now.
export function colorsFor(toy) {
  return COLORS.filter((c) => c.inStock && toy.colors.includes(c.id));
}
