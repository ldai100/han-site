// Han's shop server. Everything that isn't /api/* or /admin is served straight from ./public.
import { TOYS, COLORS, ICONS, FILAMENT_CENTS_PER_KG, colorsFor } from "./catalog.js";
import ADMIN_HTML from "./admin.html";

const STATUSES = ["requested", "approved", "declined", "printing", "printed", "delivered"];
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L mix-ups

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    try {
      // ----- grown-up area -----
      if (path === "/admin" || path.startsWith("/api/admin/")) {
        if (!(await isGrownUp(request, env))) {
          return new Response("Grown-ups only 🔒", {
            status: 401,
            headers: { "WWW-Authenticate": 'Basic realm="Han Shop Admin", charset="UTF-8"' },
          });
        }
        if (path === "/admin") {
          return new Response(ADMIN_HTML, {
            headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
          });
        }
        if (path === "/api/admin/orders" && method === "GET") return listOrders(env);
        const m = path.match(/^\/api\/admin\/orders\/([A-Z0-9]{5})$/);
        if (m && method === "POST") return setStatus(m[1], request, env);
        return json({ error: "Not found" }, 404);
      }

      // ----- public shop API -----
      if (path === "/api/catalog" && method === "GET") {
        // Only offer toys and colors that can actually be printed right now.
        const toys = TOYS.map((t) => ({
          id: t.id, name: t.name, emoji: t.emoji, price: t.price, about: t.about, model: t.model,
          colors: colorsFor(t).map((c) => c.id),
        })).filter((t) => t.colors.length);
        const colors = COLORS.filter((c) => c.inStock).map(({ id, name, hex }) => ({ id, name, hex }));
        return json({ toys, colors, icons: ICONS, shopOpen: Boolean(env.CLASS_CODE) });
      }
      if (path === "/api/class-code" && method === "POST") {
        const { classCode } = await readJson(request);
        return json({ ok: classCodeMatches(classCode, env) });
      }
      if (path === "/api/orders" && method === "POST") return placeOrder(request, env);
      const m = path.match(/^\/api\/orders\/([A-Za-z0-9]{5})$/);
      if (m && method === "GET") return orderStatus(m[1].toUpperCase(), env);

      if (path.startsWith("/api/")) return json({ error: "Not found" }, 404);
      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(err);
      return json({ error: "Oops, something broke. Try again in a minute." }, 500);
    }
  },
};

// ---------- helpers ----------

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

function classCodeMatches(input, env) {
  if (!env.CLASS_CODE || typeof input !== "string") return false;
  return input.trim().toLowerCase() === env.CLASS_CODE.trim().toLowerCase();
}

function today(env) {
  // YYYY-MM-DD in the family's time zone
  return new Intl.DateTimeFormat("en-CA", { timeZone: env.TIMEZONE || "UTC" }).format(new Date());
}

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

async function isGrownUp(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const header = request.headers.get("Authorization") || "";
  if (!header.startsWith("Basic ")) return false;
  let decoded;
  try {
    decoded = atob(header.slice(6));
  } catch {
    return false;
  }
  const password = decoded.slice(decoded.indexOf(":") + 1);
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(password)),
    crypto.subtle.digest("SHA-256", enc.encode(env.ADMIN_PASSWORD)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

function describe(row, { admin = false } = {}) {
  const toy = TOYS.find((t) => t.id === row.toy_id);
  const color = COLORS.find((c) => c.id === row.color_id);
  const icon = ICONS.find((i) => i.id === row.icon_id);
  return {
    code: row.code,
    toy: toy ? `${toy.emoji} ${toy.name}` : row.toy_id,
    color: color ? color.name : row.color_id,
    colorHex: color ? color.hex : "#999",
    animal: icon ? `${icon.emoji} ${icon.name}` : row.icon_id,
    price: row.price_cents,
    printMinutes: row.print_minutes,
    payment: row.payment,
    status: row.status,
    createdAt: row.created_at,
    approvedAt: row.approved_at,
    ...(admin ? printTicket(toy, color) : {}),
  };
}

// Everything the grown-up needs at the printer for this order.
function printTicket(toy, color) {
  const grams = toy ? toy.grams : null;
  return {
    printFile: toy ? toy.file : null,
    grams,
    material: color ? color.material : null,
    amsSlot: color ? color.amsSlot : null,
    colorInStock: color ? color.inStock : false,
    materialCostCents: grams == null ? null : Math.round((grams / 1000) * FILAMENT_CENTS_PER_KG),
  };
}

// ---------- shop ----------

async function placeOrder(request, env) {
  if (!env.CLASS_CODE) return json({ error: "The shop is closed right now." }, 503);

  const body = await readJson(request);
  if (!classCodeMatches(body.classCode, env)) {
    return json({ error: "That class code isn't right. Ask Han for it!" }, 403);
  }
  const toy = TOYS.find((t) => t.id === body.toyId);
  const color = COLORS.find((c) => c.id === body.colorId);
  const icon = ICONS.find((i) => i.id === body.iconId);
  if (!toy || !color || !icon) return json({ error: "Please pick a toy, a color, and an animal." }, 400);
  if (!colorsFor(toy).includes(color)) {
    return json({ error: `Sorry, the ${toy.name} isn't available in ${color.name} right now. Pick another color!` }, 400);
  }
  if (body.pretendPaid !== true) return json({ error: "Please finish the pretend checkout first." }, 400);

  const day = today(env);
  const limit = Number(env.DAILY_ORDER_LIMIT || 10);
  const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE order_day = ?").bind(day).first();
  if (n >= limit) {
    return json({ error: "Han's shop is full for today! Try again tomorrow. 🌙" }, 429);
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    try {
      await env.DB.prepare(
        `INSERT INTO orders (code, toy_id, color_id, icon_id, price_cents, print_minutes, payment, order_day)
         VALUES (?, ?, ?, ?, ?, ?, 'pretend', ?)`
      )
        .bind(code, toy.id, color.id, icon.id, toy.price, toy.printMinutes, day)
        .run();
      const row = await env.DB.prepare("SELECT * FROM orders WHERE code = ?").bind(code).first();
      return json({ order: describe(row) }, 201);
    } catch (err) {
      if (!String(err).includes("UNIQUE")) throw err; // code collision: try another code
    }
  }
  return json({ error: "Couldn't make an order code. Try again." }, 500);
}

async function orderStatus(code, env) {
  const row = await env.DB.prepare("SELECT * FROM orders WHERE code = ?").bind(code).first();
  if (!row) return json({ error: "No order with that code." }, 404);
  return json({ order: describe(row) });
}

// ---------- grown-up area ----------

async function listOrders(env) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM orders ORDER BY created_at DESC LIMIT 300"
  ).all();
  const { n: todayCount } = await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE order_day = ?")
    .bind(today(env))
    .first();
  return json({
    orders: results.map((r) => describe(r, { admin: true })),
    todayCount,
    dailyLimit: Number(env.DAILY_ORDER_LIMIT || 10),
    nightlyPrintLimit: Number(env.NIGHTLY_PRINT_LIMIT || 1),
  });
}

async function setStatus(code, request, env) {
  const { status } = await readJson(request);
  if (!STATUSES.includes(status)) return json({ error: "Unknown status" }, 400);
  const res = await env.DB.prepare(
    `UPDATE orders
        SET status = ?1,
            approved_at = CASE WHEN ?1 = 'approved' THEN strftime('%Y-%m-%dT%H:%M:%SZ','now') ELSE approved_at END,
            updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
      WHERE code = ?2`
  )
    .bind(status, code)
    .run();
  if (!res.meta.changes) return json({ error: "No order with that code." }, 404);
  return json({ ok: true });
}
