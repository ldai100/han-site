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

  // ---- Sculpted: Han's most detailed design ----
  // The full model is big (19 MB), so it lives with the print files; the shop shows a lighter copy.
  { id: "rose", name: "Rose Dragon", emoji: "🌹", price: 600,
    about: "A sculpted dragon with scales, spikes, horns and bony wings, and a rose blooming on its tail. Every joint bends!",
    model: "/print-files/rose.stl", display: "/models/rose-lite.stl", file: "rose.3mf", printMinutes: 96, grams: 32,
    colors: ["red", "purple", "black", "blue", "green", "white"],
    source: { designer: "Han", license: "Han's own design (inspired by the popular articulated rose dragons)", commercialUse: true },
    settings: { process: "0.12mm Fine (the scales and eyes are small)", walls: 3, infill: "15% gyroid",
      notes: "Print-in-place: 13 sculpted pieces print already joined (head, 11 body pieces, rose tail). Don't move them apart in the slicer. No supports. The wing tips and back spikes are thin: slow the outer wall a little and peel it off the plate slowly. Gently bend each joint after printing to free it." } },

  // ---- Advanced: working machines that come off the printer already put together ----
  { id: "gears", name: "Gear Bearing", emoji: "⚙️", price: 400, about: "A real gearbox! Turn the middle and all 7 gears spin together.",
    model: "/models/gears.stl", file: "gears.3mf", printMinutes: 83, grams: 19,
    colors: ["blue", "red", "green", "purple", "black", "white"],
    source: { designer: "Han", license: "Han's own design (inspired by the classic print-in-place planetary gear bearing)", commercialUse: true },
    settings: { walls: 3, infill: "20% gyroid",
      notes: "Print-in-place: 7 herringbone gears print already meshed. Don't move them apart in the slicer. Keep Elephant foot compensation on (0.15 mm) so the bottom layer doesn't glue the gears together. After printing, hold the ring and twist the middle back and forth (a hex key or pencil in the hex hole helps) until everything turns smoothly." } },
  { id: "gyro", name: "Gyro Sphere", emoji: "🌐", price: 400, about: "5 shells around a ball. Every shell flips all the way over!",
    model: "/models/gyro.stl", display: "/models/gyro-open.stl", file: "gyro.3mf", printMinutes: 41, grams: 21,
    colors: ["purple", "blue", "red", "green", "yellow", "black", "white"],
    source: { designer: "Han", license: "Han's own design (inspired by the popular print-in-place gyroscopes)", commercialUse: true },
    settings: { infill: "15% gyroid",
      notes: "Print-in-place: 6 parts (a ball and 5 shells) print already joined on cone pins. No supports. Keep Elephant foot compensation on. After printing, gently rock each shell on its pins, starting from the outside, until it flips all the way around." } },

  // ---- The world's most printed 3D model, downloaded from its official site ----
  // 3DBenchy (3dbenchy.com) is in the public domain: free to print, share and sell.
  // Its model is big (11 MB), so the shop shows pictures (`npm run pictures`) and the model
  // lives with the print files.
  { id: "benchy", name: "Benchy Boat", emoji: "🚤", price: 100, about: "The most 3D-printed boat in the world. It floats!",
    model: "/print-files/benchy.stl", file: "benchy.3mf", pictures: true, printMinutes: 34, grams: 12,
    colors: ["red", "blue", "yellow", "green", "purple", "black", "white"],
    source: { site: "3DBenchy.com", url: "https://www.3dbenchy.com/", designer: "Creative Tools (Daniel Norée & Paulo Kiefe)",
              license: "Public domain", commercialUse: true },
    settings: { notes: "Print upright as it comes. No supports. It's the classic printer test, so it shows off how good the X2D is." } },

  // ---- Famous open-license toys by DrLex, downloaded from his GitHub ----
  // Free to print and sell IF we credit him: on the shop page (the credit line under the
  // preview does this) AND on a paper card that goes with every toy (`card`, a PDF from his
  // repo that is put in every print package).
  { id: "flexirex", name: "Flexi Rex", emoji: "🦖", price: 200, about: "The famous bendy T-rex! Every joint moves.",
    model: "/models/flexirex.stl", file: null, printMinutes: 44, grams: 16,
    colors: ["green", "red", "blue", "yellow", "purple", "black", "white"],
    source: { site: "GitHub", url: "https://github.com/DrLex0/print3D-FlexiRex",
              designer: "DrLex (Flexi Rex with stronger links, based on Flexi Rex by Kirbs)",
              license: "CC BY-SA 4.0", commercialUse: true, card: "/credits/flexirex-card.pdf",
              attribution: "Flexi Rex with stronger links by DrLex, https://github.com/DrLex0/print3D-FlexiRex, CC BY-SA 4.0, based on Flexi Rex by Kirbs" },
    settings: { walls: 3, infill: "15% grid", notes: "Print-in-place: comes off the plate already able to move. The designer's settings: 0.2 mm layers, 3 walls, 15% infill (more makes the head too heavy), 5 top and 4 bottom layers, no supports. Put the printed credit card in the bag with the toy: the license requires it." } },
  { id: "flexi-octopus", name: "Flexi Octopus", emoji: "🐙", price: 300, about: "The famous funny octopus with 8 wiggly legs.",
    model: "/print-files/flexi-octopus.stl", file: null, pictures: true, printMinutes: 78, grams: 20,
    colors: ["purple", "red", "blue", "green", "yellow", "white"],
    source: { site: "GitHub", url: "https://github.com/DrLex0/print3d-funny-flexi-octopus", designer: "DrLex (Funny Flexi Octopus)",
              license: "CC BY 4.0", commercialUse: true, card: "/credits/flexi-octopus-card.pdf",
              attribution: "Funny Flexi Octopus by DrLex, https://github.com/DrLex0/print3d-funny-flexi-octopus, CC BY 4.0" },
    settings: { walls: 3, notes: "Print-in-place, no supports. The designer's settings: 3 walls, 0.2 mm layers (0.15 mm is smoother). Wiggle each leg joint loose after printing. Put the printed credit card in the bag with the toy: the license requires it." } },

  // ---- Han's toy line: our own designs, made by `npm run design` (scripts/design-toys.mjs) ----
  // Each one is a kind of print kids love most (flexi animals, fidget rings, spinning tops,
  // block puzzles), designed from scratch, so there's no license to worry about.
  // printMinutes and grams come from slicing each one with the X2D profile (npm run check-x2d).
  { id: "snake", name: "Flexi Snake", emoji: "🐍", price: 200, about: "11 wiggly pieces, printed already joined together!",
    model: "/models/snake.stl", file: "snake.3mf", printMinutes: 28, grams: 11,
    colors: ["green", "yellow", "red", "purple", "blue", "black"],
    source: { designer: "Han", license: "Han's own design", commercialUse: true },
    settings: { notes: "Print-in-place: the joints are printed already together. Don't move the pieces apart in the slicer. After printing, gently bend each joint to break it free. The first layer must be clean, so wipe the plate first." } },
  { id: "dragon", name: "Crystal Dragon", emoji: "🐉", price: 300, about: "Wings, horns and crystal spikes. Every joint bends!",
    model: "/models/dragon.stl", file: "dragon.3mf", printMinutes: 42, grams: 17,
    colors: ["purple", "blue", "green", "red", "black", "white"],
    source: { designer: "Han", license: "Han's own design (inspired by the famous articulated crystal dragons)", commercialUse: true },
    settings: { notes: "Print-in-place: 11 pieces print already joined. Don't move them apart in the slicer. Gently bend each joint after printing to free it. The wings are thin (2.4 mm), so peel it off the plate slowly." } },
  { id: "fox", name: "Flexi Fox", emoji: "🦊", price: 200, about: "A bendy fox with a big bushy tail.",
    model: "/models/fox.stl", file: "fox.3mf", printMinutes: 32, grams: 13,
    colors: ["red", "yellow", "white", "black"],
    source: { designer: "Han", license: "Han's own design (inspired by the popular flexi foxes)", commercialUse: true },
    settings: { notes: "Print-in-place: 10 pieces print already joined. Gently bend each joint after printing to free it." } },
  { id: "octopus", name: "Mini Octopus", emoji: "🐙", price: 300, about: "8 wiggly tentacles that all bend!",
    model: "/models/octopus.stl", file: "octopus.3mf", printMinutes: 67, grams: 21,
    colors: ["purple", "red", "blue", "green", "yellow"],
    source: { designer: "Han", license: "Han's own design (inspired by the famous cute mini octopus)", commercialUse: true },
    settings: { notes: "Print-in-place: 33 pieces print already joined (a head and 8 tentacles of 4 pieces). Gently bend every joint after printing to free it. Needs a clean plate for a good first layer." } },
  { id: "rings", name: "Spin Rings", emoji: "🪐", price: 200, about: "Four rings inside each other. Spin them!",
    model: "/models/rings.stl", file: "rings.3mf", printMinutes: 37, grams: 16,
    colors: ["blue", "purple", "red", "green", "yellow", "white"],
    source: { designer: "Han", license: "Han's own design", commercialUse: true },
    settings: { infill: "20% gyroid", notes: "Print-in-place: the 4 rings print together. After printing, twist each ring gently to break it free. Turn off 'brim' between the rings if Bambu Studio adds one." } },
  { id: "top", name: "Spinning Top", emoji: "🌪️", price: 100, about: "Twist it and watch it spin.",
    model: "/models/top.stl", file: "top.3mf", printMinutes: 22, grams: 10,
    colors: ["red", "blue", "yellow", "green", "purple", "black", "white"],
    source: { designer: "Han", license: "Han's own design", commercialUse: true },
    settings: { infill: "40% grid", brim: "On (5 mm): the handle is small on the bed", notes: "Printed upside down: handle on the plate, point up. No supports needed (45° flare)." } },
  { id: "cube", name: "Brain Cube", emoji: "🧊", price: 300, about: "7 puzzle pieces. Can you make a cube?",
    model: "/models/cube.stl", file: "cube.3mf", printMinutes: 58, grams: 40,
    colors: ["red", "blue", "green", "yellow", "purple", "black", "white"],
    source: { designer: "Han", license: "Han's own design (classic 1933 puzzle shape)", commercialUse: true },
    settings: { notes: "7 separate pieces on one plate, all flat side down, no supports. Check the pieces slide together after printing (0.15 mm fit gap)." } },

  // ---- Made by Han ----
  { id: "star", name: "Star Keychain", emoji: "⭐", price: 100, about: "Clip it on your backpack.",
    model: "/models/star.stl", file: null, printMinutes: 6, grams: 3, colors: ["yellow", "red", "blue", "white"],
    source: { designer: "Han", license: "Han's own design", commercialUse: true },
    settings: { infill: "20% grid", notes: "Print flat. The key-ring hole needs no supports." } },
  { id: "spinner", name: "Spinner Ring", emoji: "🌀", price: 200, about: "Spin it, spin it, spin it.",
    model: "/models/spinner.stl", file: null, printMinutes: 6, grams: 2, colors: ["red", "blue", "green", "yellow", "purple", "black"],
    source: { designer: "Han", license: "Han's own design", commercialUse: true },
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
