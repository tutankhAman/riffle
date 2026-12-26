#!/bin/sh
set -eu
cd "$(dirname "$0")/../dist"
f=Riffle-Final-1080p60.mp4
ffprobe -v error -show_entries stream=codec_name,width,height,pix_fmt,sample_rate,channels,r_frame_rate,nb_frames,duration:format=duration,size "$f"
ffmpeg -hide_banner -nostats -i "$f" -af loudnorm=I=-14:TP=-1.5:print_format=summary -f null - 2>&1 | grep -E 'Input Integrated|Input True Peak'
hold=$(node -p 'require("../cues.json").shots.hold')
ffmpeg -hide_banner -nostats -i "$f" -vf "trim=start_frame=$hold,freezedetect=n=-50dB:d=1.48" -an -f null - 2>&1 | grep freeze_start
ffmpeg -v error -xerror -y -i "$f" -vf "select='not(mod(n,30))',scale=384:216,tile=6x15:padding=3:color=white" -frames:v 1 -q:v 2 Riffle-Final-frames.jpg
