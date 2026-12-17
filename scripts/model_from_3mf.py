#!/usr/bin/env python3
"""Pull the 3D shape out of a .3mf (e.g. a Bambu Studio project from MakerWorld) and save it as an .stl.

Usage: python3 scripts/model_from_3mf.py <in.3mf> <out.stl>

Handles Bambu/Production-extension 3MF files, where objects live in separate
3D/Objects/*.model files and are placed by components and build items.
Prints the number of objects and the overall size in millimeters, plus what the file says
about itself (title, designer, license) and, if it was sliced, the print time and filament grams.
"""
import json
import re
import struct
import sys
import xml.etree.ElementTree as ET
import zipfile

CORE = "{http://schemas.microsoft.com/3dmanufacturing/core/2015/02}"
PROD = "{http://schemas.microsoft.com/3dmanufacturing/production/2015/06}"
IDENTITY = (1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0)


def parse_transform(text):
    if not text:
        return IDENTITY
    v = tuple(float(x) for x in text.split())
    return v if len(v) == 12 else IDENTITY


def combine(a, b):
    """Apply transform a, then b (3MF row-vector convention: p' = p * M)."""
    A = [[a[0], a[1], a[2]], [a[3], a[4], a[5]], [a[6], a[7], a[8]], [a[9], a[10], a[11]]]
    B = [[b[0], b[1], b[2]], [b[3], b[4], b[5]], [b[6], b[7], b[8]], [b[9], b[10], b[11]]]
    out = []
    for r in range(3):
        out += [sum(A[r][k] * B[k][c] for k in range(3)) for c in range(3)]
    out += [sum(A[3][k] * B[k][c] for k in range(3)) + B[3][c] for c in range(3)]
    return tuple(out)


def apply(m, p):
    x, y, z = p
    return (x * m[0] + y * m[3] + z * m[6] + m[9],
            x * m[1] + y * m[4] + z * m[7] + m[10],
            x * m[2] + y * m[5] + z * m[8] + m[11])


def main(src, dst):
    z = zipfile.ZipFile(src)
    docs = {}
    for name in z.namelist():
        if name.lower().endswith(".model"):
            docs["/" + name.lstrip("/")] = ET.fromstring(z.read(name))
    root_path = next((p for p in docs if p.lower() == "/3d/3dmodel.model"), None)
    if not root_path:
        sys.exit("No 3D/3dmodel.model inside; is this really a .3mf?")

    def find_object(path, oid):
        for obj in docs[path].iter(CORE + "object"):
            if obj.get("id") == oid:
                return obj
        return None

    triangles = []

    def emit(path, oid, m, depth=0):
        if depth > 10:
            return
        obj = find_object(path, oid)
        if obj is None:
            return
        mesh = obj.find(CORE + "mesh")
        if mesh is not None:
            verts = [(float(v.get("x")), float(v.get("y")), float(v.get("z")))
                     for v in mesh.find(CORE + "vertices").iter(CORE + "vertex")]
            verts = [apply(m, v) for v in verts]
            for t in mesh.find(CORE + "triangles").iter(CORE + "triangle"):
                triangles.append((verts[int(t.get("v1"))], verts[int(t.get("v2"))], verts[int(t.get("v3"))]))
        comps = obj.find(CORE + "components")
        if comps is not None:
            for c in comps.iter(CORE + "component"):
                cpath = c.get(PROD + "path") or path
                emit(cpath, c.get("objectid"), combine(parse_transform(c.get("transform")), m), depth + 1)

    build = docs[root_path].find(CORE + "build")
    items = list(build.iter(CORE + "item")) if build is not None else []
    for it in items:
        if it.get("printable") == "0":
            continue
        emit(it.get(PROD + "path") or root_path, it.get("objectid"), parse_transform(it.get("transform")))

    if not triangles:
        sys.exit("Found no triangles in the build.")

    with open(dst, "wb") as f:
        f.write(b"converted from 3mf".ljust(80, b" "))
        f.write(struct.pack("<I", len(triangles)))
        for a, b, c in triangles:
            ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
            vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
            n = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
            length = (n[0] ** 2 + n[1] ** 2 + n[2] ** 2) ** 0.5 or 1
            f.write(struct.pack("<12fH", n[0] / length, n[1] / length, n[2] / length, *a, *b, *c, 0))

    # What the file says about itself (Bambu Studio / MakerWorld projects carry this).
    meta = {m.get("name"): (m.text or "").strip() for m in docs[root_path].iter(CORE + "metadata")}
    info = {k: meta[k] for k in ("Title", "Designer", "License", "Origin", "CreationDate", "Application") if meta.get(k)}
    for name in z.namelist():
        if name.lower().endswith("slice_info.config"):
            cfg = z.read(name).decode("utf-8", "ignore")
            secs = [int(x) for x in re.findall(r'key="prediction" value="(\d+)"', cfg)]
            grams = [float(x) for x in re.findall(r'key="weight" value="([\d.]+)"', cfg)]
            if secs:
                info["printMinutes"] = round(sum(secs) / 60)
            if grams:
                info["grams"] = round(sum(grams), 1)
    info["plates"] = len([n for n in z.namelist() if re.match(r"Metadata/plate_\d+\.json$", n)]) or None
    print(json.dumps(info, ensure_ascii=False))

    xs = [p[0] for t in triangles for p in t]
    ys = [p[1] for t in triangles for p in t]
    zs = [p[2] for t in triangles for p in t]
    print(f"{dst}: {len(items)} build item(s), {len(triangles)} triangles, "
          f"{max(xs) - min(xs):.1f} x {max(ys) - min(ys):.1f} x {max(zs) - min(zs):.1f} mm")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
