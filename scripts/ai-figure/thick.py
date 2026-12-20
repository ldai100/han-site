# per-face local thickness (ray cast inward from each face, median of a small cone)
import sys, numpy as np, open3d as o3d
d = np.load(sys.argv[1]); V, F = d["V"].astype(np.float32), d["F"].astype(np.uint32)
sc = o3d.t.geometry.RaycastingScene(); sc.add_triangles(o3d.core.Tensor(V), o3d.core.Tensor(F))
tri = V[F]; c = tri.mean(1); n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
rng = np.random.default_rng(0); res = []
for k in range(5):
    dirs = -n + (0 if k == 0 else 0.35) * rng.normal(size=n.shape).astype(np.float32); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
    rays = np.c_[c - n * 0.02, dirs].astype(np.float32)
    t = sc.cast_rays(o3d.core.Tensor(rays))["t_hit"].numpy(); res.append(np.where(np.isfinite(t), t, 99))
T = np.median(np.array(res), 0)
print("thickness pct", np.percentile(T, [5, 25, 50, 75, 95]).round(2))
np.save(sys.argv[2], T)
