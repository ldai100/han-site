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
const pick = { toyId: null, colorId: null, iconId: null };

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

function makeChoice(container, item, key, inner) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "choice";
  b.setAttribute("aria-pressed", "false");
  b.dataset.id = item.id;
  b.append(...inner);
  b.onclick = () => {
    pick[key] = item.id;
    for (const other of container.children) other.setAttribute("aria-pressed", String(other === b));
    if (key === "toyId") showColorsFor(item);
    if (key === "toyId" || key === "colorId") updatePreview();
    $("to-checkout").disabled = !(pick.toyId && pick.colorId && pick.iconId);
  };
  container.append(b);
}

function span(cls, text) {
  const s = document.createElement("span");
  s.className = cls;
  s.textContent = text;
  return s;
}

// Show the picked toy in 3D (preview.js listens for this).
function updatePreview() {
  const toy = catalog.toys.find((t) => t.id === pick.toyId);
  if (!toy) return;
  const color = catalog.colors.find((c) => c.id === pick.colorId);
  $("preview-emoji").textContent = toy.emoji;
  window.lastToyPreview = {
    model: toy.model, hex: color ? color.hex : "#9ca3af",
    pictures: toy.pictures, colorId: color ? color.id : toy.colors[0], credit: toy.credit,
  };
  document.dispatchEvent(new CustomEvent("toy-preview", { detail: window.lastToyPreview }));
}

// Each toy only comes in some colors (whatever filament Han has for it).
function showColorsFor(toy) {
  for (const b of $("colors").children) {
    const ok = toy.colors.includes(b.dataset.id);
    b.hidden = !ok;
    if (!ok && pick.colorId === b.dataset.id) {
      pick.colorId = null;
      b.setAttribute("aria-pressed", "false");
    }
  }
}

function buildPickers() {
  for (const t of catalog.toys) {
    const face = t.pictures && t.colors.length
      ? Object.assign(document.createElement("img"), { className: "toy-thumb", src: `${t.pictures}-${t.colors[0]}.png`, alt: "" })
      : span("emoji-big", t.emoji);
    makeChoice($("toys"), t, "toyId", [
      face, span("name", t.name), span("small", t.about),
      span("name", t.orderable ? money(t.price) : "Coming soon!"),
    ]);
    if (!t.orderable) $("toys").lastChild.disabled = true; // no 3D model to print from yet
  }
  for (const c of catalog.colors) {
    const dot = span("dot", "");
    dot.style.background = c.hex;
    makeChoice($("colors"), c, "colorId", [dot, span("name", c.name)]);
  }
  for (const b of $("colors").children) b.hidden = true; // shown once a toy is picked
  for (const i of catalog.icons) {
    makeChoice($("icons"), i, "iconId", [span("emoji-big", i.emoji), span("name", i.name)]);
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
  const toy = catalog.toys.find((t) => t.id === pick.toyId);
  const color = catalog.colors.find((c) => c.id === pick.colorId);
  const icon = catalog.icons.find((i) => i.id === pick.iconId);
  $("summary").replaceChildren(
    span("", `${toy.emoji} ${toy.name} in ${color.name}`), document.createElement("br"),
    span("", `Pickup animal: ${icon.emoji} ${icon.name}`), document.createElement("br"),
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
    body: { classCode, ...pick, pretendPaid: true },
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
  $("done-text").textContent = `${o.toy} in ${o.color} for the ${o.animal}.`;
  const toy = catalog.toys.find((t) => t.id === pick.toyId);
  const color = catalog.colors.find((c) => c.id === pick.colorId);
  document.dispatchEvent(new CustomEvent("order-done", {
    detail: {
      model: toy.model, hex: color.hex, label: `${o.code} · ${toy.name} · ${color.name}`,
      picture: toy.pictures ? `${toy.pictures}-${color.id}.png` : null,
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
