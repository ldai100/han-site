#!/bin/bash
# Slices the shop's figures with Bambu Studio's own Bambu Lab X2D profile, prints time and grams
# (so we know they really print on our printer), and re-makes the ready-to-print projects
# (public/print-files/*-x2d.gcode.3mf).
# Needs Bambu Studio installed (brew install --cask bambu-studio). Run: npm run check-x2d
# ONLY=automaton, ONLY=figures (dragon and deer) or ONLY=tidekeeper slices just that group.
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
AU="$H/incoming/automaton"
if [ -z "$ONLY" ] || [ "$ONLY" = automaton ]; then
  # The Flapping Dragon kit: 3 plates. Bambu Studio arranges each plate itself (--arrange 1).
  slice "$AU/automaton-wings.3mf" figure.json "#B91C1C;#F5B82E" "$T/out/automaton-wings" --arrange 1 --export-3mf automaton-wings-x2d.gcode.3mf
  slice "$AU/automaton-body.3mf" figure.json "#B91C1C;#F5B82E" "$T/out/automaton-body" --arrange 1 --export-3mf automaton-body-x2d.gcode.3mf
  slice "$AU/automaton-castle.3mf" standard.json "#9CA3AF;#D97706" "$T/out/automaton-castle" --arrange 1 --export-3mf automaton-castle-x2d.gcode.3mf
  for p in wings body castle; do cp "$T/out/automaton-$p/automaton-$p-x2d.gcode.3mf" "$PF/" 2>/dev/null; done
fi
[ "$ONLY" = automaton ] && exit 0
# One site file can be 25 MiB at most. A bigger sliced file is stored in pieces (.part1, .part2, ...) and the
# Worker sends them as one download (joinedPrintFile in src/index.js).
publish() { # sliced-file
  local g="$1" n i f; n="$(basename "$1")"
  rm -f "$PF/$n" "$PF/$n".part*
  if [ -f "$g" ] && [ "$(stat -f %z "$g" 2>/dev/null || stat -c %s "$g")" -lt 25500000 ]; then
    cp "$g" "$PF/"
  elif [ -f "$g" ]; then
    split -b 20m "$g" "$PF/$n.x"; i=1
    for f in "$PF/$n".x*; do mv "$f" "$PF/$n.part$i"; i=$((i+1)); done
    echo "$n: over 25 MiB, stored in $((i-1)) pieces"
  else
    echo "$n: slicing failed, no print file made"
  fi
}
if [ "$ONLY" != tidekeeper ]; then
# The dragon: 4 filaments (picked colour, gold, cream, dark) at 0.2 mm layers, because it is 190 mm tall.
DC="#B91C1C;#F5B82E;#F3E6C8;#2B211D"
slice "$H/incoming/dragon3d.3mf" figure20.json "$DC" "$T/out/dragon3d" --export-3mf dragon3d-x2d.gcode.3mf
slice "$H/incoming/deer3d.3mf" figure.json "#8B5A2B;#F3E6C8;#1F1F1F" "$T/out/deer3d" --export-3mf deer3d-x2d.gcode.3mf
cp "$T/out/deer3d/deer3d-x2d.gcode.3mf" "$PF/" 2>/dev/null
rm -f "$PF"/dragon3d-x2d.3mf
publish "$T/out/dragon3d/dragon3d-x2d.gcode.3mf"
fi

# Tidekeeper Dragon: our own Bambu Studio project, painted in 4 filaments. It is sliced exactly as saved
# (its own X2D settings: 0.20 mm, 2 walls, lightning infill, tree supports; filament 3 on the second nozzle, the rest on the first).
TK="$H/incoming/tidekeeper/tidekeeper.3mf"
if [ -f "$TK" ] && { [ -z "$ONLY" ] || [ "$ONLY" = tidekeeper ]; }; then
  o="$T/out/tidekeeper"; rm -rf "$o"; mkdir -p "$o"
  "$B" --slice 0 --outputdir "$o" --export-3mf tidekeeper-x2d.gcode.3mf "$TK" > "$o/log.txt" 2>&1
  printf "%-28s %-10s %-14s %s g\n" "tidekeeper.3mf" \
    "$(python3 -I -c 'import json,sys; d=json.load(open(sys.argv[1])); print("OK" if d.get("return_code")==0 else "FAILED: "+str(d.get("error_string")))' "$o/result.json" 2>/dev/null || echo "FAILED (crashed)")" \
    "$(grep -m1 "total estimated time" "$o/plate_1.gcode" 2>/dev/null | sed 's/.*total estimated time: //')" \
    "$(grep -m1 "total filament weight" "$o/plate_1.gcode" 2>/dev/null | sed 's/.*: //')"
  publish "$o/tidekeeper-x2d.gcode.3mf"
  cp "$TK" "$PF/tidekeeper-x2d.3mf"   # the project too, for re-slicing when an order's colors need other purge amounts
fi
