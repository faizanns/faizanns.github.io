# faizanns.github.io

Personal research portfolio. Plain HTML and one stylesheet (`style.css`); no framework, no build step.

```
index.html               the whole site: intro, links, projects
style.css                the one stylesheet
media/                   project clips (.mp4), posters and stills (.jpg)
images/photo.jpg         profile photo
cv.pdf                   CV (phone number and address removed)
tools/encode_media.sh    re-creates media/ from the original recordings
HANDOFF.md, CLAUDE.md    current state and working rules, for continuing on another device
```

## Preview locally

```bash
python3 -m http.server 8000      # then open http://localhost:8000
```

## Media rules

- Clips: H.264 MP4, at most 1280 px wide, 30 fps, no audio, `+faststart`. Teasers are 5-10 s and under ~3 MB.
- Embedded as `<video autoplay loop muted playsinline poster=...>`. No GIFs.
- No file over 25 MB in the repo; long videos go on YouTube and are embedded.
- Original recordings stay in the project repositories, never here (`.gitignore` blocks `content/`, `raw/` and raw formats).

To rebuild the media (needs ffmpeg and Pillow):

```bash
FFMPEG=ffmpeg ROCKY=~/dev/rocky-chicken-rl THESIS=~/dev/thesis \
  PICKPLACE=~/dev/siemens_work/g1-pickplace tools/encode_media.sh
```
