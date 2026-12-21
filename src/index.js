// Han's shop server. Everything that isn't /api/* or /admin is served straight from ./public.
import { TOYS, COLORS, FILAMENT_CENTS_PER_KG, colorsForPart, defaultColor, hasColors, amsTray, isOrderable, printSpec } from "./catalog.js";
import ADMIN_HTML from "./admin.html";

const STATUSES = ["requested", "approved", "declined", "printing", "printed", "delivered"];
const PICTURE_TYPES = {
  "image/png": [0x89, 0x50, 0x4e, 0x47],
  "image/webp": [0x52, 0x49, 0x46, 0x46], // "RIFF"
  "image/jpeg": [0xff, 0xd8, 0xff],
};
const MAX_PICTURE_BYTES = 1_000_000;
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L mix-ups

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

// A site file can be 25 MiB at most. A bigger print file is stored in pieces (name.part1, name.part2, ...:
// `npm run check-x2d` splits it) and sent here as one download.
async function joinedPrintFile(url, env) {
  const parts = [];
  for (let i = 1; i <= 8; i++) {
    const r = await env.ASSETS.fetch(new Request(new URL(`${url.pathname}.part${i}`, url)));
    if (r.status !== 200) break;
    parts.push(r);
  }
  if (!parts.length) return null;
  const sizes = parts.map((r) => Number(r.headers.get("content-length")));
  const { readable, writable } = sizes.every((n) => n > 0) ? new FixedLengthStream(sizes.reduce((a, b) => a + b, 0)) : new TransformStream();
  (async () => {
    for (const r of parts) await r.body.pipeTo(writable, { preventClose: true });
    await writable.close();
  })().catch(() => writable.abort());
  const name = url.pathname.split("/").pop();
  return new Response(readable, { headers: { "content-type": "application/octet-stream", "content-disposition": `attachment; filename="${name}"` } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    try {
      // ----- grown-up area -----
      if (path === "/admin" || path.startsWith("/api/admin/") || path.startsWith("/print-files/")) {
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
        if (path.startsWith("/print-files/")) {
          let res = await env.ASSETS.fetch(request);
          if (res.status === 404) res = (await joinedPrintFile(url, env)) || res;
          return new Response(res.body, { status: res.status, headers: { ...Object.fromEntries(res.headers), "cache-control": "private, no-store" } });
        }
        if (path === "/api/admin/orders" && method === "GET") return listOrders(env);
        const m = path.match(/^\/api\/admin\/orders\/([A-Z0-9]{5})$/);
        if (m && method === "POST") return setStatus(m[1], request, env);
        const pic = path.match(/^\/api\/admin\/orders\/([A-Z0-9]{5})\/picture$/);
        if (pic && method === "PUT") return savePicture(pic[1], request, env);
        if (pic && method === "GET") return getPicture(pic[1], env);
        return json({ error: "Not found" }, 404);
      }

      // ----- public shop API -----
      if (path === "/api/catalog" && method === "GET") {
        // Only offer toys and colors that can actually be printed right now.
        const toys = TOYS.filter(hasColors).map((t) => ({
          id: t.id, name: t.name, emoji: t.emoji, price: t.price, about: t.about,
          // Licensed models stay private: the shop gets pictures instead of the model file.
          model: t.pictures ? null : t.display || t.model,
          pictures: t.pictures && t.model ? `/toy-pictures/${t.id}` : null,
          thumb: t.model ? `/toy-pictures/${t.id}-thumb.png` : null,
          view: t.view || null,
          credit: t.source && t.source.site
            ? { designer: t.source.designer, site: t.source.site, url: t.source.url, license: t.source.license }
            : t.source ? { designer: t.source.designer } : null,
          orderable: isOrderable(t),
          // One color to pick for each part of the toy; `color` is what it starts as.
          parts: t.parts.map((p) => ({ id: p.id, name: p.name, color: defaultColor(p).id, colors: colorsForPart(p).map((c) => c.id) })),
        }));
        const colors = COLORS.filter((c) => c.inStock).map(({ id, name, hex }) => ({ id, name, hex }));
        return json({ toys, colors, shopOpen: Boolean(env.CLASS_CODE) });
      }
      if (path === "/api/class-code" && method === "POST") {
        const { classCode } = await readJson(request);
        return json({ ok: classCodeMatches(classCode, env) });
      }
      if (path === "/api/orders" && method === "POST") return placeOrder(request, env);
      const m = path.match(/^\/api\/orders\/([A-Za-z0-9]{5})$/);
      if (m && method === "GET") return orderStatus(m[1].toUpperCase(), env);
      const pm = path.match(/^\/api\/orders\/([A-Za-z0-9]{5})\/picture$/);
      if (pm && method === "GET") return getPicture(pm[1].toUpperCase(), env);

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

// The colors of an order, one per part of the toy. Orders from before every part could be picked have one color.
function orderColors(row, spec) {
  if (spec && Array.isArray(spec.colors) && spec.colors.length) {
    return spec.colors.map((c) => ({ part: c.name, color: c.color, hex: c.hex }));
  }
  const c = COLORS.find((x) => x.id === row.color_id);
  return [{ part: null, color: c ? c.name : row.color_id, hex: c ? c.hex : "#999" }];
}

function describe(row, { admin = false } = {}) {
  const toy = TOYS.find((t) => t.id === row.toy_id);
  const color = COLORS.find((c) => c.id === row.color_id);
  let spec = null;
  if (row.print_spec) {
    try { spec = JSON.parse(row.print_spec); } catch {}
  }
  const colors = orderColors(row, spec);
  return {
    code: row.code,
    toy: toy ? `${toy.emoji} ${toy.name}` : row.toy_id,
    color: colors.map((c) => c.color).join(", "),
    colorHex: colors[0].hex,
    colors,
    animal: row.icon_id || null, // older orders had a "pickup animal"; new ones don't
    price: row.price_cents,
    printMinutes: row.print_minutes,
    payment: row.payment,
    status: row.status,
    createdAt: row.created_at,
    approvedAt: row.approved_at,
    hasPicture: Boolean(row.has_picture),
    ...(admin ? printTicket(toy, color) : {}),
    // Orders from before specs existed get one from today's catalog.
    ...(admin ? { spec: spec || (toy && color ? printSpec(toy, toy.parts.map((p, i) => (i ? defaultColor(p) : color))) : null) } : {}),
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
  if (!toy || !hasColors(toy)) return json({ error: "Please pick a toy." }, 400);
  if (!isOrderable(toy)) {
    return json({ error: `The ${toy.name} is coming soon! Pick another toy for now.` }, 400);
  }
  // One color for every part of the toy: { partId: colorId }. A part that isn't picked keeps its usual color.
  const wanted = body.colors && typeof body.colors === "object" ? body.colors : {};
  const picks = [];
  for (const part of toy.parts) {
    const id = wanted[part.id];
    const c = id == null ? defaultColor(part) : colorsForPart(part).find((x) => x.id === id);
    if (!c) return json({ error: `Sorry, that color isn't available for the ${toy.name} right now. Pick another color!` }, 400);
    picks.push(c);
  }
  const color = picks[0];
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
        `INSERT INTO orders (code, toy_id, color_id, icon_id, price_cents, print_minutes, payment, order_day, print_spec)
         VALUES (?, ?, ?, ?, ?, ?, 'pretend', ?, ?)`
      )
        .bind(code, toy.id, color.id, "", toy.price, toy.printMinutes ?? 0, day, JSON.stringify(printSpec(toy, picks)))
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
  const row = await env.DB.prepare(
    `SELECT o.*, (p.code IS NOT NULL) AS has_picture
       FROM orders o LEFT JOIN order_pictures p ON p.code = o.code WHERE o.code = ?`
  ).bind(code).first();
  if (!row) return json({ error: "No order with that code." }, 404);
  return json({ order: describe(row) });
}

// ---------- grown-up area ----------

async function listOrders(env) {
  const { results } = await env.DB.prepare(
    `SELECT o.*, (p.code IS NOT NULL) AS has_picture
       FROM orders o LEFT JOIN order_pictures p ON p.code = o.code
      ORDER BY o.created_at DESC LIMIT 300`
  ).all();
  const { n: todayCount } = await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE order_day = ?")
    .bind(today(env))
    .first();
  return json({
    orders: results.map((r) => describe(r, { admin: true })),
    // What's on the shelf and in the AMS right now (an order's spec is frozen from when it was placed).
    spools: COLORS.map((c) => ({ id: c.id, name: c.name, hex: c.hex, material: c.material, inStock: c.inStock, amsSlot: c.amsSlot, tray: amsTray(c.amsSlot) })),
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

// ---------- order pictures ----------

async function savePicture(code, request, env) {
  const mime = (request.headers.get("content-type") || "").split(";")[0].trim();
  const magic = PICTURE_TYPES[mime];
  if (!magic) return json({ error: "Picture must be PNG, WebP, or JPEG." }, 415);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_PICTURE_BYTES) return json({ error: "Picture is empty or too big." }, 413);
  if (!magic.every((b, i) => bytes[i] === b)) return json({ error: "That doesn't look like a real picture." }, 415);
  const order = await env.DB.prepare("SELECT code FROM orders WHERE code = ?").bind(code).first();
  if (!order) return json({ error: "No order with that code." }, 404);
  await env.DB.prepare(
    `INSERT INTO order_pictures (code, mime, data) VALUES (?, ?, ?)
     ON CONFLICT(code) DO UPDATE SET mime = excluded.mime, data = excluded.data,
       created_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')`
  ).bind(code, mime, bytes).run();
  return json({ ok: true, bytes: bytes.length });
}

async function getPicture(code, env) {
  const row = await env.DB.prepare("SELECT mime, data FROM order_pictures WHERE code = ?").bind(code).first();
  if (!row) return json({ error: "No picture yet." }, 404);
  return new Response(new Uint8Array(row.data), {
    headers: { "content-type": row.mime, "cache-control": "private, max-age=300" },
  });
}
