# Step F2: add the designed parts. fix1.npz -> final2.npz
#  - a round plinth with a carved key-fret band replaces the cloud mound
#  - a fourth toe on each front foot (the back feet already have four)
#  - a straight, forked dragon tongue
import os, numpy as np, manifold3d as M, open3d as o3d
d = np.load("fix1.npz"); V, F, L = d["V"], d["F"], d["L"]
ZC = float(os.environ.get("ZC", 17.6)); CX, CY = -5.0, -1.0
mf = M.Manifold(M.Mesh(vert_properties=V.astype(np.float32), tri_verts=F.astype(np.uint32)))
mf = mf.trim_by_plane((0, 0, 1), ZC - 0.3)
# low flaps beside the back feet that read as extra toes: shave them off so every foot has four
for x, y, r in [(17.5, -30.5, 9.0), (16.5, 29.5, 9.0), (18.5, -2.5, 6.5)]:
    mf = mf - M.Manifold.cylinder(3.0, r, r, 96).translate((x, y, ZC - 0.5))

def loft(rings, close0, close1):
    """rings: (n, m, 3) array of closed rings; ends closed with a fan to the ring's mean."""
    n, m, _ = rings.shape; P = rings.reshape(-1, 3); T = []
    for i in range(n - 1):
        a = i * m + np.arange(m); b = i * m + (np.arange(m) + 1) % m; c = a + m; e = b + m
        T.append(np.c_[a, b, e]); T.append(np.c_[a, e, c])
    P = np.vstack([P, rings[0].mean(0), rings[-1].mean(0)]); i0, i1 = n * m, n * m + 1
    a = np.arange(m); b = (a + 1) % m
    T.append(np.c_[b, a, np.full(m, i0)]); T.append(np.c_[(n - 1) * m + a, (n - 1) * m + b, np.full(m, i1)])
    T = np.vstack(T); mm = M.Manifold(M.Mesh(vert_properties=P.astype(np.float32), tri_verts=T.astype(np.uint32)))
    if mm.volume() < 0: mm = M.Manifold(M.Mesh(vert_properties=P.astype(np.float32), tri_verts=T[:, ::-1].astype(np.uint32)))
    return mm

# --- plinth: a turned stand. profile (radius, height), then a raised key-fret band between the mouldings
NP, CELL = 34, 8                                  # fret repeats around, cells per repeat
NT = NP * CELL * 4                                # 4 samples per cell
FRET = np.array([[1,1,1,1,1,1,1,0],
                 [0,0,0,0,0,0,1,0],
                 [1,1,1,1,1,0,1,0],
                 [1,0,0,0,1,0,1,0],
                 [1,0,1,1,1,0,1,0],
                 [1,0,0,0,0,0,1,0],
                 [1,1,1,1,1,1,1,0]])
RB, RELIEF = 43.5, 0.8
zb0 = (ZC - 3.0 - 4.6 - 7.0) / 2 + 4.6            # fret band is 7 mm tall, centred between the mouldings
prof = [(45.4, 0.0), (46.0, 0.6), (46.0, 2.2), (45.8, 2.7), (45.2, 3.1), (43.9, 4.4), (RB, 4.6)]
prof += [(RB, zb0 - 0.02)] + [(RB, zb0 + (j + 0.5) * 0.25) for j in range(28)] + [(RB, zb0 + 7.02)]
prof += [(RB, ZC - 4.1), (45.5, ZC - 2.1), (45.5, ZC - 0.9), (45.3, ZC - 0.4), (44.9, ZC - 0.1), (44.3, ZC)] + [(r, ZC) for r in np.arange(42.0, 1.0, -2.5)]   # rings across the top keep its triangles small
th = (np.arange(NT) + 0.5) / NT * 2 * np.pi
rings = []
for r, z in prof:
    rr = np.full(NT, r)
    j = (z - zb0) / 0.25
    if 0 <= j < 28 and r == RB and abs(j - np.floor(j) - 0.5) < 1e-6:
        row = 6 - int(j) // 4                      # FRET row 0 is the top
        rr = rr + RELIEF * FRET[row][(np.arange(NT) // 4) % CELL]
    rings.append(np.c_[CX + rr * np.cos(th), CY + rr * np.sin(th), np.full(NT, z)])
plinth = loft(np.array(rings), True, True); print("plinth", plinth.status(), round(plinth.volume()), plinth.num_tri())

# --- toes: chains of rounded cones
def chain(pts):
    segs = []
    for (a, ra), (b, rb) in zip(pts[:-1], pts[1:]):
        segs.append((M.Manifold.sphere(ra, 40).translate(tuple(a)) + M.Manifold.sphere(rb, 40).translate(tuple(b))).hull())
    return M.Manifold.batch_boolean(segs, M.OpType.Add)
TOES = [[((-16.3, 21.0, 20.3), 2.6), ((-15.2, 27.0, 20.15), 2.45), ((-14.2, 31.2, 19.75), 2.3), ((-13.6, 33.9, 18.9), 1.6), ((-13.35, 35.4, 17.8), 0.6)],
        [((-16.0, -23.5, 20.3), 2.6), ((-15.3, -29.2, 20.15), 2.45), ((-14.5, -33.4, 19.75), 2.3), ((-14.0, -36.1, 18.9), 1.6), ((-13.8, -37.6, 17.8), 0.6)]]
toes = M.Manifold.batch_boolean([chain(t) for t in TOES], M.OpType.Add).trim_by_plane((0, 0, 1), ZC - 0.3)

# --- tongue: a dragon's tongue. long, slim and straight, splitting into a two-pronged fork that lifts a little at the tips
T0 = np.array([-39.0, -2.3, 0.0]); TIPX = float(os.environ.get("TIPX", -65.0)); SL = float(os.environ.get("TSL", 0.12))
FKX = float(os.environ.get("FKX", -58.5))                                   # where the fork starts
zat = lambda x: 97.3 + SL * (x + 48.5)
T0[2] = zat(T0[0]); TF = np.array([FKX, -2.3, zat(FKX)])
ax = (TF - T0); LEN = np.linalg.norm(ax); ax /= LEN; side = np.array([0, 1.0, 0]); up = np.cross(side, ax); up *= np.sign(up[2])
NM = 40; u = (np.arange(NM) + 0.5) / NM * 2 * np.pi; cu, su = np.cos(u), np.sin(u)
AW, BT = float(os.environ.get("TW", 1.7)), float(os.environ.get("TT", 0.8)) # half-width and half-thickness at the fork
rings = []
for i in range(41):
    s = i / 40
    a = AW + 1.0 * (1 - s); b = BT + 0.45 * (1 - s)
    w = a * cu; h = b * su - np.where(su > 0, 0.30 * np.exp(-(w / (0.30 * a)) ** 2), 0)   # shallow groove along the top
    rings.append(T0 + ax * (s * LEN) + w[:, None] * side + h[:, None] * up)
tongue = loft(np.array(rings), True, True)
PL = (FKX - TIPX) / abs(ax[0]) + 1.0
for sg in (1, -1):
    rings = []
    for i in range(31):
        t = i / 30
        cen = TF + ax * (t * PL - 1.0) + side * sg * (AW / 2 + float(os.environ.get("SPLAY", 1.9)) * t ** 1.4) + up * (1.3 * t ** 2)
        a = (AW / 2 - 0.17) * (1 - t) ** 0.75 + 0.22; b = (BT - 0.24) * (1 - t) ** 0.6 + 0.22
        rings.append(cen + (a * cu)[:, None] * side + (b * su)[:, None] * up)
    tongue = tongue + loft(np.array(rings), True, True)
print("tongue", tongue.status(), round(tongue.volume(), 1))

out = mf + plinth + toes + tongue
parts = out.decompose(); parts.sort(key=lambda p: -p.volume()); print("pieces", [round(p.volume(), 2) for p in parts[:5]]); out = parts[0]
m = out.to_mesh(); V2, F2 = np.asarray(m.vert_properties)[:, :3].astype(np.float64), np.asarray(m.tri_verts).astype(np.int64)
c2 = V2[F2].mean(1)
def near(Vs, Fs, pts):
    s = o3d.t.geometry.RaycastingScene(); s.add_triangles(o3d.core.Tensor(Vs.astype(np.float32)), o3d.core.Tensor(Fs.astype(np.uint32)))
    q = s.compute_closest_points(o3d.core.Tensor(pts.astype(np.float32))); return np.linalg.norm(q["points"].numpy() - pts, axis=1), q["primitive_ids"].numpy()
def mesh_of(mm): x = mm.to_mesh(); return np.asarray(x.vert_properties)[:, :3], np.asarray(x.tri_verts)
dist, pid = near(V, F, c2); L2 = L[pid].copy(); new = dist > 0.1; L2[new] = 0
dp, _ = near(*mesh_of(plinth), c2); L2[dp < 0.02] = 1                      # plinth: gold
dt, _ = near(*mesh_of(tongue), c2); L2[dt < 0.02] = 1                      # tongue: gold
dto, _ = near(*mesh_of(toes), c2); ontoe = dto < 0.02
L2[ontoe] = 0
# gold talon on every toe (16 of them): the last couple of millimetres at each tip
TIPS = [(-28, 33.5), (-36, 23.5), (-35, 12.5), (-13.35, 35.4), (-35.5, -10.5), (-36, -23.5), (-27.5, -35), (-13.8, -37.6),
        (0.0, 32.6), (-1.7, 22.7), (-0.8, 13.6), (7.2, 3.6), (7.2, -4.7), (0.0, -15.8), (-1.8, -24.0), (0.3, -34.3)]
tp = np.c_[np.array(TIPS), np.full(len(TIPS), ZC + 0.9)]
dtip = np.min(np.linalg.norm(c2[:, None, :] - tp[None], axis=2), axis=1) if len(c2) < 1 else None
from scipy.spatial import cKDTree
dtip, _ = cKDTree(tp).query(c2)
L2[(dp >= 0.02) & (dtip < float(os.environ.get("TALON", 2.6))) & (c2[:, 2] < ZC + 5)] = 1
print("out", out.status(), "faces", len(F2), "vol", round(out.volume()), "genus", out.genus(), "gold share", round(L2.mean(), 3), "bbox", V2.min(0).round(1), V2.max(0).round(1))
np.savez("final2.npz", V=V2, F=F2, L=L2)
