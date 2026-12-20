# Hunyuan shape + TRELLIS color labels -> labeled mesh (mm, Z-up, 150 tall)
import sys, numpy as np, trimesh, manifold3d as M
from scipy.spatial import cKDTree
H = float(sys.argv[3])
g = trimesh.load(sys.argv[1]).to_geometry(); g.merge_vertices()
V = np.asarray(g.vertices); V = np.c_[V[:, 0], -V[:, 2], V[:, 1]]
s = H / np.ptp(V[:, 2]); V = (V - [0, 0, V[:, 2].min()]) * s
# solidify + decimate with manifold
mf = M.Manifold(M.Mesh(vert_properties=V.astype(np.float32), tri_verts=np.asarray(g.faces, np.uint32)))
print("hunyuan status", mf.status(), mf.num_tri(), "genus", mf.genus())
parts = mf.decompose(); parts = sorted(parts, key=lambda p: -p.volume()); print("pieces", [round(p.volume()) for p in parts[:6]], len(parts))
mf = parts[0].simplify(float(sys.argv[4]) if len(sys.argv) > 4 else 0.03)
mm = mf.to_mesh(); V, F = np.asarray(mm.vert_properties)[:, :3], np.asarray(mm.tri_verts)
print("decimated", len(F), "vol", round(mf.volume()))
# TRELLIS labeled mesh
d = np.load(sys.argv[2]); TV, TF, TL = d["V"], d["F"], d["L"]
tri = trimesh.Trimesh(TV, TF, process=False)
hun = trimesh.Trimesh(V, F, process=False)
# align TRELLIS onto Hunyuan: bbox centers, then ICP (rigid + scale)
a = tri.sample(40000); b = hun.sample(60000)
T0 = np.eye(4); T0[:3, 3] = hun.bounds.mean(0) - tri.bounds.mean(0)
mat, _, cost = trimesh.registration.icp(a, b, initial=T0, max_iterations=80, reflection=False, scale=True)
print("icp cost", cost)
tri.apply_transform(mat)
# per-face label = label of nearest TRELLIS face (by centroid), sampled at 4 points for robustness
tree = cKDTree(tri.triangles_center)
votes = np.zeros((len(F), 2))
tris = V[F]
for w in [(1/3,1/3,1/3),(.6,.2,.2),(.2,.6,.2),(.2,.2,.6)]:
    p = tris[:, 0] * w[0] + tris[:, 1] * w[1] + tris[:, 2] * w[2]
    dist, idx = tree.query(p, k=6)
    for j in range(6): np.add.at(votes, (np.arange(len(F)), TL[idx[:, j]]), 1 / (1 + dist[:, j]))
lab = votes.argmax(1).astype(np.int8)
print("median transfer distance mm", np.median(tree.query(tris.mean(1))[0]))
np.savez(sys.argv[5], V=V, F=F, L=lab)
print("gold share", lab.mean())
