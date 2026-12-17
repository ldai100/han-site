# Print files

Sliced print files for each toy in the shop, ready to send to the Bambu Lab X2D.

How to add one:
1. Open the toy's 3D model (from `public/models/`, e.g. `star.stl`) in Bambu Studio and pick the **X2D** as the printer.
2. Use the settings from `PRINT_DEFAULTS` and the toy's `settings` in `src/catalog.js`.
3. Slice it, then **File → Export → Export plate sliced file**. Save it here, e.g. `star.gcode.3mf`.
4. In `src/catalog.js`, set that toy's `file` to the file name, and copy the **print time** and **grams** Bambu Studio shows into `printMinutes` and `grams`.
5. `npm run deploy`

This folder is on the website but **only the grown-up admin can download from it**
(the server asks for the admin password first). New orders for the toy include the file
in their print package.
