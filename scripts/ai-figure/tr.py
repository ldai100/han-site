import sys, shutil
from gradio_client import Client, handle_file
from huggingface_hub import get_token
try:
    c = Client("trellis-community/TRELLIS", token=get_token(), verbose=False)
    c.predict(api_name="/start_session")
    img = c.predict(image=handle_file(sys.argv[1]), api_name="/preprocess_image")
    shutil.copy(img, sys.argv[2] + "-pre.png")
    r = c.predict(image=handle_file(img), multiimages=[], seed=int(sys.argv[3]), ss_guidance_strength=7.5, ss_sampling_steps=12, slat_guidance_strength=3, slat_sampling_steps=12,
                  multiimage_algo="stochastic", mesh_simplify=0.9, texture_size=2048, api_name="/generate_and_extract_glb")
    print("OK", r)
    for x in r:
        p = x.get("path") if isinstance(x, dict) else x
        if isinstance(p, str) and p.endswith(".glb"): shutil.copy(p, sys.argv[2] + ".glb"); print("saved", sys.argv[2] + ".glb")
except Exception as e:
    print("ERR", type(e).__name__, repr(e)[:500])
