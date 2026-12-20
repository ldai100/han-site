# Step F1: remove what the AI got wrong. final.npz -> fix1.npz
#  - the extra (fifth) limb on the right side: keep only what the mirrored left side also has
#  - the stray lump under the chest
#  - the one-sided curly whisker that read as a tongue
#  - flatten the lumpy cloud mound (it is replaced by a plinth in F2)
import os, numpy as np, manifold3d as M, open3d as o3d
d = np.load("final.npz"); V, F, L = d["V"].astype(np.float64).copy(), d["F"].astype(np.int64), d["L"].astype(np.int8).copy()
PEARL = np.array([-24.59, 0.4, 24.52]); PR = 9.12
ZC = float(os.environ.get("ZC", 17.6))
def scene(V, F):
    s = o3d.t.geometry.RaycastingScene(); s.add_triangles(o3d.core.Tensor(V.astype(np.float32)), o3d.core.Tensor(F.astype(np.uint32))); return s
sc = scene(V, F)
# --- squash the mound: gold vertices on the thick base go below the future plinth top
allgold = np.ones(len(V), bool); np.logical_and.at(allgold, F.ravel(), np.repeat(L == 1, 3))
cand = np.where(allgold & (V[:, 2] > ZC - 0.5) & (V[:, 2] < 24) & (np.linalg.norm(V - PEARL, axis=1) > PR + 0.5))[0]
rays = np.c_[V[cand] - [0, 0, 0.02], np.tile([0, 0, -1.0], (len(cand), 1))].astype(np.float32)
t = sc.cast_rays(o3d.core.Tensor(rays))["t_hit"].numpy()
sq = cand[t > 8]; squashed = np.zeros(len(V), bool); squashed[sq] = True
V[sq, 2] = ZC - 0.5
anyred = np.zeros(len(V), bool); anyred[F[L == 0].ravel()] = True
fs = squashed[F]; skirt = (L == 1) & fs.any(1) & ~fs.all(1) & (anyred[F] & ~fs).any(1)
L[skirt] = 0
print("squashed verts", len(sq), "skirt faces to red", int(skirt.sum()))
mf = M.Manifold(M.Mesh(vert_properties=V.astype(np.float32), tri_verts=F.astype(np.uint32))); print("in", mf.status(), mf.volume())
def box(x0, x1, y0, y1, z0, z1): return M.Manifold.cube((x1 - x0, y1 - y0, z1 - z0)).translate((x0, y0, z0))
# --- extra limb: inside these boxes keep only what the mirror image also has
Y0 = float(os.environ.get("Y0", 0.0))
mir = mf.mirror((0, 1, 0)).translate((0, 2 * Y0, 0))
zone = box(-70, 3, 14, 50, 34, 58) + box(-70, 3, 26.5, 50, 30, 34.01) + box(-70, -24, 12, 50, 25.5, 34.01)
cut = (zone ^ mf) - mir
print("limb removed volume", cut.volume())
mf = mf - (zone - mir)
# --- lump under the chest
lump = box(-19, 7, -10, 11, ZC - 1, 35.6) - M.Manifold.sphere(PR + 0.35, 96).translate(tuple(PEARL))
print("lump removed volume", (lump ^ mf).volume()); mf = mf - lump
# --- whisker: balls along its core
c = V[F].mean(1); k = (L == 1) & (c[:, 0] < -39) & (c[:, 2] > 85)
import trimesh
comps = trimesh.Trimesh(V, F[k], process=False).split(only_watertight=False); wm = max(comps, key=lambda m: len(m.faces))
wv = np.asarray(wm.vertices); wn = np.asarray(wm.vertex_normals)
t = sc.cast_rays(o3d.core.Tensor(np.c_[wv - wn * 0.02, -wn].astype(np.float32)))["t_hit"].numpy(); t = np.where(np.isfinite(t), t, 6.0)
mp = wv - wn * (t / 2)[:, None]
ok = np.where((t < 6.0) & ((mp[:, 1] > 4.0) | (mp[:, 0] < -47.0)))[0]; sel = ok[:: max(1, len(ok) // 700)]   # the free-standing tube only
bl = [M.Manifold.sphere(float(t[i] / 2) + 0.5, 14).translate(tuple(mp[i])) for i in sel]
# its root runs on into the mouth: follow the same line a little further so no stub is left in the lips
p0 = np.array([-45.54, 4.51, 96.82]); dr = np.array([0.95, -1.0, 0.58]); EXT = float(os.environ.get("EXT", 4.0))
for u in np.arange(0, EXT + 0.01, 0.4): bl.append(M.Manifold.sphere(2.39 + 0.5 - 0.5 * u / EXT, 24).translate(tuple(p0 + dr * u)))
balls = M.Manifold.batch_boolean(bl, M.OpType.Add)
print("whisker removed volume", (balls ^ mf).volume()); mf = mf - balls
# what is left of the whisker is lip now, not gold
ck = c[k]; tree_pts = np.asarray(wm.triangles_center)
from scipy.spatial import cKDTree
dd, _ = cKDTree(tree_pts).query(ck); L[np.where(k)[0][dd < 1e-6]] = 0
parts = mf.decompose(); parts.sort(key=lambda p: -p.volume()); print("pieces", [round(p.volume(), 2) for p in parts[:6]])
mf = parts[0]
m = mf.to_mesh(); V2, F2 = np.asarray(m.vert_properties)[:, :3].astype(np.float64), np.asarray(m.tri_verts).astype(np.int64)
c2 = V2[F2].mean(1); q = sc2 = scene(V, F).compute_closest_points(o3d.core.Tensor(c2.astype(np.float32)))
dist = np.linalg.norm(q["points"].numpy() - c2, axis=1); L2 = L[q["primitive_ids"].numpy()].copy(); L2[dist > 0.12] = 0
print("out", mf.status(), "faces", len(F2), "vol", mf.volume(), "genus", mf.genus(), "new faces", int((dist > 0.12).sum()))
np.savez("fix1.npz", V=V2, F=F2, L=L2)
