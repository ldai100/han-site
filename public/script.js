// ✏️ Han: add your favorite emojis to this list!
const emojis = ["🚀", "⭐", "🎉", "🦖", "🍕", "⚽", "🎮", "🌈"];

document.getElementById("year").textContent = new Date().getFullYear();

const countEl = document.getElementById("count");
let count = Number(localStorage.getItem("clicks") || 0);
countEl.textContent = count;

document.getElementById("party").addEventListener("click", () => {
  count++;
  countEl.textContent = count;
  localStorage.setItem("clicks", count);

  for (let i = 0; i < 25; i++) {
    const e = document.createElement("span");
    e.className = "emoji";
    e.textContent = emojis[Math.floor(Math.random() * emojis.length)];
    e.style.left = Math.random() * 100 + "vw";
    e.style.animationDuration = 2 + Math.random() * 2 + "s";
    e.style.animationDelay = Math.random() * 0.5 + "s";
    document.body.appendChild(e);
    e.addEventListener("animationend", () => e.remove());
  }
});
