# Smaller copy of a labeled mesh for the shop's 3D preview; labels come from the nearest full-size face.
import sys, numpy as np, open3d as o3d
from scipy.spatial import cKDTree
d = np.load(sys.argv[1]); V, F, L = d["V"], d["F"], d["L"]
m = o3d.geometry.TriangleMesh(o3d.utility.Vector3dVector(V), o3d.utility.Vector3iVector(F))
s = m.simplify_quadric_decimation(int(sys.argv[3])); s.compute_triangle_normals()
V2, F2 = np.asarray(s.vertices), np.asarray(s.triangles)
c = V[F].mean(1); c2 = V2[F2].mean(1)
_, j = cKDTree(c).query(c2, k=5)
L2 = (L[j].mean(1) > 0.5).astype(np.int8)
print("preview faces", len(F2))
np.savez(sys.argv[2], V=V2, F=F2, L=L2)
