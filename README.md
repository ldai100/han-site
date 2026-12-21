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
2. They pick a toy and see it as a **3D model they can spin**, with **a color to pick for every part of the toy** (each part is one filament in the print; the choices are the filament spools in stock) and the model repainted as they pick, with its real size. After ordering they get an order code (no names). Everything is picked from preset lists, so **no names, emails, or other personal info are collected**.
3. They check out with **pretend coins**. No real money changes hands yet.
4. They get a 5-character **order code** and a **picture** of exactly what they ordered.
   Toys without a 3D model yet show as "Coming soon!" and can't be ordered.
5. A parent **approves or declines** the order at `/admin`. Nothing is ever printed automatically.
6. Approving an order saves its **order picture** (the 3D model drawn in the ordered colors).
7. Approved orders join a queue. The first `NIGHTLY_PRINT_LIMIT` of them make up **tonight's print batch**, shown at `/admin` as **print tickets**.
8. At the printer, a grown-up downloads the order's **print package**, prints from Bambu Studio, then marks the order **printing** and **printed**.

Order statuses: `requested` → `approved` → `printing` → `printed` → `delivered` (or `declined`).

### Printing on the Bambu Lab X2D

Printing is done by a person, on purpose: the printer is never started by the website.

When an order is placed, everything needed to print it is **frozen into the order** (its "print spec"):
the 3D model, the print file, the color, material and AMS slot for every filament of every print file, and the Bambu Studio settings.
Later menu changes don't change what an existing order needs.

Each print ticket at `/admin` shows the order picture and all of that, plus a
**📦 Download print package** button that saves one `.zip` with:

| File | What it is |
| --- | --- |
| `CODE-print-ticket.txt` | Toy, the color and AMS slot for each filament of each print file, Bambu Studio settings, estimate, and step-by-step instructions |
| `CODE-picture.png` | What the finished toy should look like |
| `CODE-toy.stl` | The 3D model |
| `CODE-toy.gcode.3mf` | The sliced print file, if the toy has been sliced (otherwise the ticket says to slice the model with the listed settings) |
| `CODE-order.json` | The same details, for computers |

**Checked on the X2D:** `npm run check-x2d` slices every toy with Bambu Studio's own
"Bambu Lab X2D 0.4 nozzle" profile (Bambu Studio must be installed: `brew install --cask bambu-studio`)
and prints each one's time and grams; the shop's `printMinutes` and `grams` come from it.
It also re-makes the ready-to-print projects for the multi-color figures
(`public/print-files/dragon3d-x2d.gcode.3mf`, `deer3d-x2d.gcode.3mf`): tree supports, prime tower,
colors already on filaments 1/2 (and 3, 4); 0.16 mm layers for the deer, 0.2 mm for the tall dragon.
Open one in Bambu Studio, map its filaments to the ordered colors on the ticket, Print.
One site file can be 25 MiB at most, and the dragon's sliced file is bigger: the script stores it in pieces
(`dragon3d-x2d.gcode.3mf.part1`, `.part2`) and the Worker sends them as one download (`joinedPrintFile` in `src/index.js`).

**Multi-color figures**: the Real Deer (`npm run figures`, `scripts/design-figures.mjs`) is sculpted in 3D and
split into color parts; the Cloud Dragon is built in code with an AI-generated head (`scripts/ai-figure/`, below). Their shop model is an STL whose face "colors" are labels: red = the number of the face's color part (the toy's `parts` in `src/catalog.js`), green = a baked soft shadow;
`public/render-toy.js` paints every part in the color the kid picked.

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
  render-toy.js        Draws a toy model with each part in its color: shared by the preview and order pictures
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
scripts/ai-figure/       Builds the 4-color Cloud Dragon (body in code, AI-generated head)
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

- **New toy**: put its 3D model in `public/models/` (STL, in millimeters) and add the toy with its `model`, `printMinutes`, `grams`, `parts` (one per filament: the kid picks a color for each), and any `settings` that differ from `PRINT_DEFAULTS`. It can be ordered as soon as it has a model.
- **Sliced it?** Save the print file in `public/print-files/` and set the toy's `file`. New orders then include it in their print package.
- **Where models come from**: Han can design them (e.g. in Tinkercad, free) or download them. Many downloaded models (e.g. from MakerWorld or Printables) don't allow selling prints. Check the license says commercial use is OK before charging for one.
- Model files in `public/models/` can be downloaded by anyone who visits the site.
- **The shop has four toys**: the Flapping Dragon kit, the multi-color Cloud Dragon and Tidekeeper Dragon (Chinese dragon display pieces) and the Real Deer figure. (Earlier toys, like the flexi animals and Benchy, were removed in December 2026; they're in git history.)
- **Real Deer** is sculpted in `scripts/design-figures.mjs`. While designing, `CROP=x0,y0,z0,x1,y1,z1` also writes a close-up model (`models/<id>-crop.stl`) to render with `PREVIEW=crop MODEL=/models/<id>-crop.stl`. `npm run figures` writes its `.3mf` into `incoming/` and `public/print-files/` plus the colored shop model in `public/models/`.
- **Cloud Dragon (shop id `dragon3d`)** is built in code, except the head, which starts from generative AI. Everything is in `scripts/ai-figure/` (Python: `uv venv` then `uv pip install gradio_client trimesh pillow numpy scipy manifold3d open3d`; run the steps in one work folder, they pass files to each other). The AI runs on free Hugging Face demo pages with a Hugging Face read token (saved in `~/.cache/huggingface/token`, never in this repo); free accounts get only a few minutes of GPU a day, enough for one picture and one shape.
  1. `kimg.py cloud-dragon-head-prompt.txt c3 17 black-forest-labs/FLUX.1-Krea-dev`: a concept picture of the head only (side view, thick forms).
  2. `hy21.py c3-17.png hd17 512 tencent/Hunyuan3D-2.1 shape_generation`: the head's 3D shape. `g2_bust.py hd17-0.glb` makes it watertight, and `neckprof.py` measures the outline of its neck.
  3. `g2_body.py`: the body swept along a hand-placed spine (two coils, then up to the head) with carved scales and belly plates; it flares at the top to match the head's neck. Also the flame crest, four scaled legs with talons, the tail's flame fan, the cloud pillar with carved curls, and the round base with a key-fret band.
  4. `g2_head.py`: trims the AI neck, removes its hair-thin whiskers and adds sturdy ones, thickens the antlers, and gives each region its color (the regions are drawn as side-view outlines in the file; check them in a render after any change).
  5. `g2_asm.py`: joins head and body, simplifies the mesh by 0.02 mm, and writes the print parts (`g3p.npz`) and one labeled skin (`g3u.npz`).
  6. `write3mf_parts.py g3p.npz incoming/dragon3d.3mf "Coiling Dragon"` (each color piece is its own part on its own filament; the belly and the head's colors are painted on), then `decimate.py g3u.npz prev.npz 250000` and `writestl.py prev.npz public/models/dragon3d.stl` (the shop model, with soft shadows baked in).
  **Colors and print time.** The X2D prints two colors per layer for free (one per nozzle); a third color in the same layer makes the AMS swap filament on that layer (about two minutes and some purge each time). So gold is only in the base and the head, cream only in between (`g2_asm.py` checks this and prints "CREAM ABOVE THE SWITCH" if a change breaks it), and dark only in the pupils. The first version mixed cream into the head and took 28 h; this layout takes 18 h.
  The AI-made model files aren't committed (`incoming/`, and `public/models/dragon3d.stl` is git-ignored): keep the copies in `incoming/ai-dragon/` (`head17.glb`, `g3p.npz`, `g3u.npz`), since they can't be re-made exactly. The older Pearl Dragon (an all-AI statue, replaced in December 2026) used the `a_` to `f2_` scripts in the same folder; its files are in `incoming/ai-dragon/pearl-dragon3d.*`.
- **Tidekeeper Dragon** is a Bambu Studio project of our own, painted in 4 filaments (kept in `incoming/tidekeeper/tidekeeper.3mf`, not in git). `ONLY=tidekeeper npm run check-x2d` slices it exactly as saved and stores the sliced file (in pieces, it is over 25 MiB) and the project in `public/print-files/`. Its shop model: `painted3mf.py incoming/tidekeeper/tidekeeper.3mf full.npz` (in `scripts/project-toy/`), then `decimate.py full.npz prev.npz 260000 2.0` and `writestl.py prev.npz public/models/tidekeeper.stl`. As saved it takes about 43 hours and 592 g (240 g in the dragon): ivory is on the second nozzle from the external spool, and the other three colors share the first nozzle and are in almost every layer (about 870 filament swaps). With all four colors on one nozzle it took 49 hours and 725 g.
- **Flapping Dragon** is a crank-powered automaton kit (19 printed parts, filament pins). Its mechanism is designed and motion-checked with [cadsmith](https://github.com/JonFermin/cadsmith) (MIT), a build123d CAD skill for Claude Code, kept outside this repo in `../tools/cadsmith`: copy `scripts/automaton/dragon_automaton.py` to its `output/` folder and run `uv run mech run output/dragon_automaton.py -p frames=361`, then copy `output/dragon_automaton.mech/` to `incoming/automaton/mech/`. `npm run automaton` sculpts the body, head and wings around that mechanism (cutting away everywhere a moving part passes, then re-checking a whole turn for collisions), and writes the shop model and the three print plates into `incoming/automaton/`. The assembly steps are in `src/catalog.js` and on the print ticket.
- `npm run check-x2d` slices all of them for the X2D and makes the ready-to-print projects in `public/print-files/` (`ONLY=automaton` for just the kit). Run the design scripts and then this before deploying from a fresh checkout, because `incoming/` and `public/print-files/` aren't committed.
- **Card pictures**: `npm run pictures` makes a small picture for every toy's card, and big per-color pictures for toys with `pictures: true`.
- **Colors**: every toy has `parts`, one per filament of its print file, each with its usual color. Kids pick any in-stock color from `COLORS` for each part. The order keeps the pick for every part, and for every print file which color goes on filament 1, 2, … (`jobs` in the order's print spec and in `CODE-order.json`). Once the colors' `amsSlot`s are set, the ticket also shows each file's AMS mapping (tray numbers, A1 = 0), which is what a program needs to send the job to a Bambu printer. Nothing is sent to the printer yet: a grown-up still opens the file and presses Print.
- **Spool ran out**: set that color's `inStock` to `false`. It disappears from the shop.
- **Loaded a spool in the AMS**: set that color's `amsSlot` (e.g. `"A1"`) so print tickets say where it is and can give the AMS mapping for each print file.

## Roadmap

- [ ] Real ordering and payment (replacing pretend coins)
- [ ] Print a Cloud Dragon and Real Deer and check the result
- [ ] Real photos of finished prints next to the 3D preview
- [ ] Maybe later: automatic printing (would need the X2D in LAN Only + Developer Mode, e.g. with Bambuddy)
