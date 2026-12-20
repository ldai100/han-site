# Step C: body centerline from medial points (mean-shift from a rough side-view path), smooth, save spine.npz
import numpy as np
from scipy.spatial import cKDTree
from scipy.interpolate import CubicSpline
from PIL import Image, ImageDraw
md = np.load("medial.npz"); Mp, R = md["M"], md["T"] / 2
rough = np.array([(-9,113),(0,110),(5,101),(3,91),(-7,82),(-19,75),(-28,68),(-30,60),(-26,52),(-15,47),(-5,50),(5,55),(15,57),(24,54),(31,51),(38,54),(43,60),(46,68),(45,76)], float)
# dense init
t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(rough, axis=0), axis=1))]; cs = CubicSpline(t, rough)
tt = np.linspace(0, t[-1], 90); P2 = cs(tt)
ok = R > 3.0; Mk, Rk = Mp[ok], R[ok]
tree2 = cKDTree(Mk[:, [0, 2]]); tree3 = cKDTree(Mk)
P = np.zeros((len(P2), 3))
for i, p in enumerate(P2):
    j = tree2.query_ball_point(p, 5.0); P[i] = [p[0], np.median(Mk[j, 1]) if j else 0, p[1]]
for it in range(25):
    tan = np.gradient(P, axis=0); tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    Q = P.copy()
    for i in range(len(P)):
        j = tree3.query_ball_point(P[i], 5.0)
        if len(j) < 20: continue
        w = Rk[j] ** 2; mu = (Mk[j] * w[:, None]).sum(0) / w.sum()
        dlt = mu - P[i]; dlt -= tan[i] * (dlt @ tan[i]); Q[i] = P[i] + 0.7 * dlt
    Q[1:-1] = 0.25 * Q[:-2] + 0.5 * Q[1:-1] + 0.25 * Q[2:]
    P = Q
# resample uniformly by arc length (0.5 mm)
s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; cs3 = CubicSpline(s, P)
ss = np.arange(0, s[-1], 0.5); C = cs3(ss)
# radius along spine: median medial radius nearby
nb = [tree3.query_ball_point(c, 4.0) for c in C]
rad = np.array([np.median(Rk[j]) if len(j) else np.nan for j in nb])
idx = np.arange(len(rad)); good = np.isfinite(rad); rad = np.interp(idx, idx[good], rad[good])
k = 31; rad = np.convolve(np.pad(rad, k // 2, mode="edge"), np.ones(k) / k, mode="valid")
print("spine length mm", round(ss[-1], 1), "radius", rad[::40].round(1))
np.savez("spine.npz", C=C, s=ss, r=rad)
im = Image.open("medial.png").convert("RGB"); dr = ImageDraw.Draw(im); S = 8
dr.line([(int((c[0] + 70) * S), int((155 - c[2]) * S)) for c in C], fill=(0, 0, 0), width=4)
for i in range(0, len(C), 40): dr.text((int((C[i, 0] + 70) * S) + 6, int((155 - C[i, 2]) * S)), f"{ss[i]:.0f} y{C[i,1]:.0f}", fill=(0, 0, 0))
im.save("spine.png")
