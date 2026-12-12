# Handoff

State on 2026-12-12, for continuing on another device. Rules are in `CLAUDE.md`. This file is public too.

## Start here

```bash
git clone -b dev git@github.com:faizanns/faizanns.github.io.git
cd faizanns.github.io
python3 -m http.server 8000      # open http://localhost:8000
```

Nothing to install: all encoded media is in the repo.

## Where things stand

- The page is complete and usable: intro, photo, links, CV and three projects.
- All work is on `dev`. There is no `main` yet.
- The site began as a home page plus two project pages. The owner chose a single page, because most work is
  still in progress, and the project pages were dropped before the first commit.

| Project | Left side | Text |
|---|---|---|
| Thesis: what RL changes inside a VLA policy | `media/vla.mp4`, before and after RL side by side | question and method, no numbers |
| Humanoid pick-and-place (Siemens) | `media/pickplace.jpg`, a simulation still | team goal, then the owner's parts, one number (1.7 mm) |
| Rocky vs. the Chicken | `media/rocky.mp4`, the robot runs in and grabs the duck | question and setup, no numbers |

## Open items

**Waiting for files from the owner**
1. VR teleoperation videos: add a fourth row, "Teleoperating the G1 with VR". The CV lists Meta Quest, Apple Vision
   Pro and Pico, and a contribution to
   [xr_teleoperate](https://github.com/unitreerobotics/xr_teleoperate). Ask for the pull request or commit to link;
   the contribution itself has not been looked up. Confirm that lab footage is cleared to publish.
2. A photo of the owner working on the hardware, for example attaching the Dex3 hands. It could replace the
   pick-and-place still.
3. A pick-and-place clip of the owner's own, probably on the lab workstation. The clips in that project's repo are a
   colleague's, so they were not used.

**Waiting for a decision**
4. A short Experience section (roles and dates from the CV). Proposed because the page feels thin; not answered yet.
5. A gallery was considered. The suggestion was to wait until there are about six good photos or clips.
6. Going live: create `main`, then check Settings > Pages. `HANDOFF.md` and `CLAUDE.md` would be served by the site
   if they are on the published branch, so consider leaving them out of `main`.

**To check by hand**
7. The LinkedIn link, `linkedin.com/in/faizan-ns`. The owner confirmed the handle; scripts cannot open the page.

## Decisions already made

- No Google Scholar link (no papers yet), and no code links (the project repos are private).
- The supervisor is not named in the bio.
- The owner reports that the team leads approved using the pick-and-place repo work on this page.
- The duck clip follows a LAFAN1 motion (CC BY-NC-ND 4.0). The owner chose to show one short clip with credit.
  Keep it to that one clip.

## Media sources

`tools/encode_media.sh` rebuilds `media/` from original recordings. The originals for the thesis and duck clips are
git-ignored in their own repos, so cloning those repos on another device will not bring them. To change those clips,
copy the originals from the first laptop. The script stops at the first missing source, so for one new clip run a
single ffmpeg command with the same settings instead.

That laptop had no system ffmpeg; a static build was used, which lacks the `drawtext` filter.

## Updating the CV

`cv.pdf` is a copy of the owner's CV with the phone number and street address removed. For a new version, redact the
text itself, for example with PyMuPDF's `add_redact_annot` and `apply_redactions`; a white box only hides it. Then
confirm with `pdftotext cv.pdf -` that both are gone, and look at the rendered page.
