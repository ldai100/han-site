const $ = (id) => document.getElementById(id);
const money = (c) => "$" + (c / 100).toFixed(2);

const STATUS_WORDS = {
  requested: "Waiting for a grown-up to say OK",
  approved: "Approved! In line for the printer 🖨️",
  printing: "Printing right now! 🔥",
  printed: "Printed! Ready for pickup 🎁",
  delivered: "Picked up. Enjoy! 🎉",
  declined: "Sorry, this one can't be made 😕",
};

let catalog;
let classCode = sessionStorage.getItem("classCode") || "";
const pick = { toyId: null, colors: {} }; // colors: one color id for each part of the picked toy

function show(stepId) {
  for (const s of document.querySelectorAll(".step")) s.hidden = s.id !== stepId;
}

async function api(path, options = {}) {
  const r = await fetch(path, {
    ...options,
    headers: { "content-type": "application/json" },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok, data };
}

// ---------- choices ----------

function makeChoice(container, id, inner, onPick) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "choice";
  b.setAttribute("aria-pressed", "false");
  b.dataset.id = id;
  b.append(...inner);
  b.onclick = () => {
    for (const other of container.children) other.setAttribute("aria-pressed", String(other === b));
    onPick();
  };
  container.append(b);
  return b;
}

function span(cls, text) {
  const s = document.createElement("span");
  s.className = cls;
  s.textContent = text;
  return s;
}

const pickedToy = () => catalog.toys.find((t) => t.id === pick.toyId);
const colorOf = (id) => catalog.colors.find((c) => c.id === id);
// The picked colors in part order, e.g. for the 3D model and the order picture.
const pickedColors = (toy) => toy.parts.map((p) => colorOf(pick.colors[p.id]));
// "Dragon: Red · Castle: Gray" (or just "Red" for a one-color toy)
const colorWords = (toy) => toy.parts.length === 1
  ? pickedColors(toy)[0].name
  : toy.parts.map((p, i) => `${p.name}: ${pickedColors(toy)[i].name}`);

// Show the picked toy in 3D (preview.js listens for this).
function updatePreview() {
  const toy = pickedToy();
  if (!toy) return;
  $("preview-emoji").textContent = toy.emoji;
  window.lastToyPreview = {
    model: toy.model, hexes: pickedColors(toy).map((c) => c.hex),
    pictures: toy.pictures, colorId: pick.colors[toy.parts[0].id], credit: toy.credit, view: toy.view,
  };
  document.dispatchEvent(new CustomEvent("toy-preview", { detail: window.lastToyPreview }));
}

// Every part of a toy gets its own row of colors (the filament spools Han has). Each part starts in its usual color.
function showColorsFor(toy) {
  pick.colors = Object.fromEntries(toy.parts.map((p) => [p.id, p.color]));
  const rows = toy.parts.map((part) => {
    const row = document.createElement("div");
    row.className = "part";
    const title = document.createElement("h3");
    title.textContent = toy.parts.length === 1 ? "Color" : part.name;
    const swatches = document.createElement("div");
    swatches.className = "choices colors";
    swatches.setAttribute("role", "group");
    swatches.setAttribute("aria-label", `Color for: ${part.name}`);
    for (const id of part.colors) {
      const c = colorOf(id), dot = span("dot", "");
      dot.style.background = c.hex;
      const b = makeChoice(swatches, id, [dot, span("name", c.name)], () => {
        pick.colors[part.id] = id;
        updatePreview();
      });
      b.setAttribute("aria-pressed", String(id === part.color));
    }
    row.append(title, swatches);
    return row;
  });
  $("colors").replaceChildren(...rows);
  $("colors-hint").textContent = toy.parts.length === 1
    ? "Tap a color to change it."
    : "Every part can be a different color. Tap a color to change it and watch the toy change!";
}

function buildPickers() {
  for (const t of catalog.toys) {
    const face = t.thumb
      ? Object.assign(document.createElement("img"), { className: "toy-thumb", src: t.thumb, alt: "", loading: "lazy" })
      : span("emoji-big", t.emoji);
    const b = makeChoice($("toys"), t.id, [
      face, span("name", t.name), span("small", t.about),
      span("name", t.orderable ? money(t.price) : "Coming soon!"),
    ], () => {
      pick.toyId = t.id;
      showColorsFor(t);
      updatePreview();
      $("to-checkout").disabled = false;
    });
    if (!t.orderable) b.disabled = true; // no 3D model to print from yet
  }
}

// ---------- steps ----------

$("code-form").onsubmit = async (e) => {
  e.preventDefault();
  const code = $("code-input").value;
  const { data } = await api("/api/class-code", { method: "POST", body: { classCode: code } });
  if (data.ok) {
    classCode = code;
    sessionStorage.setItem("classCode", code);
    $("code-error").textContent = "";
    show("step-pick");
  } else {
    $("code-error").textContent = "Hmm, that's not the code. Ask Han!";
  }
};

$("to-checkout").onclick = () => {
  const toy = pickedToy();
  const words = colorWords(toy);
  const lines = typeof words === "string"
    ? [span("", `${toy.emoji} ${toy.name} in ${words}`)]
    : [span("", `${toy.emoji} ${toy.name}`), ...words.map((w) => span("summary-color", w))];
  $("summary").replaceChildren(
    ...lines.flatMap((l) => [l, document.createElement("br")]),
    span("", `Price: ${money(toy.price)} in pretend coins`),
  );
  $("pay-error").textContent = "";
  show("step-pay");
};

$("back-to-pick").onclick = () => show("step-pick");

$("pay").onclick = async () => {
  $("pay").disabled = true;
  const { ok, data } = await api("/api/orders", {
    method: "POST",
    body: { classCode, toyId: pick.toyId, colors: pick.colors, pretendPaid: true },
  });
  $("pay").disabled = false;
  if (!ok) {
    $("pay-error").textContent = data.error || "Something went wrong. Try again!";
    if (String(data.error || "").includes("class code")) {
      sessionStorage.removeItem("classCode");
      show("step-code");
    }
    return;
  }
  const o = data.order;
  remember(o.code);
  $("done-code").textContent = o.code;
  $("done-text").textContent = `${o.toy} in ${o.color}.`;
  const toy = pickedToy();
  const colors = pickedColors(toy);
  document.dispatchEvent(new CustomEvent("order-done", {
    detail: {
      model: toy.model, hexes: colors.map((c) => c.hex), label: `${o.code} · ${toy.name} · ${colors.map((c) => c.name).join(", ")}`,
      picture: toy.pictures ? `${toy.pictures}-${colors[0].id}.png` : null,
    },
  }));
  show("step-done");
  renderMyOrders();
};

$("another").onclick = () => show("step-pick");

// ---------- order status ----------

function remember(code) {
  const mine = JSON.parse(localStorage.getItem("myOrders") || "[]");
  if (!mine.includes(code)) mine.unshift(code);
  localStorage.setItem("myOrders", JSON.stringify(mine.slice(0, 10)));
}

function statusLine(o) {
  const p = document.createElement("p");
  p.className = "status-line";
  const pill = span("pill " + o.status, STATUS_WORDS[o.status] || o.status);
  p.append(span("", `${o.code}: ${o.toy} (${o.color}) `), pill);
  return p;
}

$("check-form").onsubmit = async (e) => {
  e.preventDefault();
  const code = $("check-input").value.trim().toUpperCase();
  const { ok, data } = await api("/api/orders/" + encodeURIComponent(code));
  $("check-result").replaceChildren(ok ? statusLine(data.order) : span("error", data.error || "Not found"));
};

async function renderMyOrders() {
  const mine = JSON.parse(localStorage.getItem("myOrders") || "[]");
  const box = $("my-orders");
  box.replaceChildren();
  if (!mine.length) return;
  const h = document.createElement("h3");
  h.textContent = "My orders on this device";
  box.append(h);
  for (const code of mine) {
    const { ok, data } = await api("/api/orders/" + code);
    if (ok) box.append(statusLine(data.order));
  }
}

// ---------- start ----------

(async () => {
  const { ok, data } = await api("/api/catalog");
  if (!ok || !data.shopOpen) return show("closed");
  catalog = data;
  buildPickers();
  show(classCode ? "step-pick" : "step-code");
  renderMyOrders();
})();
