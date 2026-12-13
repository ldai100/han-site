// ✏️ Han: this is your shop menu! Everything the printer needs for each toy lives here.
//
// TOYS
// - id:           a short name with no spaces (never change it after people have ordered)
// - model:        the 3D model shown in the shop (an .stl in public/models/). null = shows the emoji.
// - price:        in cents (200 = $2.00) — pretend coins for now
// - file:         the sliced print file in print-files/, made in Bambu Studio for the X2D
//                 (File → Export → Export plate sliced file). null = not sliced yet.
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
    model: "/models/star.stl", file: null, printMinutes: 20, grams: 4, colors: ["yellow", "red", "blue", "white"] },
  { id: "spinner", name: "Spinner Ring",   emoji: "🌀", price: 200, about: "Spin it, spin it, spin it.",
    model: "/models/spinner.stl", file: null, printMinutes: 35, grams: 8, colors: ["red", "blue", "green", "yellow", "purple", "black"] },
];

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

// Colors a toy can actually be ordered in right now.
export function colorsFor(toy) {
  return COLORS.filter((c) => c.inStock && toy.colors.includes(c.id));
}
