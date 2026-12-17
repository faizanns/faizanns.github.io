# CLAUDE.md

Faizan Shaikh's portfolio, a static GitHub Pages site with two views of the same content: the standard page
(`index.html`, `style.css`) and the 3D view (`3d.html`, `3d.css`, most of `js/`). Read `HANDOFF.md` first for the current
state and open items. `README.md` has the file layout, the generated files and the media rules.

**This repo is public, on every branch.** Anything committed here, including these notes, can be read by anyone.

## Site rules

Both views:

- No framework, no library, no build step, no request to another server. Everything the pages load is in this repo.
- The texts exist twice. After a change to the facts, dates or wording in one view, change the other view too.
- The switch at the top links the two views: "Portfolio" (the standard page, the default) and "3D demo". The owner wants
  it said openly that the 3D view was built with an AI coding assistant. Keep that sentence in its opening text.
- Respect "reduce motion" and keep the pause button. No skill bars, counters, "coming soon" sections or GIFs.
- Keep the Open Graph tags and favicon working. `og:image` needs an absolute URL.
- Keep the credits in the footer. Do not add a "layout after ..." line; the owner had it removed.

Standard page: it should look like a researcher's homepage. The owner found the 3D view not professional enough as the
default.

- White, lots of whitespace, one typeface (Mona Sans), works on mobile. No 3D, no effects, nothing from `3d.css`.
- One row per project: looping clip or still on the left, title, status line and short text on the right. The title and
  "Project page" lead to the project's own page.

Project pages (`projects/`, `project.css`): they should look like the project page of a research paper.

- Order: title, author, affiliation, status, clip or photo, abstract, method or system, the owner's parts, results if they
  may be shown, references, other projects. Figures and tables are numbered.
- The content rules below apply here too. A page without results says so in one sentence.
- References: only papers of things the project uses. Check title, authors and year at the source before adding one.

3D view:

- It must stay complete without JavaScript and without WebGL: every scene has a still image under it. After a change to
  how the robot looks or stands, render the stills again (`tools/stills.html`).
- Orange (`--orange`) marks what a visitor can move or switch. Do not use it for decoration.
- Everything that can be dragged also works with the arrow keys.

## Content rules

- Thesis and duck project: no results or numbers until the owner says so. Both are in progress.
- No toy models or demonstrations of the thesis method. The owner had one removed as not relevant.
- Write only what a source supports (the CV, or a project repo). Do not guess biography, results or links.
- Claim only the owner's own work. Check with `git log --follow`: plain `git log` on a moved file shows who moved it.
- Siemens: stay within what the page and CV already say unless the owner confirms more is cleared. No colleague
  names, internal documents, sites or dates. The camera mount figure uses public geometry only; keep it that way.
- Never publish the owner's phone number or street address. `cv.pdf` is a redacted copy (see `HANDOFF.md`).
- Before publishing a photo or video, look at it for other people, screens and confidential items.
- Short, plain wording. The owner prefers a short bio.

## Media

- Clips: H.264 MP4, yuv420p, at most 1280 px wide, 30 fps, 5-10 s, under about 3 MB, no audio, `+faststart`,
  with a poster image. Embed with `<video autoplay loop muted playsinline loading="lazy">`.
- No file over 25 MB. Long videos go on YouTube, embedded. Originals never go in git.
- Strip metadata from photos (phone photos carry GPS) and check the EXIF rotation.

## Working

- Preview with `python3 -m http.server 8000`, then check every link and look at both views at about 1280 px and 390 px
  wide. LinkedIn answers scripts with status 999, so the owner has to check that link.
- Code style: Prettier, 120 columns, single quotes.
- `dev` is the published branch: every push to it goes live at faizanns.github.io within minutes.
- Work on `dev`. Commit or push only when the owner asks, and do not touch `main` without a clear go-ahead.
- No Claude attribution in commits or pull requests: no `Co-Authored-By`, no "Generated with".
