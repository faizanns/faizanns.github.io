# faizanns.github.io

The portfolio of Faizan Shaikh, in plain HTML, CSS and JavaScript modules: no framework, no libraries, no build step.
What is in this repository is what the browser gets.

At the moment only the portfolio is online. The pick-and-place page is a draft on the branch `pick-and-place-page`; the
other project pages and the game are on the branch `project-pages`. The full site has two parts, with a switch between them:

- **Portfolio** (`index.html`, `projects/`): photo, short bio, one row per project with a page of its own, experience. The
  only script pauses the clips while they are off screen.
- **Vibe-coded game** (`3d.html`): a humanoid robot carries a cube into rings. An AI coding assistant wrote it, for fun.

![The game: a Unitree G1 humanoid between the words Faizan and Shaikh, holding an orange cube with an AprilTag](images/og-3d.jpg)

## What runs in the game

**The robot that follows your cursor** (`js/hero.js`, `js/g1.js`, `js/robot.js`). A whole-body inverse kinematics solver
for the Unitree G1. The unknowns are the floating base and all 29 joints, 35 in total. Weighted goals keep the feet
planted, the centre of mass over them and the hand on the cube; joint limits and a speed limit for the arms apply.
Four damped least-squares iterations per frame, solved by Cholesky factorisation. If the cube is too far away, the
robot plans footsteps and walks, with its weight shifting like a linear inverted pendulum. This is kinematics: there are
no contact forces and no physics engine. "Debug view" shows the joint frames, the centre of mass and the support polygon.

**The renderer** (`js/render.js`, `js/shaders.js`). Written for this page in WebGL2. The robot is a single mesh, drawn
in one call. Soft shadows widen with distance, occlusion comes from baked values plus spheres that follow the limbs, and
the AprilTags are real ones: point a detector at your screen.

**The game** (`js/game.js`). Rings appear around the robot for 45 seconds. A ring counts when the cube is inside and the
robot holds it; the hand only closes around a cube that does not move too fast. After five rings they start to drift.

Without JavaScript, without WebGL, or on a computer that is too slow for it, the page shows a still image instead. It
respects "reduce motion", works with keyboard and touch, and sends no request to any other server.

## Files

```
index.html, style.css    the portfolio page
3d.html, 3d.css          the game page
404.html                 for addresses that do not exist
projects/, project.css   one page per project, in the form of a paper's project page; they also load style.css
js/videos.js             plays and pauses the clips, on every page
js/toc.js                marks the current section in a project page's list of sections
js/                      everything else belongs to the game; 3d.js starts it
robot/g1.bin             the G1 with Dex3-1 hands, 460 KB; written by tools/build_robot.mjs
fonts/                   Hubot Sans and Mona Sans
media/, images/          clips, posters and stills
cv.pdf                   one-page CV (phone number and postcode removed)
tools/                   scripts that made the generated files, and publish.sh; the pages do not need them
HANDOFF.md, CLAUDE.md    current state and working rules, for continuing on another device; not published
```

## Preview

```bash
python3 -m http.server 8000      # then open http://localhost:8000
```

## Rebuilding generated files

The robot needs a copy of github.com/google-deepmind/mujoco_menagerie. The script gives the same bytes every time.

```bash
npm install meshoptimizer        # in any folder outside this one
node path/to/tools/build_robot.mjs path/to/mujoco_menagerie/unitree_g1 path/to/robot/g1.bin
```

The still image of the game and the share images of both parts: preview the site, open `/tools/stills.html` in
Chrome and click the images to save them. Do this after every change to how the robot looks or stands.

The clips and photos (needs an ffmpeg with zscale, Pillow with pillow-heif, and the original recordings; `LAB` is the
folder of the owner's lab photos and videos):

```bash
FFMPEG=ffmpeg ROCKY=~/dev/rocky-chicken-rl THESIS=~/dev/thesis PICKPLACE=~/dev/siemens_work/g1-pickplace \
  LAB=path/to/vidoes_and_images_siemens tools/encode_media.sh
```

The data figures of the pick-and-place page (SVG in the page; needs numpy, Pillow, PyYAML and git-lfs, and the
project repos):

```bash
DEX3=~/dev/siemens_work/dex3-grasp-sense PICKPLACE=~/dev/siemens_work/g1-pickplace python3 tools/figures.py
```

## Publishing

GitHub Pages serves the branch `main`. Work happens on `dev`. `tools/publish.sh` brings `main` up to date with `dev`
and leaves out `CLAUDE.md` and `HANDOFF.md`; then `git push origin main` puts it online within minutes.

## Media rules

- Clips: H.264 MP4, at most 1280 px wide, 30 fps, no audio, no metadata, `+faststart`, under ~3 MB. Teasers are 5-10 s.
  Robot clips play at 1x; a long one may play faster, with the speed on its badge. Phone clips are HDR and get
  tone-mapped to SDR; phone photos and videos carry GPS, which must not be copied.
- Embedded as `<video autoplay loop muted playsinline loading="lazy" poster=...>`. No GIFs.
- No file over 25 MB in the repo; long videos go on YouTube and are embedded.
- Original recordings stay in the project repositories, never here (`.gitignore` blocks `content/`, `raw/` and raw
  formats).

## Credits

- Robot: Unitree G1 from [MuJoCo Menagerie](https://github.com/google-deepmind/mujoco_menagerie), BSD-3-Clause
  ([license](robot/LICENSE.txt)), simplified, with a visor added.
- Markers: [AprilTag](https://github.com/AprilRobotics/apriltag-imgs) 36h11, BSD-2-Clause
  ([license](robot/LICENSE-apriltag.txt)).
- Type: [Hubot Sans](https://github.com/github/hubot-sans) and [Mona Sans](https://github.com/github/mona-sans), OFL
  ([license](fonts/LICENSE.txt)).
- The clips are credited in the footer of the page.
