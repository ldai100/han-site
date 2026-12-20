# Step E: final print mesh + 2-color labels from geometry. scaled.npz -> final.npz (V,F,L)
import os, numpy as np, trimesh, manifold3d as M, maxflow
from scipy.spatial import cKDTree
d = np.load("scaled.npz")
mf = M.Manifold(M.Mesh(vert_properties=d["V"].astype(np.float32), tri_verts=d["F"].astype(np.uint32)))
print("status", mf.status(), mf.num_tri())
mf = mf.simplify(float(os.environ.get("TOL", 0.02)))
mm = mf.to_mesh(); V, F = np.asarray(mm.vert_properties)[:, :3].astype(float), np.asarray(mm.tri_verts)
print("print mesh faces", len(F), "vol cm3", round(mf.volume() / 1000, 1), "genus", mf.genus())
m = trimesh.Trimesh(V, F, process=False); c = m.triangles_center; n = len(F)
b = np.load("base.npz"); md = np.load("medial.npz"); R0 = md["T"] / 2; M0 = md["M"]
_, j = cKDTree(b["V"]).query(c); R = R0[j]; Mz = M0[j, 2]
sp = np.load("spine.npz"); C = sp["C"]; dS, iS = cKDTree(C).query(c)
T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); al = ((c - C[iS]) * T[iS]).sum(1)
def sst(x, a, b_): t = np.clip((x - a) / (b_ - a), 0, 1); return t * t * (3 - 2 * t)
x, y, z = c.T
p = np.full(n, 0.12)                                   # probability of gold
BZ = float(os.environ.get("BASEZ", 15.5))
p = np.maximum(p, 0.92 * (1 - sst(Mz, BZ - 1.5, BZ + 1.5)) * (1 - sst(z, 24, 30)))            # base: skin whose inside point is deep in the base
PE = np.array(os.environ["PEARL"].split(","), float); dp = np.linalg.norm(c - PE[:3], axis=1)
pearl = dp < PE[3] + 0.5
flame = (iS == len(C) - 1) & (al > -1.0) | ((x > 24) & (z > 77))
antler = (z > 117.5) & (R < 4.3) | (z > 124)
whisk = (x < -39) & (R < 2.7) & (z > 88)
talon = (z < 46) & (R < 1.45) & (Mz > BZ)
zone = (z > float(os.environ.get("ZONE0", 13.5))) & (z < 30) & (p > 0.5)   # where feet meet the base: let the creases decide
p[zone] = 0.5
toe = (R < float(os.environ.get("TOER", 5.6))) & (z > 15.5) & (z < 50) & (Mz > BZ - 2.5) & ~talon          # fingers and toes stay the dragon's color
p[toe] = 0.03
p[flame | antler | whisk | talon] = 0.9
eyes = np.zeros(n, bool)
for e in b["EYES"]: eyes |= np.linalg.norm(c - e, axis=1) < float(b["EYER"]) + 0.12
hard_gold = pearl | eyes | (z < 3)
area = m.area_faces; u0 = -np.log(1 - p) * area; u1 = -np.log(p) * area
u0[hard_gold] = 1e6; u1[hard_gold] = 0
adj = m.face_adjacency; el = np.linalg.norm(V[m.face_adjacency_edges[:, 0]] - V[m.face_adjacency_edges[:, 1]], axis=1)
ang = m.face_adjacency_angles; conc = ~m.face_adjacency_convex
w = float(os.environ.get("LAM", 1.2)) * el * np.where(conc, np.exp(-ang / 0.2), 1.0)
g = maxflow.Graph[float](); g.add_nodes(n); g.add_grid_tedges(np.arange(n), u1, u0); g.add_edges(adj[:, 0].astype(np.int32), adj[:, 1].astype(np.int32), w, w); g.maxflow()
lab = g.get_grid_segments(np.arange(n)).astype(np.int8)
for Lb, lim in ((0, 400.0), (1, 6.0)):                  # stray islands: red not attached to the dragon, tiny gold flecks
    same = adj[(lab[adj[:, 0]] == Lb) & (lab[adj[:, 1]] == Lb)]
    for comp in trimesh.graph.connected_components(same, nodes=np.nonzero(lab == Lb)[0], min_len=1):
        if area[comp].sum() < lim and not hard_gold[comp].any(): lab[comp] = 1 - Lb
print("gold share of surface", round(float((area * lab).sum() / area.sum()), 3))
np.savez("final.npz", V=V, F=F, L=lab)
