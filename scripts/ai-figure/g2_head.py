# Head for the coiling dragon.  The bust shape is AI-generated (Hunyuan3D-2.1 from our own concept picture); here we:
# trim the neck, remove the hair-thin whiskers and add sturdy ones, thicken the antlers, and assign the colours by region
# (red and gold with dark pupils only: a third colour in the head's layers costs a filament swap per layer).
# Bust coords: face toward -x, up +z, symmetric in y.  Labels: 0 body colour, 1 gold, 2 cream, 3 dark.  Saves h2.npz (V,F,L).
import numpy as np, manifold3d as M, open3d as o3d, trimesh
from scipy.interpolate import CubicSpline
ZCUT = -0.72
d = np.load("h1.npz"); V, F = d["V"].astype(float), d["F"].astype(np.int64)
# thicken the antlers a little (push the surface out along its normals above the skull)
tm = trimesh.Trimesh(V, F, process=False); w = np.clip((V[:, 2] - 0.44) / 0.10, 0, 1) * (V[:, 0] > -0.25)
V = V + tm.vertex_normals * (0.013 * w)[:, None]
bust = M.Manifold(M.Mesh(vert_properties=V.astype(np.float32), tri_verts=F.astype(np.uint32))); print("bust", bust.status())
def prism(poly, y0=-1.0, y1=1.0):   # side-view polygon (x,z) extruded through y
    cs = M.CrossSection([poly]); cs = cs if cs.area() > 0 else M.CrossSection([poly[::-1]])
    return cs.extrude(y1 - y0).translate((0, 0, y0)).transform(np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, 0.0]]))   # (x, z, y)->(x, y, z)
WH = [(-0.88, -0.14), (-0.78, -0.145), (-0.735, -0.155), (-0.715, -0.20), (-0.66, -0.222), (-0.62, -0.20), (-0.605, -0.215), (-0.63, -0.28), (-0.88, -0.29)]
stub = M.Manifold.cube((0.48, 0.5, 0.135)).translate((-0.9, 0.128, -0.30)); stub = stub + stub.mirror((0, 1, 0))      # whisker roots beside the jaw
bust = bust - prism(WH) - stub
bust = bust.trim_by_plane((0, 0, 1), ZCUT)                        # nothing gold hangs below the cut: the body's cream fins end just under it
pcs = sorted(bust.decompose(), key=lambda p: -p.volume()); print("pieces", [round(p.volume(), 5) for p in pcs[:5]]); bust = pcs[0]
# new whiskers: thick tubes from the muzzle, sweeping out and down, curling up at the tip
def whisker(sg):
    c = np.array([(-0.64, 0.13, -0.045), (-0.73, 0.22, -0.09), (-0.735, 0.30, -0.21), (-0.65, 0.335, -0.34), (-0.52, 0.34, -0.43), (-0.40, 0.355, -0.46), (-0.31, 0.39, -0.42), (-0.27, 0.43, -0.35)]) * [1, sg, 1]
    t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]; cs = CubicSpline(t, c); tt = np.linspace(0, t[-1], 60); p = cs(tt)
    r = 0.034 - 0.011 * (tt / t[-1]) ** 0.8
    bs = [M.Manifold.sphere(float(r[i]), 20).translate(tuple(map(float, p[i]))) for i in range(len(p))]
    return M.Manifold.batch_boolean([M.Manifold.batch_hull([bs[i], bs[i + 1]]) for i in range(len(bs) - 1)], M.OpType.Add)
wh = whisker(1) + whisker(-1)
head = bust + wh; pcs = head.decompose(); print("head pieces", len(pcs), head.status(), "genus", head.genus())
m = head.to_mesh(); V = np.asarray(m.vert_properties)[:, :3].astype(float); F = np.asarray(m.tri_verts).astype(np.int64)
tri = V[F]; c = tri.mean(1); n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
x, y, z = c.T; ay = np.abs(y)
def inpoly(poly, px, pz):
    poly = np.asarray(poly); ins = np.zeros(len(px), bool); j = len(poly) - 1
    for i in range(len(poly)):
        xi, zi, xj, zj = *poly[i], *poly[j]
        hit = ((zi > pz) != (zj > pz)) & (px < (xj - xi) * (pz - zi) / (zj - zi + 1e-12) + xi); ins ^= hit; j = i
    return ins
sc = o3d.t.geometry.RaycastingScene(); sc.add_triangles(o3d.core.Tensor(V.astype(np.float32)), o3d.core.Tensor(F.astype(np.uint32)))
def vis(dirn):
    dd = np.broadcast_to(np.array(dirn, float), c.shape); o = c + n * 2e-3
    t = sc.cast_rays(o3d.core.Tensor(np.c_[o, dd].astype(np.float32)))["t_hit"].numpy(); return ~np.isfinite(t) & ((n * dd).sum(1) > 0.05)
vside = np.where(y < 0, vis([0, -1, 0]), vis([0, 1, 0])); vfront = vis([-1, 0, 0])
L = np.ones(len(F), np.int8)                                           # default gold: antlers, mane, brows, beard, whiskers
FACE = [(-0.86, 0.02), (-0.83, 0.10), (-0.78, 0.14), (-0.70, 0.12), (-0.60, 0.13), (-0.50, 0.165), (-0.49, 0.175), (-0.45, 0.20), (-0.40, 0.225), (-0.33, 0.22), (-0.28, 0.25), (-0.24, 0.30),
        (-0.16, 0.33), (-0.10, 0.31), (-0.09, 0.20), (-0.10, 0.08), (-0.07, 0.0), (-0.09, -0.10), (-0.20, -0.19), (-0.30, -0.14), (-0.36, -0.10), (-0.42, -0.13), (-0.50, -0.19), (-0.62, -0.30),
        (-0.64, -0.36), (-0.52, -0.37), (-0.45, -0.33), (-0.37, -0.27), (-0.25, -0.24), (-0.20, -0.19), (-0.33, -0.03), (-0.40, -0.02), (-0.50, -0.06), (-0.60, -0.11), (-0.72, -0.13), (-0.82, -0.10)]
MOUTH = [(-0.76, -0.10), (-0.36, -0.03), (-0.22, -0.16), (-0.33, -0.25), (-0.62, -0.36), (-0.66, -0.22)]
NECK = [(0.13, -0.10), (0.20, 0.05), (0.25, 0.18), (0.33, 0.20), (0.42, 0.10), (0.48, -0.10), (0.50, -0.30), (0.50, -0.50), (0.53, -0.70), (0.58, -1.0), (-0.10, -1.0), (-0.10, -0.70), (-0.07, -0.60), (-0.02, -0.50), (0.05, -0.42), (0.13, -0.30)]
BELLY = [(0.05, -0.21), (0.13, -0.21), (0.13, -0.30), (0.05, -0.42), (-0.02, -0.50), (-0.07, -0.60), (-0.10, -0.70), (-0.10, -1.0), (-0.34, -1.0), (-0.34, -0.75), (-0.20, -0.55), (-0.05, -0.38), (0.03, -0.30)]
UT = [(-0.72, -0.128), (-0.63, -0.128), (-0.60, -0.105), (-0.57, -0.09), (-0.50, -0.065), (-0.45, -0.045), (-0.40, -0.04), (-0.365, -0.045), (-0.37, -0.07), (-0.44, -0.10), (-0.55, -0.175), (-0.60, -0.20), (-0.66, -0.215), (-0.72, -0.21)]
LT = [(-0.61, -0.19), (-0.585, -0.195), (-0.555, -0.25), (-0.50, -0.215), (-0.44, -0.165), (-0.39, -0.125), (-0.345, -0.09), (-0.33, -0.11), (-0.38, -0.15), (-0.44, -0.20), (-0.50, -0.265), (-0.545, -0.30), (-0.60, -0.32), (-0.625, -0.31)]
L[inpoly(FACE, x, z)] = 0
L[inpoly(MOUTH, x, z) & (ay < 0.21)] = 0                               # tongue and the inside of the mouth
L[(((x + 0.30) / 0.21) ** 2 + (ay / 0.185) ** 2 < 1) & (z > 0.25 + 0.35 * ay) & (z < 0.405 - 2.2 * ay * ay)] = 0   # forehead dome
L[(ay < 0.05) & (x < -0.2) & (z > 0.0) & (z < 0.40)] = 0               # bridge of the nose
L[inpoly(NECK, x, z)] = 0
L[inpoly(BELLY, x, z) & (ay < 0.24)] = 1                              # golden chest plates (cream here would cost a filament swap on every layer of the head)
L[(inpoly(UT, x, z) | inpoly(LT, x, z)) & (ay > 0.09) & (vside | vfront)] = 1          # golden fangs
eye = ((x + 0.385) / 0.052) ** 2 + ((z - 0.168) / 0.042) ** 2
L[(eye < 1) & vside & (ay > 0.1)] = 1                                  # golden eyes, dark pupils
L[(((x + 0.395) / 0.027) ** 2 + ((z - 0.168) / 0.031) ** 2 < 1) & vside & (ay > 0.1)] = 3
# whiskers are gold: faces that came from the whisker tubes
wm = wh.to_mesh(); s2 = o3d.t.geometry.RaycastingScene(); s2.add_triangles(o3d.core.Tensor(np.asarray(wm.vert_properties)[:, :3].astype(np.float32)), o3d.core.Tensor(np.asarray(wm.tri_verts).astype(np.uint32)))
q = s2.compute_closest_points(o3d.core.Tensor(c.astype(np.float32)))["points"].numpy(); L[np.linalg.norm(q - c, axis=1) < 2e-3] = 1
# tidy: majority vote, then remove specks
t2 = trimesh.Trimesh(V, F, process=False); adj = t2.face_adjacency; area = t2.area_faces
for _ in range(2):
    votes = np.zeros((len(L), 4)); np.add.at(votes, (adj[:, 0], L[adj[:, 1]]), 1); np.add.at(votes, (adj[:, 1], L[adj[:, 0]]), 1); votes[np.arange(len(L)), L] += 1.5; L = votes.argmax(1).astype(np.int8)
print("label areas", [round(area[L == k].sum(), 3) for k in range(4)], "faces", len(F))
np.savez("h2.npz", V=V, F=F, L=L)
