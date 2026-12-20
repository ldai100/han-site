import sys, numpy as np
d = np.load(sys.argv[1]); V, F, L = d["V"].astype(np.float32), d["F"], d["L"]
V = V - [(V[:,0].min()+V[:,0].max())/2 - 128, (V[:,1].min()+V[:,1].max())/2 - 128, V[:,2].min()]
gold = int(sys.argv[3], 16); r, g, b = gold >> 19 & 31, gold >> 11 & 31, gold >> 3 & 31
packed = np.where(L == 1, r | g << 5 | b << 10, 0x8000).astype(np.uint16)
tri = V[F]; n = np.cross(tri[:,1]-tri[:,0], tri[:,2]-tri[:,0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
rec = np.zeros(len(F), dtype=[("n","<f4",3),("v","<f4",(3,3)),("a","<u2")]); rec["n"], rec["v"], rec["a"] = n, tri, packed
hdr = bytearray(80); hdr[:6] = b"COLOR="; hdr[6:10] = bytes([255,0,255,255])
open(sys.argv[2], "wb").write(bytes(hdr) + np.uint32(len(F)).tobytes() + rec.tobytes()); print(sys.argv[2], len(F))
