# Builds flat Bambu Studio settings files for the Bambu Lab X2D (0.4 mm nozzle) from the profiles that
# ship inside Bambu Studio, so its command line can slice our toys exactly like the app would.
# usage: python3 -I scripts/x2d/profiles.py <output folder>
import json, os, sys

ROOT = "/Applications/BambuStudio.app/Contents/Resources/profiles/BBL"
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
index = {}
for kind in ("machine", "process", "filament"):
    for folder, _, files in os.walk(os.path.join(ROOT, kind)):
        for f in files:
            if f.endswith(".json"):
                try:
                    d = json.load(open(os.path.join(folder, f)))
                except ValueError:
                    continue
                if "name" in d:
                    index[(kind, d["name"])] = d

def flat(kind, name):  # follow the "inherits" chain, then pull in the "include" templates
    d = index[(kind, name)]
    merged = dict(flat(kind, d["inherits"])) if d.get("inherits") else {}
    # The X2D keeps its start / end / layer-change / filament-change G-code in separate template files listed
    # under "include". Skipping them leaves the generic base G-code in the sliced file, which is not what the
    # printer needs (no nozzle selection or filament loading at the start).
    for inc in d.get("include", []):
        t = flat(kind, inc)
        merged.update({k: v for k, v in t.items() if k not in ("name", "type", "instantiation", "setting_id", "from")})
    merged.update(d)
    merged.pop("inherits", None)
    merged.pop("include", None)
    return merged

machine = flat("machine", "Bambu Lab X2D 0.4 nozzle")
json.dump(machine, open(os.path.join(out, "machine.json"), "w"))
SUPPORTS = {"enable_support": "1", "support_type": "tree(auto)", "support_on_build_plate_only": "1"}
for name, fn, extra in [("0.20mm Standard @BBL X2D", "standard.json", {}),
                        ("0.16mm Standard @BBL X2D", "figure.json", SUPPORTS),
                        ("0.20mm Standard @BBL X2D", "figure20.json", SUPPORTS)]:   # tall figures: 0.2 mm keeps the print under a day
    d = flat("process", name)
    d.update(extra)
    json.dump(d, open(os.path.join(out, fn), "w"))
pla = flat("filament", "Bambu PLA Basic @BBL X2D 0.4 nozzle")
# The X2D has two different nozzles (direct drive + Bowden); the filament must list both, or
# Bambu Studio's command line can't put a color on the second nozzle.
pla["filament_extruder_variant"] = machine["printer_extruder_variant"]
pla.pop("filament_extruder_compatibility", None)
json.dump(pla, open(os.path.join(out, "pla.json"), "w"))
print("X2D profiles written to", out)
