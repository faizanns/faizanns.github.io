# CLAUDE.md

Faizan Shaikh's portfolio, a static GitHub Pages site: one page (`index.html`), one stylesheet (`style.css`), and
JavaScript modules in `js/`. Read `HANDOFF.md` first for the current state and open items. `README.md` explains what
runs on the page, the file layout, the generated files and the media rules.

**This repo is public, on every branch.** Anything committed here, including these notes, can be read by anyone.

## Site rules

The owner dropped the earlier rules against JavaScript, animation and a second font in December 2026. Since then:

- No framework, no library, no build step, no request to another server. Everything the page loads is in this repo.
- The page must stay complete without JavaScript and without WebGL: every scene has a still image under it. After a
  change to how the robot looks or stands, render the stills again (`tools/stills.html`).
- Orange (`--orange`) marks what a visitor can move or switch. Do not use it for decoration.
- Two typefaces: Hubot Sans for titles, Mona Sans for everything else.
- No skill bars, counters, cards, "coming soon" sections or GIFs.
- Respect "reduce motion" and keep the pause button. Everything that can be dragged also works with the arrow keys.
- Keep the Open Graph tags and favicon working. `og:image` needs an absolute URL.
- Keep the credits in the footer. Do not add a "layout after ..." line; the owner had it removed.

## Content rules

- Thesis and duck project: no results or numbers until the owner says so. Both are in progress.
- The toy policy says nothing about the thesis. Keep that sentence on the page, and describe the toy's results in words.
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

- Preview with `python3 -m http.server 8000`, then check every link and look at the page at about 1280 px and 390 px
  wide. LinkedIn answers scripts with status 999, so the owner has to check that link.
- Code style: Prettier, 120 columns, single quotes.
- Work on `dev`. Commit or push only when the owner asks, and do not touch `main` without a clear go-ahead.
- No Claude attribution in commits or pull requests: no `Co-Authored-By`, no "Generated with".
