#!/usr/bin/env bash
# Re-create everything in media/ from the original files, which live in the project repos, not here.
#
# Clips: H.264 (high profile, yuv420p), max 1280 px wide, 30 fps, no audio, +faststart, 5-10 s, under ~3 MB.
# The script prints every output size at the end.
#
# Usage: FFMPEG=/path/to/ffmpeg ROCKY=~/dev/rocky-chicken-rl THESIS=~/dev/thesis \
#        PICKPLACE=~/dev/siemens_work/g1-pickplace LAB=path/to/vidoes_and_images_siemens tools/encode_media.sh
set -euo pipefail

FFMPEG=${FFMPEG:-ffmpeg}
ROCKY=${ROCKY:-$HOME/dev/rocky-chicken-rl}
THESIS=${THESIS:-$HOME/dev/thesis}
PICKPLACE=${PICKPLACE:-$HOME/dev/siemens_work/g1-pickplace}
LAB=${LAB:?set LAB to the folder with the lab photos and videos}
OUT=$(cd "$(dirname "$0")/.." && pwd)/media
mkdir -p "$OUT"

X264=(-c:v libx264 -profile:v high -pix_fmt yuv420p -preset slow -crf 25 -movflags +faststart -an -map_metadata -1)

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

# Pick-and-place (Siemens) and teleoperation. Sources: the owner's portfolio media and experiment images in g1-pickplace
# (the simulation clips are in Git LFS on the owner's GitHub copy: check out its main and run `git lfs pull`; the head
# camera frames are on the branch origin/faizan/real-pick-session), and the owner's own lab recordings in $LAB. The phone clips
# are HDR (HLG) and get tone-mapped to SDR, which needs an ffmpeg with zscale. Robot clips play at 1x; only the long
# simulation clip of the balancing robot plays at 4x (the owner found 7.5x too fast: a fast robot looks dangerous).
# Checked by eye before publishing: no other people, no readable screens. The table photo is cropped at the top and right,
# where another person's arm and foot showed; the hardware photo has the monitor behind the owner and the label on the
# robot's back blurred.
HDR="zscale=tin=arib-std-b67:min=bt2020nc:pin=bt2020:t=linear:npl=203,format=gbrpf32le,zscale=p=bt709"
HDR="$HDR,tonemap=tonemap=mobius:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p"
SIM="$PICKPLACE/media/videos/dex3_grasp/dex3_20261104-120456.mp4"
# Figure 1: pick and place with a fixed base, 20 s at 1x. It skips the first frame, which the renderer left noisy.
"$FFMPEG" -v error -y -ss 0.1 -t 20 -i "$SIM" -vf "fps=30,scale=1280:-2:flags=lanczos" "${X264[@]}" "$OUT/pickplace-sim.mp4"
poster "$OUT/pickplace-sim.mp4" 18.5
# The portfolio row: lift, carry and place, 10-20 s of the same clip.
"$FFMPEG" -v error -y -ss 10 -t 10 -i "$SIM" -vf "fps=30,scale=1280:-2:flags=lanczos" "${X264[@]}" "$OUT/pickplace-teaser.mp4"
poster "$OUT/pickplace-teaser.mp4" 8.5
# Figure 3: the owner's grip test with the hand-held Dex3, 8 s to the end: the fingers close, the shake, the part set into
# a slot. Portrait. The first 8 s show a keyboard and the setup.
"$FFMPEG" -v error -y -ss 8 -t 19.1 -i "$LAB/Dex3_grasp_testing.mov" \
  -vf "$HDR,crop=1080:1440:0:300,fps=30,scale=600:-2:flags=lanczos" "${X264[@]}" "$OUT/pickplace-hand.mp4"
poster "$OUT/pickplace-hand.mp4" 9
# Figure 6: pick and set down with the balancing robot and the MPC (90 s), from 9 s on, at 4x: 20.4 s.
"$FFMPEG" -v error -y -ss 9 \
  -i "$PICKPLACE/media/videos/portfolio/sim_pick_place_front_spot_3quarter_view_mpc_fixed_2026-12-21.mp4" \
  -vf "setpts=(PTS-STARTPTS)/4,fps=30,scale=1280:-2:flags=lanczos" "${X264[@]}" "$OUT/pickplace-balance.mp4"
poster "$OUT/pickplace-balance.mp4" 14
# The teleoperation row (GEAR-SONIC), 68-77.5 s, cropped to the operator and the robot.
"$FFMPEG" -v error -y -ss 68 -t 9.5 -i "$LAB/Whole_Body_Teleop_Demo_1.MOV" \
  -vf "$HDR,crop=1280:720:520:340,fps=30" "${X264[@]}" "$OUT/teleop.mp4"
poster "$OUT/teleop.mp4" 0.2
# Figures 2 and 10: photos, turned upright, resized, saved without metadata (the originals carry GPS); needs pillow-heif.
# Figures 13 and 14: head camera images from experiment 07, cropped below their debug time labels.
# Figures 7 and 8: simulation images from experiments 05 and 06 (on the same branch).
EXP=$(mktemp -d)
B=origin/faizan/real-pick-session:analysis/experiments
for f in hand_model_vs_seen_tilt_fast3 shift1_close tilt_fast3_close; do
  git -C "$PICKPLACE" show "$B/07_hand_camera_offset/images/$f.jpg" > "$EXP/$f.jpg"
done
for f in 05_balance_policy/c3_naive_grasp_fails 05_balance_policy/c3_pick_stiff_waist 06_sim2real_pick/holder_spheres_contact; do
  git -C "$PICKPLACE" show "$B/$f.jpg" > "$EXP/${f#*/}.jpg"
done
python3 -I - "$LAB" "$EXP" "$OUT" <<'EOF'
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageOps
import pillow_heif
pillow_heif.register_heif_opener()
lab, exp, out = sys.argv[1:]
kw = dict(optimize=True, progressive=True)
for name, box, width, dst in (
    ('G1_PickPlace_Table.heic', (0, 0.135, 0.95, 0.89), 1140, 'pickplace-setup.jpg'),
    ('Fixing_G1.heic', (0, 0, 1, 1), 900, 'pickplace-hardware.jpg'),
):
    im = ImageOps.exif_transpose(Image.open(f'{lab}/{name}')).convert('RGB')
    w, h = im.size
    im = im.crop(tuple(int(v * s) for v, s in zip(box, (w, h, w, h))))
    im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    if name == 'Fixing_G1.heic':
        # Blur the monitor behind the owner and the label on the robot's back, with soft edges.
        mask = Image.new('L', im.size, 0)
        for blur_box in ((420, 176, 516, 314), (776, 396, 846, 514)):
            ImageDraw.Draw(mask).rounded_rectangle(blur_box, 12, fill=255)
        im.paste(im.filter(ImageFilter.GaussianBlur(8)), (0, 0), mask.filter(ImageFilter.GaussianBlur(6)))
    im.save(f'{out}/{dst}', quality=82, **kw)
# Figure 7. Before: the plan made before the motion (5 tiles of 384 x 216), tiles 1, 2, 4. After: the MPC told the pelvis,
# with a stiff waist (6 tiles of 640 x 360, a time label at the top left), at 13.3, 18.4 and 24.3 s.
im = Image.open(f'{exp}/c3_naive_grasp_fails.jpg').convert('RGB')
for n, t in enumerate((1, 2, 4), 1):
    im.crop((t * 384, 0, t * 384 + 384, 198)).save(f'{out}/pickplace-lean-a{n}.jpg', quality=84, **kw)
im = Image.open(f'{exp}/c3_pick_stiff_waist.jpg').convert('RGB')
for n, (c, r) in enumerate(((1, 0), (0, 1), (2, 1)), 1):
    x, y = c * 640, r * 360
    im.crop((x, y + 30, x + 640, y + 360)).resize((384, 198), Image.LANCZOS).save(f'{out}/pickplace-lean-b{n}.jpg',
                                                                                   quality=84, **kw)
# Figure 8: two panels of the holder plot, without their titles and notes.
im = Image.open(f'{exp}/holder_spheres_contact.jpg').convert('RGB')
im.crop((100, 140, 545, 600)).save(f'{out}/pickplace-holder-spheres.jpg', quality=86, **kw)
im.crop((60, 770, 660, 1250)).save(f'{out}/pickplace-holder-contact.jpg', quality=86, **kw)
# Strips of 4 x 2 tiles, 400 px wide, each with a time label at its top left. Before: -7.1, -0.5, +1.0, +3.0 s.
# After: -7.0, -0.4, +1.2, +6.3 s.
for key, name, th, tiles in (('a', 'tilt_fast3_close', 337, (0, 1, 3, 7)), ('b', 'shift1_close', 325, (0, 1, 2, 7))):
    im = Image.open(f'{exp}/{name}.jpg').convert('RGB')
    for n, t in enumerate(tiles, 1):
        x, y = (t % 4) * 400, (t // 4) * th
        im.crop((x, y + 34, x + 400, y + 322)).save(f'{out}/pickplace-real-{key}{n}.jpg', quality=84, optimize=True,
                                                   progressive=True)
im = Image.open(f'{exp}/hand_model_vs_seen_tilt_fast3.jpg').convert('RGB')
im.crop((40, 60, 940, 780)).save(f'{out}/pickplace-model-vs-seen.jpg', quality=84, optimize=True, progressive=True)
EOF
rm -r "$EXP"

for f in "$OUT"/*; do printf '%8d  %s\n' "$(stat -c %s "$f")" "media/${f##*/}"; done
