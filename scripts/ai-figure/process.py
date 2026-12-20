# AI mesh (GLB with texture) -> clean Z-up mm mesh + per-face color labels (0 body, 1 gold).
import sys, numpy as np, trimesh, colorsys
from trimesh.remesh import subdivide
src, out, H = sys.argv[1], sys.argv[2], float(sys.argv[3] if len(sys.argv) > 3 else 150)
m = trimesh.load(src).to_geometry()
tex = np.asarray(m.visual.material.baseColorTexture.convert("RGB")).astype(np.float32) / 255
V, F, UV = m.vertices.copy(), m.faces.copy(), m.visual.uv.copy()
# Y-up -> Z-up, scale to H mm
V = np.c_[V[:, 0], -V[:, 2], V[:, 1]]
s = H / (V[:, 2].max() - V[:, 2].min()); V = (V - [0, 0, V[:, 2].min()]) * s
print("scale", s)
# subdivide (on unmerged mesh, carrying uv) until edges <= ~0.7mm
for it in range(int(sys.argv[4]) if len(sys.argv) > 4 else 2):
    el = np.linalg.norm(V[F[:, 1]] - V[F[:, 0]], axis=1)
    big = np.nonzero(el > 0.7)[0]
    if len(big) < len(F) * 0.02: break
    V, F, attr = subdivide(V, F, vertex_attributes={"uv": UV}); UV = attr["uv"]
    print("subdiv", it, len(F))
# sample texture at 4 points per face
h, w = tex.shape[:2]
def samp(uv):
    x = np.clip((uv[:, 0] % 1) * (w - 1), 0, w - 1).astype(int); y = np.clip((1 - uv[:, 1] % 1) * (h - 1), 0, h - 1).astype(int)
    return tex[y, x]
cols = np.mean([samp((UV[F[:, 0]] * a + UV[F[:, 1]] * b + UV[F[:, 2]] * c)) for a, b, c in [(1/3,1/3,1/3),(.6,.2,.2),(.2,.6,.2),(.2,.2,.6)]], axis=0)
hsv = np.array([colorsys.rgb_to_hsv(*c) for c in cols])
hue, sat, val = hsv[:, 0] * 360, hsv[:, 1], hsv[:, 2]
red = ((hue < 22) | (hue > 330)) & (sat > 0.38)
dark = val < 0.22
lab = np.where(red | dark, 0, 1).astype(np.int8)
# merge vertices (positions only), keep labels
mesh = trimesh.Trimesh(V, F, process=False); mesh.merge_vertices(merge_tex=True, merge_norm=True)
# keep the main body only
comp = trimesh.graph.connected_components(mesh.face_adjacency, nodes=np.arange(len(mesh.faces)), min_len=1)
comp = sorted(comp, key=len, reverse=True); keep = np.zeros(len(mesh.faces), bool); keep[comp[0]] = True
print("dropped faces", (~keep).sum(), "in", len(comp) - 1, "pieces")
mesh.update_faces(keep); lab = lab[keep]; mesh.remove_unreferenced_vertices()
# smooth labels: majority vote over neighbors, then flip islands smaller than N faces
adj = mesh.face_adjacency
for _ in range(3):
    votes = np.zeros((len(lab), 2)); np.add.at(votes, (adj[:, 0], lab[adj[:, 1]]), 1); np.add.at(votes, (adj[:, 1], lab[adj[:, 0]]), 1)
    votes[np.arange(len(lab)), lab] += 1.5
    lab = votes.argmax(1).astype(np.int8)
for L in (0, 1):
    same = adj[(lab[adj[:, 0]] == L) & (lab[adj[:, 1]] == L)]
    for c in trimesh.graph.connected_components(same, nodes=np.nonzero(lab == L)[0], min_len=1):
        if len(c) < 60: lab[c] = 1 - L
print("faces", len(mesh.faces), "gold share", lab.mean().round(3), "watertight", mesh.is_watertight, "extents", mesh.extents.round(1))
np.savez(out, V=mesh.vertices, F=mesh.faces, L=lab)
