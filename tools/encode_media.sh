#!/usr/bin/env bash
# Re-create everything in media/ from the original files, which live in the project repos, not here.
#
# Clips: H.264 (high profile, yuv420p), max 1280 px wide, 30 fps, no audio, +faststart, 5-10 s, under ~3 MB.
# The script prints every output size at the end.
#
# Usage: FFMPEG=/path/to/ffmpeg ROCKY=~/dev/rocky-chicken-rl THESIS=~/dev/thesis \
#        PICKPLACE=~/dev/siemens_work/g1-pickplace tools/encode_media.sh
set -euo pipefail

FFMPEG=${FFMPEG:-ffmpeg}
ROCKY=${ROCKY:-$HOME/dev/rocky-chicken-rl}
THESIS=${THESIS:-$HOME/dev/thesis}
PICKPLACE=${PICKPLACE:-$HOME/dev/siemens_work/g1-pickplace}
OUT=$(cd "$(dirname "$0")/.." && pwd)/media
mkdir -p "$OUT"

X264=(-c:v libx264 -profile:v high -pix_fmt yuv420p -preset slow -crf 25 -movflags +faststart -an)

# poster OUT.mp4 TIME -> OUT.jpg (a frame of the encoded clip, so it always matches)
poster() { "$FFMPEG" -v error -y -ss "$2" -i "$1" -frames:v 1 -q:v 3 "${1%.mp4}.jpg"; }

# Rocky vs. the Chicken: run-in catch (model_100), the first 5.17 s of the recording. It ends with the duck held up;
# the page rests on that frame, then starts again. The colour tags make browsers show the sky as exactly #468ad6,
# the colour around the clip in style.css; untagged, Chrome shifts it.
# The run tracks a motion retargeted from LAFAN1 (CC BY-NC-ND 4.0); credited on the page. The owner's decision
# to share one short clip of it is recorded in rocky-chicken-rl ADR-006 (addendum 2026-12-05).
# The recording has a 64 px caption banner at the top with internal run notes: cropped off.
"$FFMPEG" -v error -y -ss 0 -t 5.17 \
  -i "$ROCKY/docs/assets/videos/isaac_sonic-lafan1-rl__run-in-catch-lift_1x_model100_catch.mp4" \
  -vf "crop=1280:656:0:64,fps=30,scale='min(1280,iw)':-2:flags=lanczos" "${X264[@]}" \
  -bsf:v h264_metadata=colour_primaries=1:transfer_characteristics=13:matrix_coefficients=1 "$OUT/rocky.mp4"
poster "$OUT/rocky.mp4" 4.9

# Thesis: RLinf eval videos (2x2 grid of 4 envs, start state 0, two episodes per slot of 240 frames).
# Second half (frame 242 on) = tasks 4-7. SFT left, RL right, 8 px white gap.
R6=$THESIS/vla-rl-sae-interp/data/step6/videos
"$FFMPEG" -v error -y -i "$R6/sft/video/eval/seed_0/0.mp4" -i "$R6/rl/video/eval/seed_0/0.mp4" \
  -filter_complex "[0]pad=iw+8:ih:0:0:white[l];[l][1]hstack=inputs=2,trim=start_frame=242:end_frame=483,setpts=PTS-STARTPTS,fps=30,scale='min(1280,iw)':-2:flags=lanczos[v]" \
  -map "[v]" "${X264[@]}" -crf 23 "$OUT/vla.mp4"
poster "$OUT/vla.mp4" 5

# Pick-and-place (Siemens): one simulation frame from experiment 05, the hand closing on the part.
# Source is a 3x2 grid of 640x360 frames; take the middle frame of the bottom row.
python3 -I - "$PICKPLACE" "$OUT" <<'EOF'
import sys
from PIL import Image
src, out = sys.argv[1:]
im = Image.open(f"{src}/analysis/experiments/05_balance_policy/c3_pick_stiff_waist_follow_waist.jpg").convert("RGB")
im.crop((640, 360, 1280, 720)).save(f"{out}/pickplace.jpg", quality=88, optimize=True, progressive=True)
EOF

for f in "$OUT"/*; do printf '%8d  %s\n' "$(stat -c %s "$f")" "media/${f##*/}"; done
