# Print files

Sliced print files for each toy in the shop, ready to send to the Bambu Lab X2D.

How to add one:
1. `npm run check-x2d` makes the figures' ready-to-print X2D projects here automatically. For a new toy: open its `.3mf` in Bambu Studio and pick the **X2D** as the printer.
2. Use the settings from `PRINT_DEFAULTS` and the toy's `settings` in `src/catalog.js`.
3. Slice it, then **File → Export → Export plate sliced file**. Save it here, e.g. `<toy>-x2d.gcode.3mf`.
4. In `src/catalog.js`, set that toy's `file` to the file name, and copy the **print time** and **grams** Bambu Studio shows into `printMinutes` and `grams`.
5. `npm run deploy`

This folder is on the website but **only the grown-up admin can download from it**
(the server asks for the admin password first). New orders for the toy include the file
in their print package.

A file bigger than 25 MiB (the Cloud Dragon, the Tidekeeper Dragon) is stored here in pieces (`name.part1`, `name.part2`);
the site joins them, so the download link is still just `name`.
