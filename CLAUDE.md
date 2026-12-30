# CLAUDE.md

Faizan Shaikh's portfolio, a static GitHub Pages site: the portfolio (`index.html`, `style.css`), one page per project
(`projects/`, `project.css`) and a small robot game (`3d.html`, `3d.css`, most of `js/`). Read `HANDOFF.md` first for the
current state and open items, and to pick up the last session, its section "Continue here". `README.md` has the file
layout, the generated files and the media rules.

**This repo is public, on every branch.** Anything committed here, including these notes, can be read by anyone.

## Site rules

At the moment only the portfolio is online (see `HANDOFF.md`). The rules for the other pages
apply when they come back.

All pages:

- No framework, no library, no build step, no request to another server. Everything the pages load is in this repo.
- The facts exist twice, in short on the portfolio and in full on the project page. Change both together.
- The switch at the top links the portfolio (the default) and the "Vibe-coded game". The owner wants that label and the
  disclaimer on the game page, to be honest about how it was made. Keep both.
- Respect "reduce motion" and keep the pause button. No skill bars, animated counters, "coming soon" sections or GIFs.
  One exception, at the owner's request: the line "Project page coming soon" under the thesis and under Rocky.
- Keep the Open Graph tags and favicon working. `og:image` needs an absolute URL.
- Keep the credits in the footer. Do not add a "layout after ..." line; the owner had it removed.

Portfolio: it should look like a researcher's homepage.

- A light neutral off-white, not white and not yellow (`--bg` in `style.css`; the owner pointed to pi.website/blog/pi1
  as the look), lots of whitespace, one typeface (Mona Sans), works on mobile. No 3D, no effects, nothing from
  `3d.css`. The dot grid goes only behind diagrams (`.diagram` in `project.css`), never on the whole page.
- One row per project: looping clip or still on the left, title, status line and short text on the right. The title and
  "Project page" lead to the project's own page.

Project pages (`projects/`, `project.css`): they should look like the project page of a research paper.

- Order: title, author, affiliation, status, clip or photo, then the text, references ("Built on"), other projects.
  Figures and tables are numbered.
- No paper headings such as Abstract, Method or Results: there is no paper. Headings say what happened. The
  pick-and-place page tells the project in numbered steps, with the problems met on the way and how they were solved.
  It may get a little technical where the information is correct and from a source. The owner sees it as a draft:
  sections may be added or removed.
- Infographics may be redrawn from the project's own figures and docs, but the information and data stay the same. No
  "mine" or "shared" tags in figures. Photos, diagrams and video stills are all "Figure"; tables are "Table".
- Show only problems the team did not cause: ones that come from the robot, the tools or the task. Leave out bugs in
  our own code and mistakes in our own setup.
- Colours carry the same meaning in every figure (`project.css`): violet for seeing, teal for moving, blue for the fix,
  rust for a problem. Labels in figures must not overlap.
- The content rules below apply here too. A page without results says so in one sentence.
- References: only papers of things the project uses. Check title, authors and year at the source before adding one.

Game (`3d.html`, `js/game.js`):

- Only the robot game, the disclaimer and the credits. No portfolio content; the owner had it removed.
- Without JavaScript or WebGL it shows a still image. After a change to how the robot looks or stands, render the stills
  again (`tools/stills.html`).
- Orange (`--orange`) marks what a visitor can move or press. The rings are the goal, so they are not orange.
- It has to work with mouse, touch and arrow keys.

## Content rules

- Thesis and duck project: no results or numbers until the owner says so. Both are in progress.
- No toy models or demonstrations of the thesis method. The owner had one removed as not relevant.
- Write only what a source supports (the CV, or a project repo). Do not guess biography, results or links.
- Claim only the owner's own work. Check with `git log --follow`: plain `git log` on a moved file shows who moved it.
- Siemens: stay within what the pages and `cv.pdf` already say unless the owner confirms more is cleared. No colleague
  names, internal documents, sites or dates, and no new measurements. Say what ran in simulation and what ran on the
  real robot. The factory photos and videos are not used: they show colleagues, inventory numbers and the plant.
- Teleoperation is a separate piece of work, not part of pick-and-place: its own row on the portfolio. The whole-body
  clip shows NVIDIA's GEAR-SONIC; the owner's merged fix is in xr_teleoperate, a different system. Keep them apart.
- Siemens, who did what: a teammate made the first cuRobo and FoundationPose integration, the owner extended it. SONIC was
  deployed and tested, not developed. The camera mismatch is not attributed to the camera mount. The operator modes are
  joint-space impedance, not force control or Cartesian impedance.
- Never publish the owner's phone number or street address. `cv.pdf` is a redacted copy (see `HANDOFF.md`).
- Before publishing a photo or video, look at it for other people, screens and confidential items.
- Short, plain wording. The owner prefers a short bio.

## Media

- Clips: H.264 MP4, yuv420p, at most 1280 px wide, 30 fps, under about 3 MB, no audio, `+faststart`, with a poster
  image. Embed with `<video autoplay loop muted playsinline loading="lazy">`. Teasers (the portfolio rows) run 5-10 s;
  a figure clip on a project page may run longer.
- Robot clips play at 1x. A long clip may play faster, moderately (the 90 s balancing clip plays at 4x); 7.5x was
  dropped because the robot looked dangerously fast. On project pages a badge on the clip says the source and the
  speed, and phase labels (`data-cues`, `js/videos.js`) may follow the motion.
- No file over 25 MB. Long videos go on YouTube, embedded. Originals never go in git.
- Strip metadata from photos and videos (phone files carry GPS; `-map_metadata -1` for clips) and check the rotation.
- Phone videos are HDR (HLG): tone-map them to SDR as `tools/encode_media.sh` does. Check the first frame of a
  simulation clip: one renderer left it noisy, and a loop shows it every time.

## Working

- Preview with `python3 -m http.server 8000`, then check every link and look at every page at about 1280 px and 390 px
  wide. LinkedIn answers scripts with status 999, so the owner has to check that link.
- Code style: Prettier, 120 columns, single quotes.
- `main` is the published branch: every push to it goes live at faizanns.github.io within minutes. It is `dev` without
  `CLAUDE.md` and `HANDOFF.md`, made by `tools/publish.sh`. Until the owner switches GitHub Pages to `main`, `dev` is
  still the one served (see `HANDOFF.md`).
- Work on `dev`. Commit, publish or push only when the owner asks. Change `main` only through `tools/publish.sh`.
- No Claude attribution in commits or pull requests: no `Co-Authored-By`, no "Generated with".
