#!/bin/sh
set -eu
cd "$(dirname "$0")"
node prepare.mjs
../dist/venv/bin/python ../audio/funk.py flip
../dist/venv/bin/python ../audio/mix.py
node_modules/.bin/remotion render Riffle ../dist/draft.mp4 --scale=0.6666666666666666 --crf=18 --concurrency=5 --audio-bitrate=256k --overwrite
# Mux directly from the lossless mix to avoid padding at the tail.
ffmpeg -loglevel error -y -i ../dist/draft.mp4 -i public/pocket-mix.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -movflags +faststart -t "$(node -p 'const c=require("../cues.json");c.frames/c.fps')" ../dist/Riffle-Flip-v4.mp4
