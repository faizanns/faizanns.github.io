# Handoff

State on 2026-12-17, for continuing on another device. Rules are in `CLAUDE.md`, how the page works is in `README.md`.
This file is public too.

## Start here

```bash
git clone -b dev git@github.com:faizanns/faizanns.github.io.git
cd faizanns.github.io
python3 -m http.server 8000      # open http://localhost:8000
```

Nothing to install: everything the page needs is in the repo.

## Where things stand

- **Only the main page is online.** The owner took the project pages (`projects/`) and the game (`3d.html`) down until
  there is time to review them. Both are complete on the branch `project-pages`. Their styles, scripts and media are still
  on `dev`. To put them back, revert the commit "Take the project pages and the game offline". The points below describe
  the full site.
- The site is live at https://faizanns.github.io, published from `dev`. Every push to `dev` goes live. There is no `main`.
- Two parts, with a switch at the top of both:
  - **Portfolio** (`index.html`), the default, laid out like a researcher's homepage: photo, short bio, projects (thesis,
    pick-and-place, Rocky, opdi-Tex scanner), experience, education, skills.
  - **Vibe-coded game** (`3d.html`): a live Unitree G1 that carries a cube into rings, with a disclaimer. The portfolio
    content and the camera mount figure that used to be there are gone.
- Each project has its own page in `projects/` (thesis, pick-and-place, rocky, scanner). The short texts on the portfolio
  and the project pages state the same facts. Change them together.
- Sources: the pick-and-place texts follow the owner's own summary of the work, which is not in this repo. Experience and
  skills follow the owner's current CV.
- `media/rocky.mp4` was cut to its first 5.17 s, so that it ends with the duck held up, and got colour tags so that its
  colours are the same in every browser. `tools/encode_media.sh` does the same from the original.

## Open items

**For the owner to confirm**
1. The pick-and-place page describes most results in words. Add numbers only when the owner gives them.
2. `cv.pdf` is due for an update by the owner.
3. The pull request linked under Experience is
   [xr_teleoperate #260](https://github.com/unitreerobotics/xr_teleoperate/pull/260), merged on 2026-04-30.

**Waiting for files from the owner**
4. VR teleoperation videos, for a section of their own. Confirm that lab footage is cleared to publish.
5. A photo of the owner working on the hardware, for example attaching the Dex3 hands.
6. A pick-and-place clip of the owner's own, probably on the lab workstation. The clips in that project's repo are a
   colleague's, so they were not used.

**Waiting for a decision**
7. `HANDOFF.md` and `CLAUDE.md` are served by the site, because they are on the published branch. To change that, or to
   use `dev` for drafts, publish from a `main` branch without these two files.
8. A gallery was considered. The suggestion was to wait until there are about six good photos or clips.

**To check by hand**
9. The LinkedIn link, `linkedin.com/in/faizan-ns`. The owner confirmed the handle; scripts cannot open the page.
10. A real iPhone, a real Android phone, and an older laptop with a weak graphics chip. Checked so far: Chrome, Firefox
    and Safari's engine on an Apple M4, a phone-sized window with touch in Chrome, and Chrome with emulated graphics.
    When a device cannot keep up, the game lowers its resolution, and goes back to the still image if that is not
    enough (`play` in `js/3d.js`).

## Decisions already made

- The portfolio is the default and looks like a researcher's homepage. The game stays available by the switch. The owner
  chose the label "Vibe-coded" and asked for the disclaimer.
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

That laptop had no system ffmpeg; a static build was used, which lacks the `drawtext` filter.

## Updating the CV

`cv.pdf` is a copy of the owner's CV with the phone number and street address removed. For a new version, redact the
text itself, for example with PyMuPDF's `add_redact_annot` and `apply_redactions`; a white box only hides it. Then
confirm with `pdftotext cv.pdf -` that both are gone, and look at the rendered page. The Experience section repeats
roles and dates from the CV, so change both together.
