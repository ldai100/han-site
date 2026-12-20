import sys, shutil
from gradio_client import Client, handle_file
from huggingface_hub import get_token
c = Client(sys.argv[4] if len(sys.argv) > 4 else "tencent/Hunyuan3D-2.1", token=get_token(), verbose=False)
try:
    r = c.predict(image=handle_file(sys.argv[1]), mv_image_front=None, mv_image_back=None, mv_image_left=None, mv_image_right=None,
                  steps=30, guidance_scale=5.0, seed=1234, octree_resolution=int(sys.argv[3]), check_box_rembg=True, num_chunks=8000, randomize_seed=False,
                  api_name="/" + (sys.argv[5] if len(sys.argv) > 5 else "generation_all"))
    print("OK", str(r)[:1500])
    for i, x in enumerate(r if isinstance(r, (list, tuple)) else [r]):
        q = x.get("value", x) if isinstance(x, dict) else x
        q = q.get("path") if isinstance(q, dict) else q
        if isinstance(q, str) and q.endswith((".glb", ".obj", ".ply")): shutil.copy(q, f"{sys.argv[2]}-{i}{q[q.rfind('.'):]}"); print("saved", i, q)
except Exception as e:
    print("ERR", type(e).__name__, repr(e)[:600])
