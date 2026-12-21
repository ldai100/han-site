// Renders a small card picture for every toy, plus big pictures (one per color) for toys whose 3D models must stay private
// (MakerWorld licenses don't allow sharing the model files, but pictures are fine).
//
// Run: npm run pictures
// Reads each toy with `pictures: true` in src/catalog.js, loads its model from public/<model>,
// and writes public/toy-pictures/<toy>-<color>.png. Needs Google Chrome installed.
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import { join, extname } from "node:path";
import { tmpdir } from "node:os";
import { TOYS, COLORS, defaultColor, colorsForPart } from "../src/catalog.js";

const ROOT = new URL("../public/", import.meta.url).pathname;
const OUT = join(ROOT, "toy-pictures");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const TYPES = { ".js": "text/javascript", ".html": "text/html", ".stl": "model/stl" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PAGE = `<!DOCTYPE html><html><head>
<script type="importmap">{ "imports": { "three": "/vendor/three.module.min.js" } }</script>
<script type="module">
  import { renderToyPicture } from "/render-toy.js";
  window.renderOne = async (model, hexes, size, view) => {
    const blob = await renderToyPicture(model, hexes, { size, view });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = ""; for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  };
  window.ready = true;
</script></head><body></body></html>`;

// Tiny local web server for public/ (no password: this only runs on this computer).
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (path === "/render.html") return res.end(PAGE);
  try {
    const body = await readFile(join(ROOT, path.replace(/\.\.+/g, "")));
    res.writeHead(200, { "content-type": TYPES[extname(path)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${join(tmpdir(), "han-render-" + port)}`,
  "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-first-run", "about:blank"], { stdio: "ignore" });
try {
  let tab;
  for (let i = 0; i < 40 && !tab; i++) {
    try { tab = await (await fetch(`http://127.0.0.1:${port}/json/new?${base}/render.html`, { method: "PUT" })).json(); } catch { await sleep(250); }
  }
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const waiting = new Map();
  ws.onmessage = (m) => { const msg = JSON.parse(m.data); if (waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); } };
  const run = (expression) => new Promise((r) => { const i = ++id; waiting.set(i, r); ws.send(JSON.stringify({ id: i, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } })); });
  for (let i = 0; i < 40 && !(await run("window.ready === true")).result?.result?.value; i++) await sleep(250);

  await mkdir(OUT, { recursive: true });
  // A toy is drawn with every part in its usual color; `colorId` changes part 1 (the main color).
  const render = async (toy, colorId, size, name, view) => {
    const hexes = toy.parts.map((p, i) => (i === 0 && colorId ? COLORS.find((c) => c.id === colorId) : defaultColor(p)).hex);
    const r = await run(`renderOne(${JSON.stringify(toy.display || toy.model)}, ${JSON.stringify(hexes)}, ${size}, ${JSON.stringify(view || toy.view || null)} || undefined)`);
    const b64 = r.result?.result?.value;
    if (!b64) throw new Error(`Couldn't render ${toy.id}: ${JSON.stringify(r.result?.exceptionDetails?.exception?.description || r)}`);
    await writeFile(join(OUT, name), Buffer.from(b64, "base64"));
    console.log(`toy-pictures/${name}`);
  };
  if (process.env.PREVIEW) { // PREVIEW=<toy id>: one big picture, for checking a new design
    const toy = process.env.MODEL ? { id: process.env.PREVIEW, model: process.env.MODEL, parts: [{ id: "main", name: "Color", color: "red" }] } : TOYS.find((t) => t.id === process.env.PREVIEW);
    const views = process.env.VIEWS ? process.env.VIEWS.split(";").map((v) => v.split(",").map(Number)) : [undefined];
    for (const [i, v] of views.entries()) await render(toy, process.env.COLOR || null, 1000, `${toy.id}-preview${i || ""}.png`, v);
  }
  else for (const toy of TOYS.filter((t) => t.model)) {
    // Every toy gets a small picture for its card in the toy list.
    await render(toy, null, 240, `${toy.id}-thumb.png`);
    // Toys whose model stays private also get a big picture in every color.
    if (toy.pictures) for (const c of colorsForPart(toy.parts[0])) await render(toy, c.id, 800, `${toy.id}-${c.id}.png`);
  }
  ws.close();
} finally {
  chrome.kill();
  server.close();
}
