# Step A: GLB -> Z-up, floor slab removed, 150 mm tall, flat bottom. Saves base.npz (V,F)
import sys, numpy as np, trimesh, manifold3d as M
g = trimesh.load(sys.argv[1]).to_geometry(); g.merge_vertices()
V = np.asarray(g.vertices, float); V = np.c_[V[:, 0], -V[:, 2], V[:, 1]]; F = np.asarray(g.faces)
# slab: find its top = height where horizontal extent collapses
z = V[:, 2]; far = (np.abs(V[:, 0]) > 0.8) | (np.abs(V[:, 1]) > 0.8)
ztop = z[far].max(); print("slab top z", ztop, "zmin", z.min(), "zmax", z.max())
mf = M.Manifold(M.Mesh(vert_properties=V.astype(np.float32), tri_verts=F.astype(np.uint32)))
print("status", mf.status(), mf.num_tri())
cut = float(sys.argv[3]) if len(sys.argv) > 3 else 0.004
mf = mf.trim_by_plane((0, 0, 1), ztop + cut)
parts = sorted(mf.decompose(), key=lambda p: -p.volume()); print("pieces", [round(p.volume(), 5) for p in parts[:5]])
mf = parts[0]
b = mf.bounding_box(); print("bbox", np.round(b, 3))
s = 150.0 / (b[5] - b[2])
mf = mf.translate((-(b[0] + b[3]) / 2, -(b[1] + b[4]) / 2, -b[2])).scale((s, s, s))
m = mf.to_mesh(); V, F = np.asarray(m.vert_properties)[:, :3].astype(float), np.asarray(m.tri_verts)
print("faces", len(F), "size", np.ptp(V, 0).round(1), "vol cm3", round(mf.volume() / 1000, 1), "genus", mf.genus())
np.savez(sys.argv[2], V=V, F=F)
