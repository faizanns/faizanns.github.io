# Handoff

State on 2026-12-14, for continuing on another device. Rules are in `CLAUDE.md`, how the page works is in `README.md`.
This file is public too.

## Start here

```bash
git clone -b dev git@github.com:faizanns/faizanns.github.io.git
cd faizanns.github.io
python3 -m http.server 8000      # open http://localhost:8000
```

Nothing to install: everything the page needs is in the repo.

## Where things stand

- The site is live at https://faizanns.github.io, published from `dev`. Every push to `dev` goes live. There is no `main`.
- Two views, with a switch at the top of both:
  - **Portfolio** (`index.html`), the default, laid out like a researcher's homepage: photo, short bio, projects (thesis,
    pick-and-place, Rocky, opdi-Tex scanner), experience, education, skills.
  - **3D demo** (`3d.html`), which says that it was built with an AI coding assistant: the same content around a live Unitree G1 and the camera mount figure.
- Each project has its own page in `projects/` (thesis, pick-and-place, rocky, scanner), linked from both views. They say
  more than the rows, from the same sources: the page texts, the CV and the cited papers.
- The short texts exist in both views and the facts again on the project pages. Change them together.
- Sources: the project texts are the owner's own, from the first version of the page. Experience, education and skills
  come from the CV.
- `media/rocky.mp4` was cut to its first 5.17 s, so that it ends with the duck held up, and got colour tags so that its
  sky matches the 3D view. `tools/encode_media.sh` does the same from the original.

## Open items

**For the owner to confirm**
1. The Experience section is new. It only uses the CV. Read it once and correct what sounds wrong.
2. In the 3D view, the camera mount figure stands next to the Siemens project. It uses the public G1 model and says so, but the owner
   should be happy with it there.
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
    When a device cannot keep up, the 3D scenes lower their resolution, and go back to the still image if that is not
    enough (`play` in `js/3d.js`).

## Decisions already made

- The standard page is the default and looks like a researcher's homepage. The 3D view stays available by the switch.
- The toy policy that stood in the thesis section was removed as not relevant.
- `media/scanner.jpg` is a crop of the owner's own photo, without metadata. The opdi-Tex text stays within the CV plus the
  general steps of the web interface: no customer names, internal documents or scanner details.
- Plain HTML, CSS and JavaScript without any library.
- No Google Scholar link (no papers yet), and no code links (the project repos are private).
- The supervisor is not named in the bio.
- The owner reports that the team leads approved using the pick-and-place repo work on this page.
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
