# CLAUDE.md

Faizan Shaikh's portfolio, a static GitHub Pages site: one page (`index.html`), one stylesheet (`style.css`).
Read `HANDOFF.md` first for the current state and open items. `README.md` has the file layout and media rules.

**This repo is public, on every branch.** Anything committed here, including these notes, can be read by anyone.

## Site rules

- Plain HTML and one CSS file. No frameworks, no build step, no JavaScript.
- Clean, lots of whitespace, one font, light theme, works on mobile.
- No animations, skill bars, counters, "coming soon" sections or GIFs.
- One row per project: looping clip or still on the left, title, status line and short text on the right.
- Keep the Open Graph tags and favicon working. `og:image` needs an absolute URL.
- Keep the video credits in the footer. Do not add a "layout after ..." line; the owner had it removed.

## Content rules

- Thesis and duck project: no results or numbers until the owner says so. Both are in progress.
- Write only what a source supports (the CV, or a project repo). Do not guess biography, results or links.
- Claim only the owner's own work. Check with `git log --follow`: plain `git log` on a moved file shows who moved it.
- Siemens: stay within what the page and CV already say unless the owner confirms more is cleared. No colleague
  names, internal documents, sites or dates.
- Never publish the owner's phone number or street address. `cv.pdf` is a redacted copy (see `HANDOFF.md`).
- Before publishing a photo or video, look at it for other people, screens and confidential items.
- Short, plain wording. The owner prefers a short bio.

## Media

- Clips: H.264 MP4, yuv420p, at most 1280 px wide, 30 fps, 5-10 s, under about 3 MB, no audio, `+faststart`,
  with a poster image. Embed with `<video autoplay loop muted playsinline>`.
- No file over 25 MB. Long videos go on YouTube, embedded. Originals never go in git.
- Strip metadata from photos (phone photos carry GPS) and check the EXIF rotation.

## Working

- Preview with `python3 -m http.server 8000`, then check every link and look at the page at about 1280 px and 390 px
  wide. LinkedIn answers scripts with status 999, so the owner has to check that link.
- Work on `dev`. Commit or push only when the owner asks, and do not touch `main` without a clear go-ahead.
- No Claude attribution in commits or pull requests: no `Co-Authored-By`, no "Generated with".
