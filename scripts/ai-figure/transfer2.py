import sys, numpy as np, trimesh
from scipy.spatial import cKDTree
h = np.load(sys.argv[1]); V, F = h["V"], h["F"]          # hunyuan (from h1lab.npz)
t = np.load(sys.argv[2]); TV, TF, TL = t["V"], t["F"], t["L"]  # trellis labeled
hun = trimesh.Trimesh(V, F, process=False); tri = trimesh.Trimesh(TV, TF, process=False)
bp, bi = trimesh.sample.sample_surface(hun, 80000); bn = hun.face_normals[bi]
ap, ai = trimesh.sample.sample_surface(tri, 60000); an = tri.face_normals[ai]
# init: match bbox (per-axis)
A = np.diag(np.ptp(hun.bounds, 0) / np.ptp(tri.bounds, 0)); c = hun.bounds.mean(0) - tri.bounds.mean(0) @ A.T * 1
A = np.c_[A, hun.bounds.mean(0) - A @ tri.bounds.mean(0)]
tb = cKDTree(bp)
for it in range(40):
    P = ap @ A[:, :3].T + A[:, 3]
    N = an @ np.linalg.inv(A[:, :3]); N /= np.linalg.norm(N, axis=1, keepdims=True)
    d, j = tb.query(P, k=8)
    ok = (bn[j] * N[:, None]).sum(2) > 0.3
    d2 = np.where(ok, d, np.inf); k = d2.argmin(1); dd = d2[np.arange(len(P)), k]; jj = j[np.arange(len(P)), k]
    sel = np.isfinite(dd) & (dd < np.percentile(dd[np.isfinite(dd)], 85))
    X = np.c_[ap[sel], np.ones(sel.sum())]; Y = bp[jj[sel]]
    A = np.linalg.lstsq(X, Y, rcond=None)[0].T
    if it % 10 == 9: print(it, "median dist", np.median(dd[sel]).round(2))
print("affine\n", A.round(3))
TVa = TV @ A[:, :3].T + A[:, 3]; tri2 = trimesh.Trimesh(TVa, TF, process=False)
tc, tn = tri2.triangles_center, tri2.face_normals; tree = cKDTree(tc)
votes = np.zeros((len(F), 2)); fn = hun.face_normals
for w in [(1/3,1/3,1/3),(.6,.2,.2),(.2,.6,.2),(.2,.2,.6)]:
    p = (V[F] * np.array(w)[None, :, None]).sum(1)
    d, j = tree.query(p, k=12)
    wgt = ((tn[j] * fn[:, None]).sum(2) > 0.2) / (0.5 + d)
    for q in range(12): np.add.at(votes, (np.arange(len(F)), TL[j[:, q]]), wgt[:, q])
lab = votes.argmax(1).astype(np.int8)
print("gold share", lab.mean().round(3))
np.savez(sys.argv[3], V=V, F=F, L=lab)
