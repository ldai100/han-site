import sys, numpy as np, zipfile, io
d = np.load(sys.argv[1]); V, F, L = d["V"], d["F"], d["L"]; out = sys.argv[2]; title = sys.argv[3]
V = V - [(V[:,0].min()+V[:,0].max())/2 - 128, (V[:,1].min()+V[:,1].max())/2 - 128, V[:,2].min()]
PC = ['', ' paint_color="8"', ' paint_color="0C"', ' paint_color="1C"']   # label 0 = the object's own filament, 1..3 = filaments 2..4 (Bambu Studio's paint codes)
b = io.StringIO()
b.write('<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">')
b.write(f'<metadata name="Title">{title}</metadata><resources><object id="1" name="{title}" type="model"><mesh><vertices>')
b.write("".join(f'<vertex x="{x:.4f}" y="{y:.4f}" z="{z:.4f}"/>' for x, y, z in V))
b.write("</vertices><triangles>")
b.write("".join(f'<triangle v1="{a}" v2="{c}" v3="{e}"' + PC[int(l)] + "/>" for (a, c, e), l in zip(F, L)))
b.write('</triangles></mesh></object></resources><build><item objectid="1"/></build></model>')
cfg = f'<?xml version="1.0" encoding="UTF-8"?>\n<config>\n  <object id="1">\n    <metadata key="name" value="{title}"/>\n    <metadata key="extruder" value="1"/>\n  </object>\n</config>'
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="text/xml"/></Types>')
    z.writestr("_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
    z.writestr("3D/3dmodel.model", b.getvalue())
    z.writestr("Metadata/model_settings.config", cfg)
print(out)
