# Put the head on the body.  Saves g3p.npz (print parts) and g3.npz (one labelled mesh for pictures and the shop model).
import numpy as np, manifold3d as M, open3d as o3d
K = 35.0; ZCUT = -0.72
g = np.load("g2.npz"); p = np.load("g2p.npz"); h = np.load("h2.npz"); PB, EH = g["PB"], g["EH"]
def man(V, F): return M.Manifold(M.Mesh(vert_properties=V.astype(np.float32), tri_verts=F.astype(np.uint32)))
def arr(mm): x = mm.to_mesh(); return np.asarray(x.vert_properties)[:, :3].astype(np.float64), np.asarray(x.tri_verts).astype(np.int64)
a = np.arctan2(EH[1], EH[0]); c, s = np.cos(a), np.sin(a)
Vh = h["V"] - [0.11, 0, ZCUT]; Vh = np.c_[c * Vh[:, 0] - s * Vh[:, 1], s * Vh[:, 0] + c * Vh[:, 1], Vh[:, 2]] * K + PB
TOL = 0.02                                                              # simplify: 0.02 mm is invisible and keeps the print file small
D, C, G, H = man(p["V0"], p["F0"]), man(p["V1"], p["F1"]), man(p["V2"], p["F2"]), man(Vh, h["F"])
print("in", D.status(), C.status(), G.status(), H.status())
H2 = H - D; C2 = (C - H).simplify(TOL); G2 = G.simplify(TOL); D2 = D.simplify(TOL)
pc = sorted(H2.decompose(), key=lambda q: -q.volume()); print("head pieces", [round(q.volume()) for q in pc[:4]]); H2 = pc[0].simplify(TOL)
def closest(V, F, pts):
    sc = o3d.t.geometry.RaycastingScene(); sc.add_triangles(o3d.core.Tensor(V.astype(np.float32)), o3d.core.Tensor(F.astype(np.uint32)))
    q = sc.compute_closest_points(o3d.core.Tensor(pts.astype(np.float32))); return q["primitive_ids"].numpy(), np.linalg.norm(q["points"].numpy() - pts, axis=1)
V3, F3 = arr(H2); c3 = V3[F3].mean(1); pid, dist = closest(Vh, h["F"], c3); L3 = np.where(dist < 0.05, h["L"][pid], 0).astype(np.int8)
V1, F1 = arr(C2); V2, F2 = arr(G2); V0, F0 = arr(D2); c0 = V0[F0].mean(1); pid, _ = closest(p["V0"], p["F0"], c0); L0 = p["L0"][pid].astype(np.int8)
# gold only starts where the head starts; from there up the belly is gold too, so no layer mixes cream, gold and red
ZSW = V3[:, 2].min() - 0.2; L0[(L0 == 2) & (c0[:, 2] > ZSW)] = 1
print("colour switch height", round(ZSW, 1), "cream top", V1[:, 2].max().round(1), "OK" if V1[:, 2].max() < ZSW else "CREAM ABOVE THE SWITCH")
R = np.array([[np.cos(-np.pi / 6), -np.sin(-np.pi / 6), 0], [np.sin(-np.pi / 6), np.cos(-np.pi / 6), 0], [0, 0, 1]])   # turn the statue so the head faces the front (-y)
parts = [(V0 @ R.T, F0, L0, 1), (V1 @ R.T, F1, None, 3), (V2 @ R.T, F2, None, 2), (V3 @ R.T, F3, L3, 1)]
out = {}
for i, (V, F, L, E) in enumerate(parts):
    out[f"V{i}"], out[f"F{i}"], out[f"E{i}"] = V, F, E
    if L is not None: out[f"L{i}"] = L
np.savez("g3p.npz", **out)
allm = M.Manifold.batch_boolean([man(V, F) for V, F, _, _ in parts], M.OpType.Add); pcs = allm.decompose()
bb = allm.bounding_box(); print("union", allm.status(), "pieces", len(pcs), [round(q.volume()) for q in sorted(pcs, key=lambda q: -q.volume())[:3]], "vol", round(allm.volume()), "bbox", np.round(bb, 1))
off = 0; VV, FF, LL = [], [], []
for V, F, L, E in parts:
    VV.append(V); FF.append(F + off); off += len(V); LL.append(L if L is not None else np.full(len(F), {3: 2, 2: 1}[E], np.int8))
np.savez("g3.npz", V=np.vstack(VV), F=np.vstack(FF), L=np.concatenate(LL)); print("faces", sum(len(f) for f in FF), "labels", np.bincount(np.concatenate(LL)))
# one watertight skin with a colour label per face (for pictures and the shop's 3D model)
Vu, Fu = arr(sorted(pcs, key=lambda q: -q.volume())[0]); Vs, Fs, Ls = np.vstack(VV), np.vstack(FF), np.concatenate(LL)
pid, _ = closest(Vs, Fs, Vu[Fu].mean(1)); np.savez("g3u.npz", V=Vu, F=Fu, L=Ls[pid].astype(np.int8)); print("skin faces", len(Fu), np.bincount(Ls[pid]))
