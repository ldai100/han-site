# Coiling dragon, built in code: body swept along a spine with carved scales and belly plates, spine crest,
# cloud column, plinth.  Labels: 0 body colour, 1 gold, 2 cream, 3 dark.  Gold and dark are kept to short height bands
# (plinth, head) because every layer that mixes three colours costs a filament swap.  Saves g1.npz (V,F,L) + spine.
import os, numpy as np, manifold3d as M, open3d as o3d
from scipy.interpolate import CubicSpline
rng = np.random.default_rng(7)
def pol(phi, r, z): a = np.radians(phi); return np.array([r * np.cos(a), r * np.sin(a), z])
# spine control points, tail -> head.  (position, dorsal hint)
C = [pol(278, 50, 60), pol(252, 47, 41), pol(215, 40, 27), pol(165, 33, 20), pol(95, 30, 21), pol(20, 29, 27), pol(-60, 27, 36),
     pol(-135, 23, 46), pol(-205, 21, 56), pol(-275, 22, 66), pol(-345, 27, 76), pol(-400, 33, 88), pol(-455, 30, 101), pol(-510, 20, 112)]
Hn = [np.array([c[0], c[1], 0.0]) / np.hypot(c[0], c[1]) + np.array([0, 0, 1.1]) for c in C]
EH = np.array([-0.5, 0.866, 0.0]); ZU = np.array([0, 0, 1.0])       # neck: swings up out of the coil and ends upright under the head
PB = C[-1] + 11.0 * EH + 13.0 * ZU                                   # where the head's neck base sits (before the 5 mm lift)
C += [PB - 2.5 * EH - 8.0 * ZU, PB, PB + 5.0 * ZU]
Hn += [EH + 0.4 * ZU, EH, EH]
C = np.array(C)[::-1]; Hn = np.array(Hn)[::-1]                    # head -> tail
t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]
cs = CubicSpline(t, C); hs = CubicSpline(t, Hn / np.linalg.norm(Hn, axis=1, keepdims=True))
tt = np.linspace(0, t[-1], 6000); P = cs(tt); sl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; LEN = sl[-1]
DS = 0.32; NS = int(LEN / DS); NA = 144
s = np.linspace(0, LEN, NS); ts = np.interp(s, sl, tt); P = cs(ts); T = cs(ts, 1); T /= np.linalg.norm(T, axis=1, keepdims=True)
N = hs(ts); N -= (N * T).sum(1, keepdims=True) * T; N /= np.linalg.norm(N, axis=1, keepdims=True); B = np.cross(T, N)
print("spine length", round(LEN, 1), "rings", NS)
# radius along the body (s=0 at the head end)
u = s / LEN
R = 8.6 * np.clip(1 - np.clip((u - 0.62) / 0.38, 0, 1) ** 1.7 * 0.74, 0, 1) * (1.0 + 0.14 * np.clip(1 - u / 0.10, 0, 1) ** 1.5)
th = (np.arange(NA) + 0.5) / NA * 2 * np.pi                         # 0 = dorsal, pi = belly
S, TH = np.meshgrid(s, th, indexing="ij"); RR = R[:, None] * np.ones_like(TH)
dth = np.abs(((TH + np.pi) % (2 * np.pi)) - np.pi)                  # angle from dorsal, 0..pi
BEL = np.radians(118)                                               # belly starts this far from dorsal
# --- scales: staggered rows, free edge toward the tail
SLEN, NAR = 4.6, 13
def scales(S, TH): return scales_g(S, TH, SLEN, NAR)
def scales_g(S, TH, SLEN, NAR):
    h = np.zeros_like(S)
    arc = (TH if True else 0)
    for back in (0, 1, 2):
        row = np.floor(S / SLEN) - back; y = (S - row * SLEN) / SLEN                 # 0..3 along the scale
        off = (row % 2) * 0.5; col = np.floor(TH / (2 * np.pi) * NAR * 2 / 2 - off + 0.5)
        x = (TH / (2 * np.pi) * NAR - off - col) * 2                                   # -1..1 across
        Ly = 2.15; yy = y / Ly
        edge = 1 - (np.abs(x) ** 2.2 + np.clip(yy, 0, 2) ** 3.0) ** (1 / 2.2)         # >0 inside, rounded tip
        prof = (0.18 + 0.82 * np.clip(yy, 0, 1) ** 0.8) * (1 - 0.25 * x * x)
        ridge = 0.12 * np.exp(-(x / 0.16) ** 2) * np.clip(yy, 0, 1)
        hh = np.where((edge > 0) & (y >= 0), (prof + ridge) * np.clip(edge / 0.10, 0, 1) ** 0.6, 0)
        h = np.maximum(h, hh)
    return h
hsc = scales(S, TH) * 1.15 * (RR / 8.6) ** 0.5
# --- belly plates: wide overlapping bands
PL = 4.2; yb = (S % PL) / PL
hbel = 0.85 * (yb ** 0.7) * np.clip((1 - yb) / 0.10, 0, 1) ** 0.5
wb = np.clip((dth - BEL) / np.radians(7), 0, 1); wb = wb * wb * (3 - 2 * wb)
flat = 1 - 0.10 * wb                                                 # belly a touch flatter
disp = (1 - wb) * hsc + wb * hbel + 0.35 * np.exp(-((dth - BEL) / np.radians(5)) ** 2)   # raised seam between flank and belly
fade = np.clip(s / 6, 0, 1)[:, None] * np.clip((LEN - s) / 5, 0, 1)[:, None]            # smooth where head / tail tuft attach
Rg = RR * flat * (1 + 0.06 * np.cos(2 * TH)) + disp * fade
prof = np.load("neckprof.npy")                                        # the head's neck outline: flare the body out to meet it
capf = 1.08 + 0.42 * np.clip((dth - np.radians(50)) / np.radians(40), 0, 1)
wn = np.clip((22 - s) / 16, 0, 1); wn = wn * wn * (3 - 2 * wn)
Rg = Rg + wn[:, None] * np.clip(np.minimum(prof[None, :] - 1.3, RR * capf) - RR, 0, None)      # added under the scales, so the relief stays
X = P[:, None, :] + (Rg * np.cos(TH))[..., None] * N[:, None, :] + (Rg * np.sin(TH))[..., None] * B[:, None, :]
def grid_mesh(X):
    n, m = X.shape[:2]; V = X.reshape(-1, 3); i = np.arange(n - 1)[:, None] * m; a = np.arange(m)[None, :]; b = (a + 1) % m
    F = np.concatenate([np.stack([i + a, i + b, i + m + b], -1).reshape(-1, 3), np.stack([i + a, i + m + b, i + m + a], -1).reshape(-1, 3)])
    V = np.vstack([V, X[0].mean(0), X[-1].mean(0)]); c0, c1 = n * m, n * m + 1; a = np.arange(m); b = (a + 1) % m
    F = np.vstack([F, np.c_[b, a, np.full(m, c0)], np.c_[(n - 1) * m + a, (n - 1) * m + b, np.full(m, c1)]])
    mm = M.Manifold(M.Mesh(vert_properties=V.astype(np.float32), tri_verts=F.astype(np.uint32)))
    if mm.volume() < 0: mm = M.Manifold(M.Mesh(vert_properties=V.astype(np.float32), tri_verts=F[:, ::-1].astype(np.uint32)))
    return mm
body = grid_mesh(X); print("body", body.status(), body.num_tri(), round(body.volume()))
def frame(sv): i = int(np.clip(np.searchsorted(s, sv), 0, NS - 1)); return P[i], T[i], N[i], B[i], R[i]
def place(mm, o, ex, ey, ez):                                       # local x,y,z -> world
    A = np.c_[ex, ey, ez, o]; return mm.transform(A.tolist() if False else A)
# --- spine crest: flame-shaped fins leaning toward the tail
fins = []
sv = 22.0
while sv < LEN - 14:
    o, Tt, Nn, Bb, r = frame(sv); k = r / 8.6; hgt = (7.2 + 1.6 * np.sin(sv * 0.9)) * k ** 0.8; ln = 7.5 * k ** 0.6
    pts = [(-0.55 * ln, -1.5), (-0.35 * ln, hgt * 0.35), (0.05 * ln, hgt * 0.72), (0.62 * ln, hgt), (0.40 * ln, hgt * 0.55), (0.52 * ln, hgt * 0.18), (0.50 * ln, -1.5)]
    cs2 = M.CrossSection([pts]); cs2 = cs2 if cs2.area() > 0 else M.CrossSection([pts[::-1]])
    th_ = 2.0 * k ** 0.5
    f = cs2.extrude(th_, n_divisions=2, scale_top=(1, 1)).translate((0, 0, -th_ / 2))     # local: x along body (toward tail), y up, z across
    # taper thickness toward the top
    f = f.warp(lambda v: (v[0], v[1], v[2] * (1 - 0.62 * np.clip(v[1] / hgt, 0, 1))))
    fins.append(place(f, o + Nn * (r * 1.02), Tt, Nn, Bb)); sv += ln * 0.92
crest = M.Manifold.batch_boolean(fins, M.OpType.Add); print("fins", len(fins), crest.status())
# --- generic swept tube with optional scales: ctrl points -> smooth path, parallel-transport frame
def sweep(ctrl, radfn, slen=None, nar=9, ds=0.3, na=72, sx=1.0, sy=1.0, hsc=0.7, n0=None):
    ctrl = np.array(ctrl, float); tq = np.r_[0, np.cumsum(np.linalg.norm(np.diff(ctrl, axis=0), axis=1))]; sp = CubicSpline(tq, ctrl)
    q = np.linspace(0, tq[-1], max(8, int(tq[-1] / ds))); Pq = sp(q); Tq = sp(q, 1); Tq /= np.linalg.norm(Tq, axis=1, keepdims=True)
    n = np.cross(Tq[0], [0.3, 0.5, 0.8]) if n0 is None else np.array(n0, float); Nq = []
    for Ti in Tq: n = n - (n @ Ti) * Ti; n /= np.linalg.norm(n); Nq.append(n.copy())
    Nq = np.array(Nq); Bq = np.cross(Tq, Nq); uu = q / tq[-1]; rr = np.array([radfn(x) for x in uu])
    a_ = (np.arange(na) + 0.5) / na * 2 * np.pi; Sq, Aq = np.meshgrid(q, a_, indexing="ij")
    h = scales_g(Sq, Aq, slen, nar) * hsc * np.clip(rr / 3.5, 0.4, 1.2)[:, None] * np.clip(uu / 0.08, 0, 1)[:, None] * np.clip((1 - uu) / 0.06, 0, 1)[:, None] if slen else 0
    Rg_ = rr[:, None] + h
    Xq = Pq[:, None, :] + (Rg_ * sx * np.cos(Aq))[..., None] * Nq[:, None, :] + (Rg_ * sy * np.sin(Aq))[..., None] * Bq[:, None, :]
    return grid_mesh(Xq)
# --- legs: shoulder, elbow, wrist, palm, three toes forward and one back, each ending in a talon
def ball(c, r): return M.Manifold.sphere(float(r), 24).translate(tuple(map(float, c)))
def chain(pr): bs = [ball(c, r) for c, r in pr]; return M.Manifold.batch_boolean([M.Manifold.batch_hull([bs[i], bs[i + 1]]) for i in range(len(bs) - 1)], M.OpType.Add)
legs, talons, efin = [], [], []
def leg(sv, sg, reach=0.0, lift=0.0, sc=1.0):
    o, Tt, Nn, Bb, r = frame(sv); fw, ou, dn = -Tt, sg * Bb, -Nn
    L = lambda f, q, d: o + fw * f * sc + ou * (0.70 * r + q * sc) + dn * d * sc
    sh, el, wr, pa = L(0, 0, 0.30 * r), L(-5.5, 7.5, 1.0 - lift), L(4.5 + reach, 10.0, 9.0 - 2 * lift), L(7.5 + 1.6 * reach, 10.5, 11.5 - 3 * lift)
    mid1 = (sh + el) / 2 + ou * 1.2 * sc - dn * 0.8 * sc; mid2 = (el + wr) / 2 + ou * 1.0 * sc - fw * 0.6 * sc
    rad = lambda x: r * float(np.interp(x, [0, 0.18, 0.42, 0.52, 0.72, 1.0], [0.62, 0.60, 0.44, 0.40, 0.42, 0.27]))
    legs.append(sweep([sh - ou * 0.35 * r, sh, mid1, el, mid2, wr], rad, slen=2.5, nar=9, hsc=0.6))
    legs.append(chain([(wr, 0.27 * r), (pa, 0.36 * r)]))
    fin = M.CrossSection([[(-0.5, -1.0), (1.5, -1.0), (5.5, 1.2), (3.2, 1.6), (6.5, 4.6), (2.6, 3.6), (0.5, 6.0), (-0.6, 2.5)][::-1]])
    fin = fin if fin.area() > 0 else M.CrossSection([[(-0.5, -1.0), (1.5, -1.0), (5.5, 1.2), (3.2, 1.6), (6.5, 4.6), (2.6, 3.6), (0.5, 6.0), (-0.6, 2.5)]])
    efin.append(place(fin.extrude(1.7).translate((0, 0, -0.85)).scale((sc, sc, 1)), el, -fw, (-dn * 0.5 + ou * 0.6) / np.linalg.norm(-dn * 0.5 + ou * 0.6), np.cross(-fw, (-dn * 0.5 + ou * 0.6) / np.linalg.norm(-dn * 0.5 + ou * 0.6))))   # elbow flame
    for ang, ln in ((-38, 1.0), (-8, 1.12), (24, 1.0), (160, 0.8)):
        a = np.radians(ang); d = fw * np.cos(a) + ou * np.sin(a)
        k1 = pa + d * 4.2 * ln * sc - dn * 0.6 * sc; k2 = pa + d * 7.6 * ln * sc + dn * 1.3 * sc; tip = pa + d * 9.8 * ln * sc + dn * 5.0 * sc
        legs.append(chain([(pa, 0.30 * r), (k1, 0.23 * r), ((k1 + k2) / 2 - dn * 0.1, 0.17 * r), (k2, 0.20 * r)]))
        talons.append(chain([(k2, 0.17 * r), (k2 + (tip - k2) * 0.55 + d * 0.5, 0.11 * r), (tip, 0.05 * r)]))
FRONT, HIND = float(os.environ.get("FRONT", 78)), float(os.environ.get("HIND", 262))
leg(FRONT, 1, reach=2.5, lift=1.5, sc=1.08); leg(FRONT, -1, sc=1.08); leg(HIND, 1, sc=1.1); leg(HIND, -1, sc=1.1)
legs = M.Manifold.batch_boolean(legs, M.OpType.Add); talons = M.Manifold.batch_boolean(talons + efin, M.OpType.Add); print("legs", legs.status(), "talons", talons.status())
# --- tail tuft: a fan of S-curved flame blades
wisps = []; o, Tt, Nn, Bb, r = frame(LEN); o = P[-1]
for j, (da, db, ln, cv) in enumerate([(0.0, 0.0, 26, 1.0), (0.45, 0.25, 20, -1.0), (-0.45, 0.2, 19, 1.0), (0.15, -0.5, 18, -1.0), (0.85, -0.1, 14, 1.0), (-0.85, -0.15, 13, -1.0), (0.0, 0.75, 13, 1.0)]):
    d0 = Tt + Nn * da + Bb * db; d0 /= np.linalg.norm(d0); side = Nn * np.cos(j * 1.3) + Bb * np.sin(j * 1.3); side -= (side @ d0) * d0; side /= np.linalg.norm(side)
    ctrl = [o - Tt * 4 + d0 * (ln * q) + side * cv * ln * 0.16 * np.sin(q * 2 * np.pi * 0.85) for q in np.linspace(0, 1, 7)]
    wisps.append(sweep(ctrl, lambda x: 0.35 + 2.9 * np.sin(np.pi * min(1.0, 0.12 + x * 0.88)) ** 0.8 * (1 - x) ** 0.55, ds=0.4, na=28, sx=1.0, sy=0.55, n0=side))
tuft = M.Manifold.batch_boolean(wisps, M.OpType.Add); print("tuft", tuft.status())
# --- cloud column: billows (smooth blend of balls), each outer billow carved with a spiral curl
balls = []
for z in np.arange(11, 100, 4.6):
    rc = 13.5 - 3.0 * (z / 100) ** 2
    n = 4
    a0 = rng.uniform(0, 2 * np.pi)
    for k in range(n):
        a = a0 + k * 2 * np.pi / n + rng.uniform(-0.3, 0.3); br = rng.uniform(6.2, 9.0); rr = rc - br * 0.35 + rng.uniform(-1, 1.5)
        balls.append((rr * np.cos(a), rr * np.sin(a), z + rng.uniform(-1.2, 1.2), br))
for a in np.arange(0, 360, 36):                                      # a skirt of billows on the plinth
    balls.append((*pol(a + rng.uniform(-8, 8), rng.uniform(23, 31), rng.uniform(10, 13))[:3], rng.uniform(6.5, 9.5)))
balls = np.array(balls)
def sdf(x, y, z):
    d = np.sqrt((balls[:, 0] - x) ** 2 + (balls[:, 1] - y) ** 2 + (balls[:, 2] - z) ** 2) - balls[:, 3]
    k = 0.9; return float(-k * np.log(np.exp(-np.clip(d, -20, 40) / k).sum()) * -1)
cloud = M.Manifold.level_set(sdf, [-46, -46, 0, 46, 46, 112], 0.7, 0.0)
cm = cloud.to_mesh(); CV = np.asarray(cm.vert_properties)[:, :3].astype(np.float64); CF = np.asarray(cm.tri_verts)
dall = np.linalg.norm(CV[:, None, :] - balls[None, :, :3], axis=2) - balls[None, :, 3]; bi = dall.argmin(1); bb = balls[bi]
v = CV - bb[:, :3]; ax = np.c_[bb[:, 0], bb[:, 1], np.zeros(len(bb))]; ax /= np.linalg.norm(ax, axis=1, keepdims=True) + 1e-9
e1 = np.cross(ax, [0, 0, 1.0]); e2 = np.cross(ax, e1); along = (v * ax).sum(1)
px, py = (v * e1).sum(1), (v * e2).sum(1); rho = np.hypot(px, py) / bb[:, 3]; alp = np.arctan2(py, px) * np.where(bi % 2 == 0, 1, -1)
ph = (rho / 0.36 - alp / (2 * np.pi)) % 1.0; g = np.exp(-((ph - 0.5) / 0.17) ** 2)                  # groove along a spiral
second = np.sort(dall, axis=1)[:, 1]                                                                 # fade near the joins between billows
wgt = np.clip(along / bb[:, 3] * 2.5, 0, 1) * np.clip((0.98 - rho) / 0.15, 0, 1) * np.clip(second / 1.5, 0, 1) * np.clip(rho / 0.12, 0, 1)
nrm = v / (np.linalg.norm(v, axis=1, keepdims=True) + 1e-9)
CV2 = CV - nrm * (1.25 * g * wgt)[:, None]
cloud = M.Manifold(M.Mesh(vert_properties=CV2.astype(np.float32), tri_verts=CF)).trim_by_plane((0, 0, 1), 7.5); print("cloud", cloud.status(), cloud.num_tri(), round(cloud.volume()))
# --- plinth: a turned stand with a raised key-fret band (z -5..8; the whole model is lifted 5 mm at the end)
NP, CELL = 32, 8; NT = NP * CELL * 4; Z0, ZC, RB, RELIEF, RH = -5.0, 8.0, 41.0, 0.8, 0.72
FRET = np.array([[1,1,1,1,1,1,1,0],[0,0,0,0,0,0,1,0],[1,1,1,1,1,0,1,0],[1,0,0,0,1,0,1,0],[1,0,1,1,1,0,1,0],[1,0,0,0,0,0,1,0],[1,1,1,1,1,1,1,0]])
zb0 = Z0 + 4.0 + (ZC - 3.2 - Z0 - 4.0 - 7 * RH) / 2
prof = [(r, Z0) for r in np.arange(2.5, 42.6, 2.5)] + [(42.9, Z0), (43.5, Z0 + 0.6), (43.5, Z0 + 2.0), (43.2, Z0 + 2.6), (41.6, Z0 + 3.8), (RB, Z0 + 4.0)]
prof += [(RB, zb0 - 0.02)] + [(RB, zb0 + (j + 0.5) * RH / 4) for j in range(28)] + [(RB, zb0 + 7 * RH + 0.02)]
prof += [(RB, ZC - 3.2), (43.0, ZC - 1.9), (43.0, ZC - 0.8), (42.6, ZC - 0.2), (42.0, ZC)] + [(r, ZC) for r in np.arange(40.0, 1.0, -2.5)]
tp = (np.arange(NT) + 0.5) / NT * 2 * np.pi; rings = []
for r, z in prof:
    rr = np.full(NT, float(r)); j = (z - zb0) / (RH / 4)
    if 0 <= j < 28 and r == RB and abs(j - np.floor(j) - 0.5) < 1e-6: rr = rr + RELIEF * FRET[6 - int(j) // 4][(np.arange(NT) // 4) % CELL]
    rings.append(np.c_[rr * np.cos(tp), rr * np.sin(tp), np.full(NT, z)])
plinth = grid_mesh(np.array(rings)); print("plinth", plinth.status(), plinth.num_tri())
parts = [("body", body, None), ("crest", crest, 2), ("cloud", cloud, 2), ("plinth", plinth, 1), ("legs", legs, 0), ("talons", talons, 2), ("tuft", tuft, 2)]
parts = [(n_, m_.translate((0, 0, 5.0)), l_) for n_, m_, l_ in parts]; P = P + [0, 0, 5.0]
out = M.Manifold.batch_boolean([p[1] for p in parts], M.OpType.Add)
pc = out.decompose(); pc.sort(key=lambda p: -p.volume()); print("pieces", [round(p.volume()) for p in pc[:4]]); out = pc[0]
m = out.to_mesh(); V2 = np.asarray(m.vert_properties)[:, :3].astype(np.float64); F2 = np.asarray(m.tri_verts).astype(np.int64); c2 = V2[F2].mean(1)
def near(mm, pts):
    x = mm.to_mesh(); sc = o3d.t.geometry.RaycastingScene(); sc.add_triangles(o3d.core.Tensor(np.asarray(x.vert_properties)[:, :3].astype(np.float32)), o3d.core.Tensor(np.asarray(x.tri_verts).astype(np.uint32)))
    q = sc.compute_closest_points(o3d.core.Tensor(pts.astype(np.float32))); return np.linalg.norm(q["points"].numpy() - pts, axis=1)
D = np.stack([near(p[1], c2) for p in parts], 1); w = D.argmin(1); L2 = np.array([p[2] or 0 for p in parts])[w]
# body faces: belly = cream (by angle around the nearest spine point)
bf = np.where(w == 0)[0]
from scipy.spatial import cKDTree
_, si = cKDTree(P).query(c2[bf]); dv = c2[bf] - P[si]; ang = np.arctan2((dv * B[si]).sum(1), (dv * N[si]).sum(1)); L2[bf] = np.where(np.abs(ang) > BEL, 2, 0)
print("out", out.status(), "faces", len(F2), "vol", round(out.volume()), "bbox", V2.min(0).round(1), V2.max(0).round(1), "label counts", np.bincount(L2))
np.savez("g2.npz", V=V2, F=F2, L=L2, P=P, T=T, N=N, B=B, R=R, s=s, PB=PB + [0, 0, 5.0], EH=EH)
# print parts: solid colour bodies that do not overlap (each on its own filament), belly painted on the dragon part
def arr(mm): x = mm.to_mesh(); return np.asarray(x.vert_properties)[:, :3].astype(np.float64), np.asarray(x.tri_verts).astype(np.int64)
pm = {n_: m_ for n_, m_, _ in parts}
dragon = pm["body"] + pm["legs"]; cream = (pm["crest"] + pm["cloud"] + pm["talons"] + pm["tuft"]) - dragon; gold = pm["plinth"] - dragon - cream
Vd, Fd = arr(dragon); cd = Vd[Fd].mean(1); _, si = cKDTree(P).query(cd); dv = cd - P[si]; ang = np.arctan2((dv * B[si]).sum(1), (dv * N[si]).sum(1))
Ld = np.where((np.abs(ang) > BEL) & (near(pm["body"], cd) < 0.02), 2, 0)
Vc, Fc = arr(cream); Vg, Fg = arr(gold); print("parts: dragon", dragon.status(), len(Fd), "cream", cream.status(), len(Fc), "gold", gold.status(), len(Fg))
np.savez("g2p.npz", V0=Vd, F0=Fd, L0=Ld, E0=1, V1=Vc, F1=Fc, E1=3, V2=Vg, F2=Fg, E2=2)
