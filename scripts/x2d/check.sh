#!/bin/bash
# Slices the shop's figures with Bambu Studio's own Bambu Lab X2D profile, prints time and grams
# (so we know they really print on our printer), and re-makes the ready-to-print projects
# (public/print-files/*-x2d.gcode.3mf).
# Needs Bambu Studio installed (brew install --cask bambu-studio). Run: npm run check-x2d
H="$(cd "$(dirname "$0")/../.." && pwd)"
T="${TMPDIR:-/tmp}/han-x2d"
B="/Applications/BambuStudio.app/Contents/MacOS/BambuStudio"
python3 -I "$H/scripts/x2d/profiles.py" "$T" || exit 1

slice() { # file process colors outdir [extra...]
  local f="$1" proc="$2" colors="$3" o="$4"; shift 4
  local n fil fm i
  n=$(echo "$colors" | tr ';' '\n' | wc -l | tr -d ' ')
  fil="$T/pla.json"; i=1
  while [ "$i" -lt "$n" ]; do fil="$fil;$T/pla.json"; i=$((i+1)); done
  fm=$(python3 -I "$H/scripts/x2d/flush_matrix.py" "$n")
  rm -rf "$o"; mkdir -p "$o"
  "$B" --slice 0 --load-settings "$T/machine.json;$T/$proc" --load-filaments "$fil" --filament-colour "$colors" \
    --flush-volumes-matrix "$fm" --wipe-tower-x 30 --wipe-tower-y 205 --outputdir "$o" "$@" "$f" > "$o/log.txt" 2>&1
  local r tm g
  r=$(python3 -I -c 'import json,sys; d=json.load(open(sys.argv[1])); print("OK" if d.get("return_code")==0 else "FAILED: "+str(d.get("error_string")))' "$o/result.json" 2>/dev/null || echo "FAILED (crashed)")
  tm=$(grep -m1 "total estimated time" "$o/plate_1.gcode" 2>/dev/null | sed 's/.*total estimated time: //')
  g=$(grep -m1 "total filament weight" "$o/plate_1.gcode" 2>/dev/null | sed 's/.*: //')
  printf "%-28s %-10s %-14s %s g\n" "$(basename "$f")" "$r" "$tm" "$g"
}

PF="$H/public/print-files"
slice "$H/incoming/dragon3d.3mf" figure.json "#B91C1C;#F5B82E" "$T/out/dragon3d" --export-3mf dragon3d-x2d.gcode.3mf
slice "$H/incoming/deer3d.3mf" figure.json "#8B5A2B;#F3E6C8;#1F1F1F" "$T/out/deer3d" --export-3mf deer3d-x2d.gcode.3mf
cp "$T/out/dragon3d/dragon3d-x2d.gcode.3mf" "$T/out/deer3d/deer3d-x2d.gcode.3mf" "$PF/" 2>/dev/null
