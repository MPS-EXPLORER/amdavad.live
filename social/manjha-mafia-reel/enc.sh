#!/bin/bash
# enc.sh name startframe nframes
S=/tmp/claude-0/s/281097845495/scratchpad
n=$1; s=$2; k=$3
ffmpeg -loglevel error -y -framerate 30 -start_number $s -i $S/rec/frames6/$n/%04d.jpg -frames:v $k -vf "tpad=stop_mode=clone:stop=2,format=yuv420p" -frames:v $k -c:v libx264 -preset slow -crf 14 -g 30 -movflags +faststart $S/manjha-reel/assets/footage/$n.mp4
