#!/bin/bash
# Drop files the live site never requests, so each deploy ships only what visitors load.
# Run from the repo root after `npm run build`. Pass --dry to just list.
set -e
cd dist
dry=$1
gone=0
drop() { gone=$((gone + $(stat -c%s "$1"))); [ "$dry" = "--dry" ] && echo "  $1" || rm "$1"; }

# Source models whose -compressed twin is what the game loads (vehicles are swapped in raw by the Konami code, keep them)
for f in $(find . -name "*.glb" ! -name "*-compressed.glb" ! -path "./vehicle/*"); do
    [ -f "${f%.glb}-compressed.glb" ] && drop "$f"
done

# Source textures whose .ktx twin is what the game loads
for f in $(find . -name "*.png" ! -path "./favicons/*"); do
    [ -f "${f%.png}.ktx" ] && drop "$f"
done

# UI images: the page only references the .webp versions
for f in $(find ./ui -name "*.png"); do
    [ -f "${f%.png}.webp" ] && drop "$f"
done

# Draco encoders are for building models, the browser only decodes
for f in $(find ./draco -name "*encoder*"); do drop "$f"; done

# Raw audio
for f in $(find . -name "*.wav"); do drop "$f"; done

echo "Slimmed dist by $((gone / 1024 / 1024)) MB"
