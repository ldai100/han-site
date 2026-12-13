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
2. They pick a toy and see it as a **3D model they can spin**, shown in the color they pick (only colors that toy comes in and that are in stock), with its real size. Then they pick a "pickup animal". Everything is picked from preset lists, so **no names, emails, or other personal info are collected**.
3. They check out with **pretend coins**. No real money changes hands yet.
4. They get a 5-character **order code** to check the order's status later.
5. A parent **approves or declines** the order at `/admin`. Nothing is ever printed automatically.
6. Approved orders join a queue. The first `NIGHTLY_PRINT_LIMIT` of them make up **tonight's print batch**, shown at `/admin` as **print tickets**.
7. At the printer, a grown-up follows the ticket and prints from Bambu Studio, then marks the order **printing** and **printed**.

Order statuses: `requested` → `approved` → `printing` → `printed` → `delivered` (or `declined`).

### Printing on the Bambu Lab X2D

Printing is done by a person, on purpose: the printer is never started by the website.
Each print ticket shows everything needed at the printer:

- **Print file**: the toy's pre-sliced `.gcode.3mf` in `print-files/` (see `print-files/README.md`)
- **Filament**: color, material, and AMS slot (or a warning to load it first)
- **Print time and filament used**, from the slicer, plus the real material cost
- **A checklist**: bed clear, filament loaded, open the file in Bambu Studio → Print → pick the X2D

The X2D can't clear its own bed, so the default is **one print job per night**.

### Safety and limits

- Built for a 9-year-old and his classmates: no ads, no tracking, no free-text fields, no public list of who ordered what.
- The class code keeps random visitors from ordering.
- `DAILY_ORDER_LIMIT` caps new orders per day, so the print queue can't run away.
- The admin page uses HTTP Basic auth against the `ADMIN_PASSWORD` secret, compared in constant time.

## Project layout

```
public/              Static files served as-is (homepage, shop page, styles, scripts)
  index.html           Homepage
  shop.html/.js/.css   Shop front end
  preview.js           3D toy preview (three.js)
  models/              ✏️ 3D models (.stl) shown in the shop and used for slicing
  vendor/              three.js, copied in by `npm run vendor` (MIT license; no outside servers)
  404.html             "Aliens took this page"
src/
  index.js             Worker: /api/* and /admin
  catalog.js           ✏️ The shop menu: toys, prices, print files, filament colors and stock
  admin.html           Grown-up desk (bundled into the Worker, never public)
migrations/          D1 database schema
print-files/         Pre-sliced X2D print files for each toy (never deployed)
scripts/make-models.mjs  Generates the simple starter models (`npm run models`)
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

- **New toy**: put its 3D model in `public/models/` (STL, in millimeters), slice it for the X2D, save the print file in `print-files/`, and add the toy with its `model`, `file`, `printMinutes`, `grams`, and `colors`.
- **Where models come from**: Han can design them (e.g. in Tinkercad, free) or download them. Many downloaded models (e.g. from MakerWorld or Printables) don't allow selling prints. Check the license says commercial use is OK before charging for one.
- Model files in `public/models/` can be downloaded by anyone who visits the site.
- **Spool ran out**: set that color's `inStock` to `false`. It disappears from the shop.
- **Loaded a spool in the AMS**: set that color's `amsSlot` (e.g. `"A1"`) so print tickets say where it is.

## Roadmap

- [ ] Real ordering and payment (replacing pretend coins)
- [ ] 3D models for the Mini Dino, Rocket Ship, and Wiggly Octopus
- [ ] Slice every toy for the X2D and fill in `file`, `printMinutes`, and `grams`
- [ ] Real photos of finished prints next to the 3D preview
- [ ] Maybe later: automatic printing (would need the X2D in LAN Only + Developer Mode, e.g. with Bambuddy)
