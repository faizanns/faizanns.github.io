# Handoff

State on 2026-12-29, for continuing on another device. Rules are in `CLAUDE.md`, how the page works is in `README.md`.
This file is public too, but it is not published on the site: `main` leaves it out.

## Start here

```bash
git clone -b dev git@github.com:faizanns/faizanns.github.io.git
cd faizanns.github.io
python3 -m http.server 8000      # open http://localhost:8000
```

Nothing to install: everything the page needs is in the repo.

## Where things stand

- **Branches.** `dev` is where work happens. `main` is the site: `dev` without `CLAUDE.md` and `HANDOFF.md`, made by
  `tools/publish.sh`. Once `main` is on GitHub, the owner has to switch the source in Settings > Pages to `main` (root).
  Until then GitHub keeps serving `dev`.
- **Online:** only the portfolio (`index.html`), as the owner asked on 2026-12-30. The pick-and-place page is a draft
  on the branch `pick-and-place-page` (on the first laptop only, not pushed: the branch would be public), and the
  portfolio there links to it. The other project pages (thesis, rocky, scanner) and the game (`3d.html`) are offline,
  complete on the branch `project-pages`. That branch predates the new background: bring its pages over one at a time
  instead of merging it.
- **Look.** A light neutral off-white (`--bg: #f7f6f2` in `style.css`). The owner found the earlier cream too yellow
  and said the pi.website/blog/pi1 colour was right. That site (and the Wayback Machine) refused automated requests,
  so the colour is still an approximation: a hex value or a screenshot from the owner would settle it. Like on pi's
  page, the dot grid is only behind the diagrams (`--dots`, `.diagram`).
- **Pick-and-place page (draft, branch `pick-and-place-page`).** Six numbered steps (the task, the hand, simulation first, getting the real robot ready,
  seeing the table, part and hand, first picks), each with the problems met and how they were solved, a little
  technical where the sources support it. No paper headings. 14 figures and one table.
  - Clips: Figure 1 (simulation, fixed base, 1x, phase labels), Figure 3 (the owner's grip test with the hand-held
    Dex3: close, shake, set into a slot, 1x) and Figure 6 (pick and set down with the balancing robot and the MPC,
    simulation, 4x).
  - Photos: Figure 2 (the table; the robot sits on a chair there, in the runs it stands) and Figure 10 (the owner
    tidying wires at the waist joint for the calibration bracket; the monitor behind and the robot's back label are
    blurred).
  - Diagrams, drawn new from the sources: Figure 4 (grasp check: open, part held, closed on nothing = dropped),
    Figure 5 (the system, a vertical version on phones), Figure 9 (MPC states sent before and after the follower fix,
    from `MPC_SURGE_HANDOFF.md`), Figure 11 (safety stop, from `SAFETY_STOP.md`) and Figure 12 (the flipped tag).
  - From the experiments on the branch `faizan/real-pick-session`: Figure 7 (05, the balancing robot: plan made
    before the motion against MPC that follows the body), Figure 8 (06, the wrist camera holder and its spheres),
    Figures 13 and 14 (07, the hand model against the camera image, the frames before and after the target shift).
  - Sources for the text: experiments 01-07, `MPC_SURGE_HANDOFF.md`, the owner's notes on the hand test (in this
    conversation) and sections 1-3 of the owner's summary of the work. No numbers yet (see open items).
- **Teleoperation** has its own row on the portfolio (GEAR-SONIC clip). It is not part of pick-and-place.
- **CV.** `cv.pdf` is the owner's one-page CV with the phone number and postcode removed. The Experience section follows
  it, including the first real-robot picks and the factory visits.
- **Sources.** The pick-and-place texts follow the owner's own summary of the work, which is not in this repo, and the
  CV. Experience and skills follow the CV.
- `media/rocky.mp4` was cut to its first 5.17 s, so that it ends with the duck held up, and got colour tags so that its
  colours are the same in every browser. `tools/encode_media.sh` does the same from the original.

## Open items

**For the owner to confirm**
1. The lab footage (pick-and-place Figures 2, 3 and 10, the teleoperation clip) is cleared to publish. It shows only
   the owner, the robots and the lab.
2. The pick-and-place page describes results in words. The owner's summary says its measurements are cleared, but
   the site rule is no numbers until the owner says so. Ask before adding any.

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

- The portfolio is the default and looks like a researcher's homepage, on a light off-white background. The game stays
  available by the switch. The owner chose the label "Vibe-coded" and asked for the disclaimer.
- Project pages carry no paper headings (Abstract, Method, ...), because there is no paper.
- Robot clips play at 1x; a long one may play faster (Figure 6 at 4x). A 7.5x simulation clip was dropped: it made
  the robot look dangerously fast. The two MPC clips from before and after the follower fix were not used: measured
  frame by frame, both show the same stop-and-go, so Figure 9 explains the fix as a diagram instead.
- Figure 4 says "dropped", not "slipped": if the fingers close further than the held width, the part has fallen out.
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
  Keep it to that one clip; the four stills on the Rocky page are frames of it (`media/rocky-1.jpg` to `-4.jpg`).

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
