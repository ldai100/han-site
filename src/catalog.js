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
// - settings:     slicer settings that differ from PRINT_DEFAULTS (below) for this toy
// - printMinutes: the print time Bambu Studio shows after slicing
// - grams:        the filament weight Bambu Studio shows after slicing
// - colors:       which colors this toy can be printed in (ids from COLORS below)
export const TOYS = [
  { id: "dino",    name: "Mini Dino",      emoji: "🦖", price: 200, about: "A tiny dinosaur buddy for your desk.",
    model: null, file: null, printMinutes: 45, grams: 12, colors: ["red", "blue", "green", "purple"] },
  { id: "rocket",  name: "Rocket Ship",    emoji: "🚀", price: 200, about: "Ready for launch!",
    model: null, file: null, printMinutes: 40, grams: 10, colors: ["red", "blue", "white", "black"] },
  { id: "octopus", name: "Wiggly Octopus", emoji: "🐙", price: 300, about: "Its legs wiggle and bend.",
    model: null, file: null, printMinutes: 70, grams: 18, colors: ["purple", "blue", "green", "yellow"] },
  { id: "star",    name: "Star Keychain",  emoji: "⭐", price: 100, about: "Clip it on your backpack.",
    model: "/models/star.stl", file: null, printMinutes: 20, grams: 4, colors: ["yellow", "red", "blue", "white"],
    settings: { infill: "20% grid", notes: "Print flat. The key-ring hole needs no supports." } },
  { id: "spinner", name: "Spinner Ring",   emoji: "🌀", price: 200, about: "Spin it, spin it, spin it.",
    model: "/models/spinner.stl", file: null, printMinutes: 35, grams: 8, colors: ["red", "blue", "green", "yellow", "purple", "black"],
    settings: { walls: 4, infill: "25% gyroid", notes: "Print flat. Extra walls make the ring strong to wear." } },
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
    settings: { ...PRINT_DEFAULTS, ...(toy.settings || {}) },
  };
}

// Colors a toy can actually be ordered in right now.
export function colorsFor(toy) {
  return COLORS.filter((c) => c.inStock && toy.colors.includes(c.id));
}
