#!/bin/bash
# What stands far away from the clock's island never loads on the booking site, so it is not shipped there either.
# Run from the repo root after slim-dist.sh, on a time-only build.
set -e
cd dist
rm -rf areas blackFriday career christmas easter jukebox lab projects social behindTheScene/*.webp
rm -rf draco/gltf
# The game reads its decoders from draco/ and basis/, not the copies that three.js brings along
rm -f assets/draco_* assets/basis_transcoder-*

# Background music: 320 kbps is a lot for something this quiet
if command -v ffmpeg >/dev/null; then
    for f in sounds/musics/*.mp3; do
        ffmpeg -v error -y -i "$f" -map 0:a -map_metadata -1 -c:a libmp3lame -b:a 96k "$f.tmp.mp3" && mv "$f.tmp.mp3" "$f"
    done
else
    echo "No ffmpeg here: the music stays large."
fi
