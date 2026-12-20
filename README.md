# han-site

Han's personal website and 3D print shop, live at **[hanbdai.com](https://hanbdai.com)**.

It runs entirely on Cloudflare's **free plan**: static pages are served from Workers static assets, a small Worker handles the shop's API, and orders are stored in a D1 database.

## What's here

| Page | What it does |
| --- | --- |
| `/` | Han's homepage |
| `/shop` | Classmates order a 3D printed toy |
| `/admin` | Grown-up page to approve orders and see tonight's print batch (password protected) |

### How an order works

1. A classmate enters the **class code** (Han shares it in person).
2. They pick a toy and see it as a **3D model they can spin**, shown in the color they pick (only colors that toy comes in and that are in stock), with its real size. After ordering they get an order code (no names). Everything is picked from preset lists, so **no names, emails, or other personal info are collected**.
3. They check out with **pretend coins**. No real money changes hands yet.
4. They get a 5-character **order code** and a **picture** of exactly what they ordered.
   Toys without a 3D model yet show as "Coming soon!" and can't be ordered.
5. A parent **approves or declines** the order at `/admin`. Nothing is ever printed automatically.
6. Approving an order saves its **order picture** (the 3D model drawn in the ordered color).
7. Approved orders join a queue. The first `NIGHTLY_PRINT_LIMIT` of them make up **tonight's print batch**, shown at `/admin` as **print tickets**.
8. At the printer, a grown-up downloads the order's **print package**, prints from Bambu Studio, then marks the order **printing** and **printed**.

Order statuses: `requested` → `approved` → `printing` → `printed` → `delivered` (or `declined`).

### Printing on the Bambu Lab X2D

Printing is done by a person, on purpose: the printer is never started by the website.

When an order is placed, everything needed to print it is **frozen into the order** (its "print spec"):
the 3D model, the print file, the color, material and AMS slot, and the Bambu Studio settings.
Later menu changes don't change what an existing order needs.

Each print ticket at `/admin` shows the order picture and all of that, plus a
**📦 Download print package** button that saves one `.zip` with:

| File | What it is |
| --- | --- |
| `CODE-print-ticket.txt` | Toy, color, filament and AMS slot, Bambu Studio settings, estimate, and step-by-step instructions |
| `CODE-picture.png` | What the finished toy should look like |
| `CODE-toy.stl` | The 3D model |
| `CODE-toy.gcode.3mf` | The sliced print file, if the toy has been sliced (otherwise the ticket says to slice the model with the listed settings) |
| `CODE-order.json` | The same details, for computers |

**Checked on the X2D:** `npm run check-x2d` slices every toy with Bambu Studio's own
"Bambu Lab X2D 0.4 nozzle" profile (Bambu Studio must be installed: `brew install --cask bambu-studio`)
and prints each one's time and grams; the shop's `printMinutes` and `grams` come from it.
It also re-makes the ready-to-print projects for the multi-color figures
(`public/print-files/dragon3d-x2d.gcode.3mf`, `deer3d-x2d.gcode.3mf`): 0.16 mm layers, tree supports,
prime tower, colors already on filaments 1/2 (and 3). Open one in Bambu Studio, map filament 1 to the
ordered color, Print (if a remake ever pushes the dragon's sliced file over the site's 25 MiB limit, the script makes an unsliced project instead and says so).

**Multi-color figures**: the Real Deer (`npm run figures`, `scripts/design-figures.mjs`) is sculpted in 3D and
split into color parts; the Pearl Dragon is AI-generated (`scripts/ai-figure/`, below). Their shop model is a colored STL: faces in the kid's picked color are stored as magenta and
painted at view time (their green value can hold a baked soft shadow); the detail colors are fixed.

The X2D can't clear its own bed, so the default is **one print job per night**.

### Safety and limits

- Built for a 9-year-old and his classmates: no ads, no tracking, no free-text fields, no public list of who ordered what.
- The class code keeps random visitors from ordering.
- `DAILY_ORDER_LIMIT` caps new orders per day, so the print queue can't run away.
- The admin page uses HTTP Basic auth against the `ADMIN_PASSWORD` secret, compared in constant time.
- Kids never upload anything. Order pictures are drawn by the grown-up's browser on approval, and the server only accepts real PNG/WebP/JPEG images under 1 MB from the admin page.
- Sliced print files in `public/print-files/` are only served to the admin (the Worker checks the password first).

## Project layout

```
public/              Static files served as-is (homepage, shop page, styles, scripts)
  index.html           Homepage
  shop.html/.js/.css   Shop front end
  preview.js           3D toy preview (three.js)
  render-toy.js        Draws a toy model in a color: shared by the preview and order pictures
  print-files/         ✏️ Sliced X2D print files (.gcode.3mf). Grown-ups only: /print-files/* needs the admin password
  models/              ✏️ 3D models (.stl) shown in the shop and used for slicing
  vendor/              three.js, copied in by `npm run vendor` (MIT license; no outside servers)
  404.html             "Aliens took this page"
src/
  index.js             Worker: /api/* and /admin
  catalog.js           ✏️ The shop menu: toys, prices, print files, filament colors and stock
  admin.html           Grown-up desk (bundled into the Worker, never public)
migrations/          D1 database schema
scripts/design-figures.mjs  Sculpts the Real Deer (`npm run figures`)
scripts/ai-figure/       Carves an AI-generated base shape into the 2-color Pearl Dragon
scripts/x2d/             Slices them with the X2D profile (`npm run check-x2d`)
wrangler.jsonc       Cloudflare config: domain, database, settings
```

## Development

Requirements: Node.js 20+ and a Cloudflare account with access to the `han-site` Worker.

> **Note:** Wrangler is pinned to `4.86.0` because newer versions need Node 22.
> If you upgrade Node to 22+, you can upgrade Wrangler and raise `compatibility_date` in `wrangler.jsonc`.

```bash
npm install
cp .dev.vars.example .dev.vars                     # local-only test secrets
npx wrangler d1 migrations apply han-shop --local  # set up the local database
npm run dev                                        # http://localhost:8787
```

Locally, the class code and admin password are whatever you put in `.dev.vars`.

## Deploying

```bash
npx wrangler login                                  # once per computer
npx wrangler d1 migrations apply han-shop --remote  # only when migrations/ changes
npm run deploy
```

## Settings

Plain settings live in `vars` in `wrangler.jsonc`:

| Name | Default | Meaning |
| --- | --- | --- |
| `TIMEZONE` | `America/New_York` | When "today" starts for the daily limit |
| `DAILY_ORDER_LIMIT` | `10` | Max new orders per day |
| `NIGHTLY_PRINT_LIMIT` | `1` | Print jobs per night (the X2D can't clear its own bed) |

Secrets are stored in Cloudflare, **never in this repo**:

| Secret | Meaning |
| --- | --- |
| `CLASS_CODE` | Code classmates need to order. If unset, the shop shows as closed. |
| `ADMIN_PASSWORD` | Password for `/admin` |

To set or change one: `npx wrangler secret put CLASS_CODE` (it asks for the value).

These files are git-ignored and must never be committed: `.dev.vars`, `.env*`, `shop-secrets.txt`.

## Changing the shop menu

Edit `src/catalog.js`, then `npm run deploy`. Don't change a toy's `id` after people have ordered it. Prices are in cents (`200` = $2.00).

- **New toy**: put its 3D model in `public/models/` (STL, in millimeters) and add the toy with its `model`, `printMinutes`, `grams`, `colors`, and any `settings` that differ from `PRINT_DEFAULTS`. It can be ordered as soon as it has a model.
- **Sliced it?** Save the print file in `public/print-files/` and set the toy's `file`. New orders then include it in their print package.
- **Where models come from**: Han can design them (e.g. in Tinkercad, free) or download them. Many downloaded models (e.g. from MakerWorld or Printables) don't allow selling prints. Check the license says commercial use is OK before charging for one.
- Model files in `public/models/` can be downloaded by anyone who visits the site.
- **The shop has three toys**: the Flapping Dragon kit and the multi-color Pearl Dragon (a Chinese dragon display piece) and Real Deer figures. (Earlier toys, like the flexi animals and Benchy, were removed in December 2026; they're in git history.)
- **Real Deer** is sculpted in `scripts/design-figures.mjs`. While designing, `CROP=x0,y0,z0,x1,y1,z1` also writes a close-up model (`models/<id>-crop.stl`) to render with `PREVIEW=crop MODEL=/models/<id>-crop.stl`. `npm run figures` writes its `.3mf` into `incoming/` and `public/print-files/` plus the colored shop model in `public/models/`.
- **Pearl Dragon (shop id `dragon3d`)** starts from generative AI and is then carved by our own scripts. The AI runs on free Hugging Face demo pages with a Hugging Face read token (saved in `~/.cache/huggingface/token`, never in this repo); free accounts get only a few minutes of GPU a day. The steps, all in `scripts/ai-figure/` (Python: `uv venv` then `uv pip install gradio_client trimesh pillow numpy scipy networkx manifold3d open3d PyMaxflow`; run them in one work folder, they pass files to each other):
  1. `kimg.py cloud-dragon-prompt.txt concept 3 black-forest-labs/FLUX.1-Krea-dev`: the concept picture. Big head, thick body, big claws: small features come out mushy in 3D.
  2. `hy21.py concept-3.png shape 512 tencent/Hunyuan3D-2.1 shape_generation`: the base shape. It has the right anatomy but a smooth body and blank eyes.
  3. `a_clean.py shape-0.glb base0.npz`: stand it up, cut off the floor slab the AI adds, scale to 150 mm. `a2_eyes.py`: sculpt eyeballs with drilled pupils into the sockets (positions are in the file).
  4. `b_medial.py` (how thick the model is everywhere, and its inner skeleton) and `c_spine.py` (the body's center curve, traced from a rough side-view path in the file; check `spine.png`).
  5. `PEARL=x,y,z,r d_scales.py`: carve overlapping carp scales that follow the spine and grow with the body's thickness, plus pebbled skin on the legs and tail.
  6. `PEARL=x,y,z,r LAM=2 e_colors.py`: the two colors, from geometry: gold for the base, pearl, eyes, antlers, whiskers, tail flames and talon tips; a graph cut puts each border in the nearest crease.
  7. `f1_remove.py`: take out what the AI got wrong. Ours had a fifth leg (removed by keeping only what the mirrored left side also has), a stray lump under the chest, a one-sided curly whisker that looked like a tongue, and a lumpy cloud mound for a base.
  8. `f2_build.py`: add the designed parts: a round stand with a raised key-fret band, a fourth toe on each front foot (so all four feet match), a gold claw on every toe, and a straight tongue. Check the result from every side: count legs and toes.
  9. `write3mf.py final2.npz incoming/dragon3d.3mf "Pearl Dragon"` (gold painted on the triangles, the way Bambu Studio paints), then `decimate.py final2.npz prev.npz 225000` and `writestl.py prev.npz public/models/dragon3d.stl F5B82E` (the shop model, with soft shadows baked in so the carving shows).
  The AI-made model files aren't committed (`incoming/`, and `public/models/dragon3d.stl` is git-ignored): keep the copies in `incoming/ai-dragon/`, since they can't be re-made exactly.
- **Flapping Dragon** is a crank-powered automaton kit (19 printed parts, filament pins). Its mechanism is designed and motion-checked with [cadsmith](https://github.com/JonFermin/cadsmith) (MIT), a build123d CAD skill for Claude Code, kept outside this repo in `../tools/cadsmith`: copy `scripts/automaton/dragon_automaton.py` to its `output/` folder and run `uv run mech run output/dragon_automaton.py -p frames=361`, then copy `output/dragon_automaton.mech/` to `incoming/automaton/mech/`. `npm run automaton` sculpts the body, head and wings around that mechanism (cutting away everywhere a moving part passes, then re-checking a whole turn for collisions), and writes the shop model and the three print plates into `incoming/automaton/`. The assembly steps are in `src/catalog.js` and on the print ticket.
- `npm run check-x2d` slices all of them for the X2D and makes the ready-to-print projects in `public/print-files/` (`ONLY=automaton` for just the kit). Run the design scripts and then this before deploying from a fresh checkout, because `incoming/` and `public/print-files/` aren't committed.
- **Card pictures**: `npm run pictures` makes a small picture for every toy's card, and big per-color pictures for toys with `pictures: true`.
- **Spool ran out**: set that color's `inStock` to `false`. It disappears from the shop.
- **Loaded a spool in the AMS**: set that color's `amsSlot` (e.g. `"A1"`) so print tickets say where it is.

## Roadmap

- [ ] Real ordering and payment (replacing pretend coins)
- [ ] Print a Pearl Dragon and Real Deer and check the result
- [ ] Real photos of finished prints next to the 3D preview
- [ ] Maybe later: automatic printing (would need the X2D in LAN Only + Developer Mode, e.g. with Bambuddy)
