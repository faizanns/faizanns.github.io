# CLAUDE.md

Faizan Shaikh's portfolio, a static GitHub Pages site: the portfolio (`index.html`, `style.css`), one page per project
(`projects/`, `project.css`) and a small robot game (`3d.html`, `3d.css`, most of `js/`). Read `HANDOFF.md` first for the
current state and open items. `README.md` has the file layout, the generated files and the media rules.

**This repo is public, on every branch.** Anything committed here, including these notes, can be read by anyone.

## Site rules

At the moment only the main page is online (see `HANDOFF.md`). The rules for the other pages apply when they come back.

All pages:

- No framework, no library, no build step, no request to another server. Everything the pages load is in this repo.
- The facts exist twice, in short on the portfolio and in full on the project page. Change both together.
- The switch at the top links the portfolio (the default) and the "Vibe-coded game". The owner wants that label and the
  disclaimer on the game page, to be honest about how it was made. Keep both.
- Respect "reduce motion" and keep the pause button. No skill bars, animated counters, "coming soon" sections or GIFs.
  One exception, at the owner's request: the line "Project page coming soon" under the thesis.
- Keep the Open Graph tags and favicon working. `og:image` needs an absolute URL.
- Keep the credits in the footer. Do not add a "layout after ..." line; the owner had it removed.

Portfolio: it should look like a researcher's homepage.

- White, lots of whitespace, one typeface (Mona Sans), works on mobile. No 3D, no effects, nothing from `3d.css`.
- One row per project: looping clip or still on the left, title, status line and short text on the right. The title and
  "Project page" lead to the project's own page.

Project pages (`projects/`, `project.css`): they should look like the project page of a research paper.

- Order: title, author, affiliation, status, clip or photo, abstract, method or system, the owner's parts, results if they
  may be shown, references, other projects. Figures and tables are numbered.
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
- Siemens: stay within what the page already says unless the owner confirms more is cleared. No colleague names, internal
  documents, sites or dates, and no new measurements. Say what ran in simulation and what ran on the real robot.
- Siemens, who did what: a teammate made the first cuRobo and FoundationPose integration, the owner extended it. SONIC was
  deployed and tested, not developed. The camera mismatch is not attributed to the camera mount. The operator modes are
  joint-space impedance, not force control or Cartesian impedance.
- Never publish the owner's phone number or street address. `cv.pdf` is a redacted copy (see `HANDOFF.md`).
- Before publishing a photo or video, look at it for other people, screens and confidential items.
- Short, plain wording. The owner prefers a short bio.

## Media

- Clips: H.264 MP4, yuv420p, at most 1280 px wide, 30 fps, 5-10 s, under about 3 MB, no audio, `+faststart`,
  with a poster image. Embed with `<video autoplay loop muted playsinline loading="lazy">`.
- No file over 25 MB. Long videos go on YouTube, embedded. Originals never go in git.
- Strip metadata from photos (phone photos carry GPS) and check the EXIF rotation.

## Working

- Preview with `python3 -m http.server 8000`, then check every link and look at every page at about 1280 px and 390 px
  wide. LinkedIn answers scripts with status 999, so the owner has to check that link.
- Code style: Prettier, 120 columns, single quotes.
- `dev` is the published branch: every push to it goes live at faizanns.github.io within minutes.
- Work on `dev`. Commit or push only when the owner asks, and do not touch `main` without a clear go-ahead.
- No Claude attribution in commits or pull requests: no `Co-Authored-By`, no "Generated with".
