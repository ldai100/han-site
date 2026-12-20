# Step D: carve overlapping carp scales into the trunk, following the spine. base.npz -> scaled.npz
import os, numpy as np, trimesh
from scipy.spatial import cKDTree
from trimesh.remesh import subdivide
d = np.load("base.npz"); V, F = d["V"], d["F"]
V, F = subdivide(V, F)
m = trimesh.Trimesh(V, F, process=False); Nn = np.asarray(m.vertex_normals)
sp = np.load("spine.npz"); C, ss, rad = sp["C"], sp["s"], sp["r"]
T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
Y = np.array([0.0, 1.0, 0.0]); B = np.cross(Y, T); B /= np.linalg.norm(B, axis=1, keepdims=True); Sd = np.cross(T, B)
NS = int(os.environ.get("NS", 16)); ASP = float(os.environ.get("ASP", 0.82)); AMP = float(os.environ.get("AMP", 0.10))
roww = ASP * 2 * np.pi * np.clip(rad, 5, 14) / NS
U = np.r_[0, np.cumsum(0.5 / roww[:-1])]          # row coordinate along the spine (0.5 mm steps)
dist, i = cKDTree(C).query(V)
q = V - C[i]; al = (q * T[i]).sum(1); q -= T[i] * al[:, None]; rho = np.linalg.norm(q, axis=1); e = q / (rho[:, None] + 1e-9)
s = ss[i] + al; u = U[i] + al / roww[i]
th = np.arctan2((e * Sd[i]).sum(1), (e * B[i]).sum(1))          # 0 = belly, +-pi = back
r = rad[i]
def sst(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
S0, S1 = float(os.environ.get("S0", 7)), float(os.environ.get("S1", 163))
hi = 1.22 + 0.45 * sst(s, 30, 45)                      # tight near the mane, looser on the body
w = sst(rho / r, 0.45, 0.62) * (1 - sst(rho / r, hi, hi + 0.25)) * sst((Nn * e).sum(1), 0.25, 0.55)
w *= sst(s, S0, S0 + 7) * (1 - sst(s, S1 - 8, S1)) * sst(np.abs(th), 0.27 * np.pi, 0.36 * np.pi)
w[(al < -0.3) & (i == 0)] = 0; w[(al > 0.3) & (i == len(C) - 1)] = 0
c = th / (2 * np.pi / NS)
L, RR, HW, ROOT = 1.75, 0.95, 0.5, 0.6
h = np.zeros(len(V)); done = np.zeros(len(V), bool); k0 = np.floor(u)
for dk in (-2, -1, 0, 1):
    k = k0 + dk; off = 0.5 * (k % 2); dc = c - off; dc -= np.round(dc); du = u - k
    tip = du - (L - RR)
    inside = (du >= -ROOT) & (du <= L) & ((tip <= 0) | ((tip / RR) ** 2 + (dc / HW) ** 2 <= 1))
    hh = (du + ROOT) / (L + ROOT) - 0.30 * (dc / HW) ** 2 + 0.10 * np.exp(-(dc / 0.13) ** 2) * sst(du, -0.2, 0.6)
    take = inside & ~done; h[take] = hh[take]; done |= take
h[~done] = 0.3
amp = np.clip(AMP * r, 0.5, 1.3)
V2 = V + Nn * (amp * w * (h - 0.5))[:, None]
# ---- limbs: small pebbled scales (3D cellular bumps) where the skin is leg-like ----
md = np.load("medial.npz"); Tb = md["T"]
db = np.load("base.npz"); _, jb = cKDTree(db["V"]).query(V); Rv = Tb[jb] / 2      # medial radius per vertex
PE = np.array(os.environ.get("PEARL", "0,0,0,0").split(","), float)
limb = sst(Rv, 2.3, 3.2) * (1 - sst(Rv, 9.5, 11.5)) * sst(V[:, 2], float(os.environ.get("LZ0", 19)), float(os.environ.get("LZ0", 19)) + 4) * np.maximum(1 - sst(V[:, 2], 58, 64), sst(s, 150, 156) * (dist < 2.2 * r) * (1 - sst(s + 0 * r, 172, 176))) * (1 - np.clip(w * 3, 0, 1))
limb *= sst(np.linalg.norm(V - PE[:3], axis=1), PE[3] + 0.8, PE[3] + 2.0)
CS = float(os.environ.get("CELL", 2.3)); g = V / CS; g0 = np.floor(g); d1 = np.full(len(V), 9.0)
def hsh(a, k): x = np.sin(a[:, 0] * 127.1 + a[:, 1] * 311.7 + a[:, 2] * 74.7 + k * 19.19) * 43758.5453; return x - np.floor(x)
sel = limb > 0.01
for dx in (-1, 0, 1):
    for dy in (-1, 0, 1):
        for dz in (-1, 0, 1):
            cgrid = g0[sel] + [dx, dy, dz]; seed = cgrid + 0.5 + 0.7 * (np.c_[hsh(cgrid, 1), hsh(cgrid, 2), hsh(cgrid, 3)] - 0.5)
            d1[sel] = np.minimum(d1[sel], np.linalg.norm(g[sel] - seed, axis=1))
bump = np.clip(1 - (d1 / 0.62) ** 2, 0, 1)
V2 = V2 + Nn * (float(os.environ.get("LAMP", 0.42)) * limb * (bump - 0.45))[:, None]
print("limb verts", int((limb > 0.5).sum()))
print("verts", len(V), "scaled verts", int((w > 0.5).sum()), "amp", amp[w > 0.5].min().round(2), amp[w > 0.5].max().round(2))
np.savez("scaled.npz", V=V2, F=F, W=w, S=s, TH=th, RHO=rho / r, LIMB=limb)
