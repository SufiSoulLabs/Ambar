#!/usr/bin/env bash
# Build, pack, verify (touch.py + seam-preserving LODs), and render verification + silhouette-proof
# sheets for AMBAR's redesigned Kavi (Option C: Monsoon Ascetic) and Storm-Warden / Iron-Ringer
# (Option A: Bell-Foundry Marshal).
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
AMBAR="$(cd "$HERE/.." && pwd)"
WORK="${1:-/home/antigravity/work-ambar}"
PY="$WORK/py/bin/python"
BUILD="$WORK/hero_build"
MESHOPT="$WORK/node_modules/meshoptimizer"
ACTORS="$AMBAR/actors"

mkdir -p "$BUILD" "$ACTORS" "$HERE/renders"

echo "=== 1. Building calibrated Kavi (Option C) & heavier veteran Warden (Option A) bodies ==="
"$PY" "$HERE/build_body.py" \
  "$WORK/anny/anny/data/mpfb2" \
  "$WORK/anny/anny/data/faceunits01/targets/faceunits" \
  "$BUILD/kavi_body.npz" --variant kavi

"$PY" "$HERE/build_body.py" \
  "$WORK/anny/anny/data/mpfb2" \
  "$WORK/anny/anny/data/faceunits01/targets/faceunits" \
  "$BUILD/warden_body.npz" --variant warden

echo "=== 2. Rendering Kavi Option C & Warden Option A veteran face + mask break textures ==="
"$PY" "$HERE/face.py" "$ACTORS/hero-face.webp" "$BUILD/hero-face.png"
"$PY" "$HERE/warden_face.py" "$ACTORS/warden-face.webp" "$ACTORS/warden-break.webp" "$BUILD/warden-face.png"

echo "=== 3. Exporting rigged & animated Kavi and Storm-Warden (with 3D warden-mask) GLBs ==="
"$PY" "$HERE/export_hero.py" --character kavi --body "$BUILD/kavi_body.npz" --out "$BUILD/kavi.glb"
"$PY" "$HERE/export_hero.py" --character warden --body "$BUILD/warden_body.npz" --out "$BUILD/warden.glb"

echo "=== 4. Packing compact gzip+base64 ES modules ==="
"$PY" -c '
import base64, gzip, sys
b64 = base64.b64encode(gzip.compress(open(sys.argv[1], "rb").read(), 9)).decode()
name = sys.argv[3]
open(sys.argv[2], "w").write(f"export const {name} = \"{b64}\";\nexport default {name};\n")
print(f"Packed {sys.argv[2]} ({len(b64):,} b64 chars)")
' "$BUILD/kavi.glb" "$ACTORS/hero-data.js" "HERO"

"$PY" -c '
import base64, gzip, sys
b64 = base64.b64encode(gzip.compress(open(sys.argv[1], "rb").read(), 9)).decode()
name = sys.argv[3]
open(sys.argv[2], "w").write(f"export const {name} = \"{b64}\";\nexport default {name};\n")
print(f"Packed {sys.argv[2]} ({len(b64):,} b64 chars)")
' "$BUILD/warden.glb" "$ACTORS/warden-data.js" "WARDEN"

echo "=== 5. Generating seam-preserving meshoptimizer LODs (<= 32k Kavi / <= 25k Warden) ==="
node "$HERE/lite.mjs" "$BUILD/kavi.glb" "$MESHOPT" "$ACTORS/hero-lite.js" --target-tris 25000 --export-name LITE
node "$HERE/lite.mjs" "$BUILD/warden.glb" "$MESHOPT" "$ACTORS/warden-lite.js" --target-tris 25000 --export-name WARDEN_LITE

echo "=== 6. Running touch.py strict 0.0 mm limb-overlap check across ALL 84 clips & poses ==="
"$PY" "$HERE/touch.py" "$ACTORS/hero-data.js" --threshold 0.0 --fail-above 0.0
"$PY" "$HERE/touch.py" "$ACTORS/warden-data.js" --threshold 0.0 --fail-above 0.0

echo "=== 7. Rendering Blender verification + silhouette_proof.png contact sheets ==="
"$PY" "$HERE/render_sheets.py"

echo "=== DONE ==="
ls -lh "$ACTORS/hero-data.js" "$ACTORS/hero-lite.js" "$ACTORS/warden-data.js" "$ACTORS/warden-lite.js" \
       "$ACTORS/hero-face.webp" "$ACTORS/warden-face.webp" "$ACTORS/warden-break.webp" \
       "$HERE/renders/"*.png
