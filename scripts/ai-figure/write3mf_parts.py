# write3mf_parts.py parts.npz out.3mf "Title": one object made of solid colour parts (V0,F0,E0 = filament; optional L0 = paint
# per face on top of that: 0 none, 1..3 = filaments 2..4).  Whole-colour pieces are parts, not paint: Bambu Studio's CLI
# dropped the paint on the plinth of the full-height model.
import sys, numpy as np, zipfile, io
d = np.load(sys.argv[1]); out, title = sys.argv[2], sys.argv[3]
n = len([k for k in d.files if k[0] == "V"]); allV = np.vstack([d[f"V{i}"] for i in range(n)])
sh = np.array([128 - (allV[:, 0].min() + allV[:, 0].max()) / 2, 128 - (allV[:, 1].min() + allV[:, 1].max()) / 2, -allV[:, 2].min()])
PC = ['', ' paint_color="8"', ' paint_color="0C"', ' paint_color="1C"']
b = io.StringIO()
b.write('<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">')
b.write(f'<metadata name="Title">{title}</metadata><resources>')
for i in range(n):
    V, F = d[f"V{i}"] + sh, d[f"F{i}"]; L = d[f"L{i}"] if f"L{i}" in d.files else np.zeros(len(F), int)
    b.write(f'<object id="{i + 1}" name="{title} {i + 1}" type="model"><mesh><vertices>')
    b.write("".join(f'<vertex x="{x:.4f}" y="{y:.4f}" z="{z:.4f}"/>' for x, y, z in V)); b.write("</vertices><triangles>")
    b.write("".join(f'<triangle v1="{a}" v2="{c}" v3="{e}"{PC[int(l)]}/>' for (a, c, e), l in zip(F, L))); b.write("</triangles></mesh></object>")
b.write(f'<object id="{n + 1}" name="{title}" type="model"><components>' + "".join(f'<component objectid="{i + 1}"/>' for i in range(n)) + "</components></object>")
b.write(f'</resources><build><item objectid="{n + 1}"/></build></model>')
cfg = f'<?xml version="1.0" encoding="UTF-8"?>\n<config>\n  <object id="{n + 1}">\n    <metadata key="name" value="{title}"/>\n    <metadata key="extruder" value="1"/>\n'
cfg += "".join(f'    <part id="{i + 1}" subtype="normal_part">\n      <metadata key="name" value="{title} {i + 1}"/>\n      <metadata key="extruder" value="{int(d[f"E{i}"])}"/>\n    </part>\n' for i in range(n)) + "  </object>\n</config>"
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')
    z.writestr("_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
    z.writestr("3D/3dmodel.model", b.getvalue()); z.writestr("Metadata/model_settings.config", cfg)
print(out, n, "parts")
