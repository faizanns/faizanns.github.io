// The "On this page" list on a project page: marks the section being read. Without this script the list still works
// as plain links.
const links = [...document.querySelectorAll('.toc a')];
const targets = links.map(a => document.getElementById(a.hash.slice(1)));

let queued = false;
const mark = () => {
  queued = false;
  const line = innerHeight * 0.3;
  let current = -1;
  targets.forEach((t, i) => {
    if (t && t.getBoundingClientRect().top <= line) current = i;
  });
  links.forEach((a, i) => {
    if (i === current) a.setAttribute('aria-current', 'location');
    else a.removeAttribute('aria-current');
  });
};
const queue = () => {
  if (!queued) requestAnimationFrame(mark);
  queued = true;
};
addEventListener('scroll', queue, { passive: true });
addEventListener('resize', queue);
mark();

// Colour themes to compare while the page is a draft: ?theme=blue or ?theme=mono (project.css). The default needs no
// parameter. Remove once one is chosen.
const theme = new URLSearchParams(location.search).get('theme');
if (theme === 'blue' || theme === 'mono') document.documentElement.dataset.theme = theme;
