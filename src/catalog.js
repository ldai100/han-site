// ✏️ Han: this is your shop menu! Add, remove, or change toys here.
// - id: a short name with no spaces (never change it after people have ordered)
// - price: in cents (200 = $2.00)
// - printMinutes: about how long it takes to print (helps plan the printer's night)
export const TOYS = [
  { id: "dino",     name: "Mini Dino",       emoji: "🦖", price: 200, printMinutes: 45, about: "A tiny dinosaur buddy for your desk." },
  { id: "rocket",   name: "Rocket Ship",     emoji: "🚀", price: 200, printMinutes: 40, about: "Ready for launch!" },
  { id: "octopus",  name: "Wiggly Octopus",  emoji: "🐙", price: 300, printMinutes: 70, about: "Its legs wiggle and bend." },
  { id: "star",     name: "Star Keychain",   emoji: "⭐", price: 100, printMinutes: 20, about: "Clip it on your backpack." },
  { id: "spinner",  name: "Spinner Ring",    emoji: "🌀", price: 200, printMinutes: 35, about: "Spin it, spin it, spin it." },
];

// ✏️ Han: only list colors you actually have filament for.
export const COLORS = [
  { id: "red",    name: "Red",    hex: "#ef4444" },
  { id: "blue",   name: "Blue",   hex: "#3b82f6" },
  { id: "green",  name: "Green",  hex: "#22c55e" },
  { id: "yellow", name: "Yellow", hex: "#facc15" },
  { id: "purple", name: "Purple", hex: "#a855f7" },
  { id: "black",  name: "Black",  hex: "#111827" },
  { id: "white",  name: "White",  hex: "#f9fafb" },
];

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
