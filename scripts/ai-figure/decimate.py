# Smaller copy of a labeled mesh for the shop's 3D preview; labels come from the nearest full-size face.
# Long triangles (flat areas) are then cut up so the baked shadows and color borders stay smooth there;
# the result is a triangle soup, which is fine for a preview.
import sys, numpy as np, open3d as o3d
d = np.load(sys.argv[1]); V, F, L = d["V"], d["F"], d["L"]
m = o3d.geometry.TriangleMesh(o3d.utility.Vector3dVector(V), o3d.utility.Vector3iVector(F))
s = m.simplify_quadric_decimation(int(sys.argv[3]))
T = np.asarray(s.vertices)[np.asarray(s.triangles)]                     # (n, 3, 3)
MAXE = float(sys.argv[4]) if len(sys.argv) > 4 else 3.0
for _ in range(12):
    e = np.linalg.norm(T - np.roll(T, -1, axis=1), axis=2); k = e.argmax(1); big = e.max(1) > MAXE
    if not big.any(): break
    B = T[big]; kb = k[big]; i = np.arange(len(B))
    a, b, c = B[i, kb], B[i, (kb + 1) % 3], B[i, (kb + 2) % 3]; mid = (a + b) / 2
    T = np.concatenate([T[~big], np.stack([a, mid, c], 1), np.stack([mid, b, c], 1)])
V2 = T.reshape(-1, 3); F2 = np.arange(len(V2)).reshape(-1, 3)
sc = o3d.t.geometry.RaycastingScene(); sc.add_triangles(o3d.core.Tensor(V.astype(np.float32)), o3d.core.Tensor(F.astype(np.uint32)))
L2 = L[sc.compute_closest_points(o3d.core.Tensor(T.mean(1).astype(np.float32)))["primitive_ids"].numpy()].astype(np.int8)
print("preview faces", len(F2))
np.savez(sys.argv[2], V=V2, F=F2, L=L2)
