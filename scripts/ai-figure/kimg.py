import sys, shutil
from gradio_client import Client
from huggingface_hub import get_token
c = Client(sys.argv[4], token=get_token(), verbose=False)
prompt = open(sys.argv[1]).read().strip()
for seed in sys.argv[3].split(","):
    try:
        r = c.predict(prompt=prompt, seed=int(seed), randomize_seed=False, width=1024, height=1024, guidance_scale=4.5, num_inference_steps=28, api_name="/infer")
        src = r[0] if isinstance(r,(list,tuple)) else r
        if isinstance(src, dict): src = src.get("path") or src.get("url")
        out = f"{sys.argv[2]}-{seed}.webp"; shutil.copy(src, out); print("OK", out)
    except Exception as e:
        print("ERR", seed, repr(e)[:400])
