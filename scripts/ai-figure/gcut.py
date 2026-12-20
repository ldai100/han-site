import os, sys, numpy as np, trimesh, scipy.sparse as sp, maxflow
d = np.load(sys.argv[1]); V, F, lab = d["V"], d["F"], d["L"].astype(float)
lam, th0, diff = float(sys.argv[3]), float(sys.argv[4]), int(sys.argv[5])
m = trimesh.Trimesh(V, F, process=False); adj = m.face_adjacency; n = len(F)
A = sp.coo_matrix((np.ones(len(adj) * 2), (np.r_[adj[:, 0], adj[:, 1]], np.r_[adj[:, 1], adj[:, 0]])), shape=(n, n)).tocsr()
P = sp.diags(1 / np.asarray(A.sum(1)).ravel()) @ A
p = lab.copy()
for _ in range(diff): p = 0.5 * p + 0.5 * (P @ p)
p = np.clip(p, 0.03, 0.97); area = m.area_faces
c = m.triangles_center; p[c[:, 2] < 4] = 0.999
if os.environ.get("THICK"):
    T = np.load(os.environ["THICK"]); hz = float(os.environ.get("HEADZ", 999)); tt = float(os.environ.get("THIN", 2.6))
    head = c[:, 2] > hz
    p = np.where(head & (T > tt + float(os.environ.get("HEADPAD", 1.2))), 0.08, p)       # bulky head (face, snout, brows) -> red
    p = np.where(T < tt, np.maximum(p, 0.9), p)          # thin bits (whiskers, spikes, talons) -> gold
    p = np.clip(p, 0.03, 0.97)
u0 = -np.log(1 - p) * area; u1 = -np.log(p) * area
# pillar: a vertical cylinder; its surface is forced gold
import os
if os.environ.get("PILLAR"):
    px, py, pr = map(float, os.environ["PILLAR"].split(","))
    nn = m.face_normals; rv = c[:, :2] - [px, py]; rd = np.linalg.norm(rv, axis=1)
    for _ in range(3):  # refine center/radius on near points
        k = (np.abs(rd - pr) < 0.8) & (np.abs(nn[:, 2]) < 0.15) & (c[:, 2] > 20)
        A_ = np.c_[2 * c[k, 0], 2 * c[k, 1], np.ones(k.sum())]; b_ = (c[k, :2] ** 2).sum(1)
        sol = np.linalg.lstsq(A_, b_, rcond=None)[0]; px, py = sol[0], sol[1]; pr = np.sqrt(sol[2] + px * px + py * py)
        rv = c[:, :2] - [px, py]; rd = np.linalg.norm(rv, axis=1)
    radial = (nn[:, :2] * rv).sum(1) / (rd + 1e-9)
    pil = (np.abs(rd - pr) < 0.6) & (radial > 0.85)
    print("pillar", round(px, 2), round(py, 2), round(pr, 2), "faces", pil.sum())
    u0[pil] = 1e6; u1[pil] = 0   # cost of label 0 (red) / 1 (gold)
el = np.linalg.norm(m.vertices[m.face_adjacency_edges[:, 0]] - m.vertices[m.face_adjacency_edges[:, 1]], axis=1)
ang = m.face_adjacency_angles; concave = ~m.face_adjacency_convex
w = lam * el * np.where(concave, np.exp(-ang / th0), 1.0)
g = maxflow.Graph[float](); nodes = g.add_nodes(n)
g.add_grid_tedges(np.arange(n), u1, u0)  # sink side = gold pays u1, source side = red pays u0
g.add_edges(adj[:, 0].astype(np.int32), adj[:, 1].astype(np.int32), w, w)
g.maxflow()
seg = g.get_grid_segments(np.arange(n)).astype(np.int8)
lab = seg
isl = float(sys.argv[6]); risl = float(os.environ.get("RED_ISLAND", isl))
for L in (0, 1):
    same = adj[(lab[adj[:, 0]] == L) & (lab[adj[:, 1]] == L)]
    for comp in trimesh.graph.connected_components(same, nodes=np.nonzero(lab == L)[0], min_len=1):
        if area[comp].sum() < (risl if L == 0 else isl): lab[comp] = 1 - L
print("gold share", lab.mean().round(3))
np.savez(sys.argv[2], V=V, F=F, L=lab)
