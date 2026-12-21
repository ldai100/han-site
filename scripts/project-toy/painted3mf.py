# Reads a Bambu Studio project (.3mf) whose one object is painted in several filaments and saves its mesh with a
# filament label per face (0 = filament 1, 1 = filament 2, ...) for decimate.py and writestl.py in scripts/ai-figure.
# Only whole-face paint is read; a face painted in pieces counts as its first listed color and is reported.
# painted3mf.py project.3mf out.npz
import sys, re, zipfile, numpy as np
z = zipfile.ZipFile(sys.argv[1])
name = max((n for n in z.namelist() if n.startswith("3D/") and n.endswith(".model")), key=lambda n: z.getinfo(n).file_size)
x = z.read(name).decode()
V = np.array(re.findall(r'<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"', x), dtype=np.float64)
CODES = {"": 0, "4": 0, "8": 1, "0C": 2, "1C": 3, "2C": 4, "3C": 5, "4C": 6, "5C": 7}   # Bambu Studio's paint codes for filaments 1..8
F, L, odd = [], [], 0
for m in re.finditer(r'<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"(?: paint_color="([^"]*)")?', x):
    F.append((int(m[1]), int(m[2]), int(m[3]))); c = m[4] or ""
    if c not in CODES: odd += 1; c = c[-2:] if c[-2:] in CODES else c[-1:] if c[-1:] in CODES else ""
    L.append(CODES[c])
F = np.array(F, dtype=np.int32); L = np.array(L, dtype=np.int8)
V[:, 2] -= V[:, 2].min()
np.savez(sys.argv[2], V=V, F=F, L=L)
print(name, "faces", len(F), "per filament", np.bincount(L).tolist(), "painted in pieces", odd, "size mm", (V.max(0) - V.min(0)).round(1).tolist())
