# Handoff

State on 2026-12-30, for continuing on another device. Rules are in `CLAUDE.md`, how the page works is in `README.md`.
This file is public too, but it is not published on the site: `main` leaves it out.

## Start here

```bash
git clone -b dev git@github.com:faizanns/faizanns.github.io.git
cd faizanns.github.io
git switch pick-and-place-page   # for the draft project page; dev is the live portfolio
python3 -m http.server 8000      # open http://localhost:8000
```

Nothing to install: everything the page needs is in the repo.

## Continue here

The last session ended on 2026-12-30 on the first laptop; the work moves to a second laptop. The chat itself stays on
the first laptop, so this section is where to pick it up.

**What is where**
- `dev` and `main` (live): the portfolio with the organisation logos in Experience and Education, opdi-Tex as one
  entry with its two roles, and "Project page coming soon." under the thesis and under Rocky. Published with
  `tools/publish.sh` and pushed on 2026-12-30.
- `pick-and-place-page` (pushed on 2026-12-30, so public on GitHub, but not on the site): everything on `dev`, plus
  the draft pick-and-place page and its media, `js/toc.js`, `tools/figures.py`, the strip of four more Rocky clips on
  the portfolio, and the portfolio links to the project page. To put it live later: merge it into `dev`, check, then
  `tools/publish.sh` and push.
- `project-pages`: the older thesis, Rocky and scanner pages and the game (see below).

**Asked the owner on 2026-12-30, no answer yet**
1. Figures 4 and 9 show measured data (the closure of real grips, the reach maps). May they be published? Until then
   the page stays off the site.
2. Which colour theme: the default, `?theme=blue` or `?theme=mono` (add it to the page's address)? Then remove the
   switch at the end of `js/toc.js` and the other two `[data-theme]` blocks in `project.css`.
3. FoundationPose++ (`results/samples/gt_tracked_frame800.png` in the owner's `foundationpose-plus-plus` repo, commit
   a8e8b83): FoundationPose's box on the part in the tray, with both tags. It could join Figure 13. Not to use: its
   error plots (numbers) and `live_zed_mask_overlay.png` (a person's arm and a phone screen).
4. Should the Rocky clip strip go live too? Only the "coming soon" line and the logos were asked for.

**Still to do on the page**
- The owner reviews the draft; sections may be added or dropped.
- The text in the diagrams of Figures 12 and 13 is small on phones.
- In headless Chrome a page opened at an anchor or scrolled by a script renders blank, so the "On this page" list's
  current-section mark was not checked at a normal window height. Check it in a real browser.

**To rebuild media or figures** you need the project repos next to this one: `g1-pickplace` (Git LFS; refs
`github-main` and `origin/faizan/real-pick-session`), `dex3-grasp-sense`, the Rocky repo, and the owner's lab folder
(the paths are at the top of `tools/encode_media.sh` and `tools/figures.py`), plus ffmpeg and Python with numpy, Pillow,
PyYAML and pillow-heif.

## Where things stand

- **Branches.** `dev` is where work happens. `main` is the site: `dev` without `CLAUDE.md` and `HANDOFF.md`, made by
  `tools/publish.sh`. Once `main` is on GitHub, the owner has to switch the source in Settings > Pages to `main` (root).
  Until then GitHub keeps serving `dev`.
- **Online:** only the portfolio (`index.html`), as the owner asked on 2026-12-30. The pick-and-place page is a draft
  on the branch `pick-and-place-page` (on GitHub since 2026-12-30, at the owner's request, so public but not served),
  and the portfolio there links to it. The other project pages (thesis, rocky, scanner) and the game (`3d.html`) are offline,
  complete on the branch `project-pages`. That branch predates the new background: bring its pages over one at a time
  instead of merging it.
- **Look.** A light neutral off-white (`--bg: #f7f6f2` in `style.css`). The owner found the earlier cream too yellow
  and said the pi.website/blog/pi1 colour was right. That site (and the Wayback Machine) refused automated requests,
  so the colour is still an approximation: a hex value or a screenshot from the owner would settle it. Like on pi's
  page, the dot grid is only behind the diagrams (`--dots`, `.diagram`).
- **Pick-and-place page (draft, branch `pick-and-place-page`).** Six numbered steps (the task, the hand, simulation
  first, getting the real robot ready, seeing the table, part and hand, first picks), each with the problems met and
  how they were solved, a little technical where the sources support it. No paper headings. 15 figures and one table.
  A fixed site bar at the top (name, Projects, Experience, CV) and an "On this page" list at the left with short labels
  (screens of 1360 px and wider, `js/toc.js` marks the current section), after the GR00T 2 project page.
  - **Only problems the team did not cause** (owner, 2026-12-30): the robot, the tools or the task, not bugs in our
    code or mistakes in our setup. So these were removed: the MPC surges (our follower code), the flipped tag (a tag
    a colleague placed turned 180 degrees), the three tray problems, and the solid-box table. Also left out for that
    reason: the missing velocity targets in our trajectory playback.
  - **Theme** (`project.css`): violet (`--see`) for seeing, teal (`--move`) for moving, blue (`--accent`, the link
    colour) for the fix and the current section, rust (`--problem`) for a problem. Data charts use the validated
    blue/orange pair and a one-hue blue ramp. Diagrams sit on dots that fade out, without a border; photos and clips
    have 12 px corners and a soft shadow. `?theme=blue` and `?theme=mono` preview two other palettes; remove the switch
    in `js/toc.js` once the owner picks one.
  - Clips: Figure 1 (simulation, fixed base, 1x), Figure 3 (the owner's grip test with the hand-held Dex3, 1x),
    Figure 6 (pick and set down with the balancing robot and the MPC, 4x), Figure 10 (the same pick at four spots, a
    2x2 grid of the side views with the MPC's markers, 4x, the marker colours in a legend under it) and Figure 13 (the
    tray with the tags moved by the owner's hands under the bench camera, 2x).
  - Photos: Figure 2 (the table) and Figure 11 (the owner tidying wires at the waist joint; the monitor behind and the
    robot's back label are blurred).
  - Data figures, SVG drawn by `tools/figures.py` from the project's data: Figure 4 (the grasp check: closure of six
    held grips and one empty close, from dex3-grasp-sense `trials/`), Figure 8 left (the camera holder's mesh and its
    24 spheres, with cuRobo's own wrist and hand spheres, from the side) and Figure 9 (the reach maps for a waist turned
    at most 40 and 60 degrees, read cell by cell from the reach test's plot; one cell under a star marker is hatched).
  - Diagrams: Figure 5 (the system, a vertical version on phones), Figure 12 (after a stop, from `SAFETY_STOP.md`),
    and the test in Figure 13.
  - From the experiments on the branch `faizan/real-pick-session`: Figure 7 (05: plan made before the motion against
    MPC that follows the body), Figure 8 right (06: the holder hits the table's edge), Figures 14 and 15 (07: the hand
    model against the camera image; the first picks, a context frame and two enlarged frames per row, with a dashed box
    where the part was before the close).
  - New sections from the repo: a planner for two hands (`unitree_g1_arms.yml`, commits 78d4819 and 4363776), the camera
    holders, where the right hand can reach (the balanced pelvis 4a3bbdc, the +90 degree grip 98479cd, human joint
    limits 09e5ffe), four spots (`MPC_HANDOFF.md` 1b) and images to a bigger GPU (section 2.9 of the owner's summary).
  - Sources for the text: experiments 01-07, `MPC_HANDOFF.md`, the commits above, the owner's notes on the hand test
    and sections 1-3 of the owner's summary of the work. No numbers in the text.
- **Teleoperation** has its own row on the portfolio (GEAR-SONIC clip). It is not part of pick-and-place.
- **CV.** `cv.pdf` is the owner's one-page CV with the phone number and postcode removed. The Experience section follows
  it, including the first real-robot picks and the factory visits.
- **Sources.** The pick-and-place texts follow the owner's own summary of the work, which is not in this repo, and the
  CV. Experience and skills follow the CV.
- `media/rocky.mp4` was cut to its first 5.17 s, so that it ends with the duck held up, and got colour tags so that its
  colours are the same in every browser. `tools/encode_media.sh` does the same from the original.

## Open items

**On `pick-and-place-page` only: Rocky clips on the portfolio.** Four more simulation clips under the Rocky row, in a
strip that scrolls sideways (`.strip` in `style.css`). None uses LAFAN1.

**For the owner to confirm**
1. The lab footage (pick-and-place Figures 2, 3 and 10, the teleoperation clip) is cleared to publish. It shows only
   the owner, the robots and the lab.
2. The pick-and-place page describes results in words. The owner's summary says its measurements are cleared, but
   the site rule is no numbers until the owner says so. Ask before adding any. Two figures show data: Figure 4 (closure
   of the real hand's grips, axis 0 to 1) and Figure 9 (the reach maps). The owner should confirm both.

**Waiting for files from the owner**
3. The video of the pick running on the real G1. The owner said it is in the downloaded zip, but it is not: the zip
   (`...-1-001.zip`, 352 MB) holds six photos and four clips, none of them a real pick, and a search of the first
   laptop and every branch of the project repo found none either. `Robot_camera_view.mp4` is a phone recording of the
   head camera stream without a pick. Once the video is here: check it for people and screens, cut a 1x clip, and
   make it a figure in step 6 and the portfolio teaser.
   There is also no clip of the balancing robot failing, only the stills in Figure 7.

**Waiting for a decision**
4. A gallery was considered. The suggestion was to wait until there are about six good photos or clips. Not used so
   far, and why: the factory photos and videos (colleagues, inventory numbers, the plant), the Apple Vision Pro selfie,
   the photo with the 3D-printed cats, the photo of the opened torso (serial labels) and the phone recording of the
   head camera stream (low quality, an internal address in view).

**To check by hand**
5. The LinkedIn link, `linkedin.com/in/faizan-ns`. The owner confirmed the handle; scripts cannot open the page. The
   owner reports that the xr_teleoperate link works.
6. A real iPhone, a real Android phone, and an older laptop with a weak graphics chip. Checked so far: Chrome, Firefox
   and Safari's engine on an Apple M4, a phone-sized window with touch in Chrome, and Chrome with emulated graphics.
   The pick-and-place page was checked at 1280 and 390 px in headless Chrome only.

## Decisions already made

- Logos in Experience and Education (live since 2026-12-30; the owner likes them): the organisation's logo in a narrow
  column level with the name, after ashwinc313.github.io (`.org` in `style.css`, files in `media/logos/`). opdi-Tex is
  one entry, its two roles joined by a line (`.roles`). Sources: Siemens and THI from Wikimedia Commons (marked public
  domain there), opdi-Tex from the company's own website.

- The portfolio is the default and looks like a researcher's homepage, on a light off-white background. The game stays
  available by the switch. The owner chose the label "Vibe-coded" and asked for the disclaimer.
- Project pages carry no paper headings (Abstract, Method, ...), because there is no paper.
- Robot clips play at 1x; a long one may play faster (Figures 6 and 10 at 4x). A 7.5x simulation clip was dropped: it
  made the robot look dangerously fast. The clips from before and after the follower fix are not used (the surge was
  our own code).
- The first Figure 4 (sketches of fingers on a scale) looked "AI generated" to the owner; it is now a chart of real
  closure traces. The first Figure 8 (matplotlib plots) had overlapping labels; it is now a drawing plus a frame.
- No "mine" or "shared" tags in figures; the owner did not like them. Who did what is said in the text.
- Rocky is presented as an experiment in directing an AI coding agent: Claude Code wrote the code and made the
  infographics, the owner reviewed the videos and advised on changes.
- The toy policy that stood in the thesis section was removed as not relevant.
- `media/scanner.jpg` is a crop of the owner's own photo, without metadata. The opdi-Tex text stays within the CV plus the
  general steps of the web interface: no customer names, internal documents or scanner details.
- Plain HTML, CSS and JavaScript without any library.
- No Google Scholar link (no papers yet), and no code links (the project repos are private).
- The supervisor is not named in the bio.
- The owner reports that the team leads approved using the pick-and-place repo work on this page. It calls
  the object "small rigid part".
- The duck clip follows a LAFAN1 motion (CC BY-NC-ND 4.0). The owner chose to show one short clip with credit.
  Keep it to that one clip; the four stills on the Rocky page are frames of it (`media/rocky-1.jpg` to `-4.jpg`). The
  strip of four more clips on the portfolio uses none of the LAFAN1, BlinkMimic or reference-motion clips.

## Media sources

`tools/encode_media.sh` rebuilds `media/` from original recordings. The originals for the thesis and duck clips are
git-ignored in their own repos, so cloning those repos on another device will not bring them. To change those clips,
copy the originals from the first laptop. The script stops at the first missing source, so for one new clip run a
single ffmpeg command with the same settings instead.

The pick-and-place simulation clips are in Git LFS on the owner's GitHub copy of the project repo. The lab clips and
photos come from a folder the owner downloaded as a zip (`LAB` in the script). The phone files carry GPS; the script
drops all metadata.

That laptop had no system ffmpeg. A static build was used: the one in the Python package `imageio-ffmpeg` has `zscale`
for the HDR clips but no `drawtext`.

## Updating the CV

`cv.pdf` is a copy of the owner's CV with the phone number and postcode removed. For a new version, redact the text
itself, for example with PyMuPDF's `add_redact_annot` and `apply_redactions`; a white box only hides it. Then confirm
with `pdftotext cv.pdf -` that both are gone, and look at the rendered page. The Experience section repeats roles and
dates from the CV, so change both together.
