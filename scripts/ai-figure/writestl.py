# Colored STL for the shop with baked soft shadows (ambient occlusion).
# Faces in the picked color (label 0): red=blue=31, green = darkness (0..15). Other faces: their own color, already darkened.
# writestl.py in.npz out.stl F5B82E[,F3E6C8,2B211D] [shadow reach mm]: one detail color per label 1, 2, 3 ...
import sys, numpy as np, open3d as o3d
d = np.load(sys.argv[1]); V, F, L = d["V"].astype(np.float32), d["F"], d["L"]
V = V - [(V[:, 0].min() + V[:, 0].max()) / 2 - 128, (V[:, 1].min() + V[:, 1].max()) / 2 - 128, V[:, 2].min()]
V = V.astype(np.float32)
tri = V[F]; n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
c = tri.mean(1)
sc = o3d.t.geometry.RaycastingScene(); sc.add_triangles(o3d.core.Tensor(V), o3d.core.Tensor(F.astype(np.uint32)))
rng = np.random.default_rng(1); K = 32; occ = np.zeros(len(F)); wsum = np.zeros(len(F))
for k in range(K):
    v = rng.normal(size=(1, 3)); v /= np.linalg.norm(v); dirs = np.repeat(v, len(F), 0).astype(np.float32)
    dn = (dirs * n).sum(1); flip = dn < 0; dirs[flip] *= -1; dn = np.abs(dn)
    rays = np.c_[c + n * 0.05, dirs].astype(np.float32)
    t = sc.cast_rays(o3d.core.Tensor(rays))["t_hit"].numpy()
    far = float(sys.argv[4]) if len(sys.argv) > 4 else 14.0
    occ += dn * np.clip(1 - t / far, 0, 1) ** 1.0 * np.isfinite(t); wsum += dn
ao = 1 - occ / wsum                       # 1 = open, 0 = buried
shade = np.clip(0.30 + 0.70 * ao ** 1.3, 0, 1)
shade = np.clip((shade - np.percentile(shade, 2)) / (np.percentile(shade, 97) - np.percentile(shade, 2)), 0, 1) * 0.72 + 0.28
pal = np.array([[int(h[i:i + 2], 16) for i in (0, 2, 4)] for h in sys.argv[3].split(",")], float)   # detail colors for labels 1, 2, 3 ...
rgb = pal[np.clip(L, 1, len(pal)) - 1] * shade[:, None] / 255
own = (np.round(rgb[:, 0] * 31).astype(int)) | (np.round(rgb[:, 1] * 31).astype(int) << 5) | (np.round(rgb[:, 2] * 31).astype(int) << 10)
packed = np.where(L >= 1, own, 31 | (np.round((1 - shade) * 15).astype(int) << 5) | (31 << 10)).astype(np.uint16)
rec = np.zeros(len(F), dtype=[("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")]); rec["n"], rec["v"], rec["a"] = n, tri, packed
hdr = bytearray(80); hdr[:6] = b"COLOR="; hdr[6:10] = bytes([255, 0, 255, 255])
open(sys.argv[2], "wb").write(bytes(hdr) + np.uint32(len(F)).tobytes() + rec.tobytes()); print(sys.argv[2], len(F), "shade pct", np.percentile(shade, [5, 50, 95]).round(2))
