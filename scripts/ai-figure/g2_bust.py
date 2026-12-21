# g2_bust.py head.glb : the AI-made head shape -> watertight, Z-up, face toward -x (bust coords). Saves h1.npz (V,F)
import sys, numpy as np, trimesh, manifold3d as M
g = trimesh.load(sys.argv[1]).to_geometry(); g.merge_vertices()
V = np.asarray(g.vertices, float); V = np.c_[V[:, 0], -V[:, 2], V[:, 1]]; F = np.asarray(g.faces)
mf = M.Manifold(M.Mesh(vert_properties=V.astype(np.float32), tri_verts=F.astype(np.uint32)))
print("status", mf.status(), mf.num_tri())
parts = sorted(mf.decompose(), key=lambda p: -abs(p.volume())); print("pieces", [(round(p.volume(), 5), np.round(p.bounding_box(), 2).tolist()) for p in parts[:5]])
mf = parts[0]; print("genus", mf.genus(), "vol", mf.volume())
for z in np.arange(-0.98, 0.1, 0.06):
    cs = mf.slice(float(z)); polys = cs.to_polygons()
    info = []
    for p in sorted(polys, key=lambda p: -len(p))[:3]:
        p = np.asarray(p); a = 0.5 * np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1])
        info.append((round(a, 3), np.round(p.min(0), 2).tolist(), np.round(p.max(0), 2).tolist()))
    print(round(z, 2), round(cs.area(), 3), len(polys), info)
m = mf.to_mesh(); np.savez("h1.npz", V=np.asarray(m.vert_properties)[:, :3].astype(float), F=np.asarray(m.tri_verts))
