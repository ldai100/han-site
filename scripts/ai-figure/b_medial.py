# Step B: thickness per vertex, medial points; plot side view
import sys, numpy as np, trimesh, open3d as o3d
from PIL import Image, ImageDraw
d = np.load("base.npz"); V, F = d["V"].astype(np.float32), d["F"].astype(np.uint32)
m = trimesh.Trimesh(V, F, process=False); N = np.asarray(m.vertex_normals, np.float32)
sc = o3d.t.geometry.RaycastingScene(); sc.add_triangles(o3d.core.Tensor(V), o3d.core.Tensor(F))
rng = np.random.default_rng(0); res = []
for k in range(7):
    dirs = -N + (0 if k == 0 else 0.3) * rng.normal(size=N.shape).astype(np.float32); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
    t = sc.cast_rays(o3d.core.Tensor(np.c_[V - N * 0.03, dirs].astype(np.float32)))["t_hit"].numpy(); res.append(np.where(np.isfinite(t), t, 99))
T = np.median(np.array(res), 0); R = T / 2; Mp = V - N * R[:, None]
np.savez("medial.npz", T=T, M=Mp, N=N)
print("radius pct", np.percentile(R, [5, 25, 50, 75, 95]).round(1))
# picture: medial points, side view (x right, z up), color by radius
S = 8; W, H = int(140 * S), int(160 * S); im = Image.new("RGB", (W, H), "white"); px = im.load()
order = np.argsort(R)
for i in order[::3]:
    x, z, r = Mp[i, 0], Mp[i, 2], R[i]
    u, v = int((x + 70) * S), int((155 - z) * S)
    if 0 <= u < W and 0 <= v < H:
        c = (255, 0, 0) if r < 3 else (255, 160, 0) if r < 6 else (0, 170, 0) if r < 9 else (0, 90, 255) if r < 13 else (90, 0, 140)
        px[u, v] = c
dr = ImageDraw.Draw(im)
for g in range(-60, 70, 10): dr.line([(int((g + 70) * S), 0), (int((g + 70) * S), H)], fill=(200, 200, 200)); dr.text((int((g + 70) * S) + 2, 2), str(g), fill=(0, 0, 0))
for g in range(0, 160, 10): dr.line([(0, int((155 - g) * S)), (W, int((155 - g) * S))], fill=(200, 200, 200)); dr.text((2, int((155 - g) * S) + 2), str(g), fill=(0, 0, 0))
im.save("medial.png")
