# Print files

Sliced print files for each toy in the shop, ready to send to the Bambu Lab X2D.

How to add one:
1. Open the toy's 3D model (from `public/models/`, e.g. `star.stl`) in Bambu Studio and pick the **X2D** as the printer.
2. Slice it, then **File → Export → Export plate sliced file**. Save it here, e.g. `dino.gcode.3mf`.
3. In `src/catalog.js`, set that toy's `file` to the file name, and copy the **print time** and **grams** Bambu Studio shows into `printMinutes` and `grams`.
4. `npm run deploy`

These files are never put on the website; they stay on this computer (and in the git repo).
At print time, the admin page's print ticket says which file to open.
