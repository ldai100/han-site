# Step A2: sculpt eyes (ball + drilled pupil) into the sockets. base0.npz -> base.npz
import numpy as np, manifold3d as M
d = np.load("base0.npz")
mf = M.Manifold(M.Mesh(vert_properties=d["V"].astype(np.float32), tri_verts=d["F"].astype(np.uint32)))
EYES = [((-31.5, -12.2, 112.0), (-0.50, -0.86, 0.08)), ((-31.0, 7.5, 112.2), (-0.50, 0.86, 0.08))]
R = 2.5
for c, dr in EYES:
    dr = np.array(dr) / np.linalg.norm(dr); c = np.array(c)
    ball = M.Manifold.sphere(R, 64).translate(tuple(c))
    pupil = M.Manifold.sphere(1.0, 32).translate(tuple(c + dr * (R + 0.30)))
    mf = (mf + ball) - pupil
m = mf.to_mesh(); V, F = np.asarray(m.vert_properties)[:, :3].astype(float), np.asarray(m.tri_verts)
print("status", mf.status(), "faces", len(F), "genus", mf.genus())
np.savez("base.npz", V=V, F=F, EYES=np.array([c for c, _ in EYES]), EYER=R)
