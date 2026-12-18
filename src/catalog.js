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
export const TOYS = [
  // ---- Real 3D figures in several colors (scripts/design-figures.mjs) ----
  // The .3mf already has each color part on its own filament: 1 = the color the kid picks,
  // 2 (and 3) = the fixed detail colors below. The shop's model shows the details in their colors.
  { id: "dragon3d", name: "Real Dragon", emoji: "🐲", price: 800,
    about: "A real 3D dragon! Scaly body, golden belly, horns, back spines, claws and big golden wings.",
    model: "/models/dragon3d.stl", file: "dragon3d-x2d.gcode.3mf", view: [0.75, 0.32, 1], printMinutes: 576, grams: 92,
    colors: ["red", "green", "blue", "purple", "black"],
    source: { designer: "Han", license: "Han's own design", commercialUse: true },
    settings: { process: "0.16mm Standard @BBL X2D", filaments: "Filament 1 (main nozzle) = the picked color (body). Filament 2 (second nozzle) = Yellow (gold belly, horns, spines, claws, wing skin and eyes).",
      supports: "On: tree (auto), on build plate only. The wings, belly, chin and tail need them.", infill: "15% gyroid", walls: 3,
      notes: "Ready-made X2D project (sliced and checked in Bambu Studio 2.09: 0.16mm Standard, tree supports, prime tower). Open it in Bambu Studio, set filament 1 to the ordered color, Slice, Print. 172 × 130 × 94 mm, about 9.6 h. The wing skin is thin (1.3 mm): remove supports under the wings slowly." } },
  { id: "deer3d", name: "Real Deer", emoji: "🦌", price: 800,
    about: "A real 3D stag with big antlers, standing on a little base. Brown coat, cream belly and antlers, black nose and hooves.",
    model: "/models/deer3d.stl", file: "deer3d-x2d.gcode.3mf", view: [0.75, 0.3, 1], printMinutes: 467, grams: 100,
    colors: ["brown"],
    source: { designer: "Han", license: "Han's own design", commercialUse: true },
    settings: { process: "0.16mm Standard @BBL X2D", filaments: "Filament 1 (main nozzle) = Brown (coat). Filament 2 = White or cream (belly, throat, muzzle, tail, antlers) and filament 3 = Black (eyes, nose, hooves, base): both on the second nozzle, swapped by the AMS.",
      supports: "On: tree (auto), on build plate only. The belly, head, chin and antlers need them.", infill: "15% gyroid", walls: 3,
      notes: "Ready-made X2D project (sliced and checked in Bambu Studio 2.09: 0.16mm Standard, tree supports, prime tower). Open it in Bambu Studio, Slice, Print. 106 × 44 × 152 mm, about 7.8 h; cream and black share the second nozzle, so the AMS swaps them about 250 times (a bit of purge waste). Antler tips are thin: peel supports off gently." } },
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

// Buyers pick a "pickup animal" instead of typing their name.
export const ICONS = [
  { id: "fox", emoji: "🦊", name: "Fox" },
  { id: "panda", emoji: "🐼", name: "Panda" },
  { id: "frog", emoji: "🐸", name: "Frog" },
  { id: "unicorn", emoji: "🦄", name: "Unicorn" },
  { id: "tiger", emoji: "🐯", name: "Tiger" },
  { id: "penguin", emoji: "🐧", name: "Penguin" },
  { id: "turtle", emoji: "🐢", name: "Turtle" },
  { id: "lion", emoji: "🦁", name: "Lion" },
];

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
