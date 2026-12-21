# outline of the head's neck where it is cut, as radius by angle (0 = back of the neck), so the body can flare to meet it
import numpy as np, manifold3d as M
K, ZCUT, CX, NA = 35.0, -0.72, 0.11, 144
d = np.load("h1.npz"); b = M.Manifold(M.Mesh(vert_properties=d["V"].astype(np.float32), tri_verts=d["F"].astype(np.uint32)))
polys = b.slice(ZCUT + 0.004).to_polygons(); p = np.asarray(max(polys, key=len)); p = np.vstack([p, p[:1]])
# densify the outline, then take the largest radius in each angle bin
q = np.vstack([p[i] + (p[i + 1] - p[i]) * t for i in range(len(p) - 1) for t in np.linspace(0, 1, 6)[:-1, None]])
ang = np.arctan2(q[:, 1], q[:, 0] - CX); r = np.hypot(q[:, 0] - CX, q[:, 1]) * K
th = (np.arange(NA) + 0.5) / NA * 2 * np.pi; prof = np.zeros(NA)
for i, t in enumerate(th):
    dlt = np.abs(((ang - t + np.pi) % (2 * np.pi)) - np.pi); k = dlt < np.pi / NA * 1.5; prof[i] = r[k].max() if k.any() else np.nan
prof = np.where(np.isnan(prof), np.nanmedian(prof), prof); prof = 0.5 * (prof + prof[::-1])          # symmetric left/right
print("radius mm: back", prof[0].round(1), "side", prof[NA // 4].round(1), "front", prof[NA // 2].round(1), "min", prof.min().round(1), "max", prof.max().round(1))
np.save("neckprof.npy", prof)
