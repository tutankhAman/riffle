#!/bin/sh
set -eu
cd "$(dirname "$0")"
node_modules/.bin/remotion render Riffle ../dist/master-video.mp4 --scale=1 --crf=14 --muted --pixel-format=yuv420p --concurrency=5 --overwrite
# Mux directly from the lossless mix to avoid padding at the tail.
ffmpeg -loglevel error -y -i ../dist/master-video.mp4 -i public/pocket-mix.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 320k -movflags +faststart -t "$(node -p 'const c=require("../cues.json");c.frames/c.fps')" ../dist/Riffle-Final-1080p60.mp4
