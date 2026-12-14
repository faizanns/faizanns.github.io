// The clips of both pages. They play only while they are on screen, rest on the last frame if asked to, and obey the
// pause button and the visitor's "reduce motion" setting.

export const motion = { paused: matchMedia('(prefers-reduced-motion: reduce)').matches };

const videos = [...document.querySelectorAll('video')];
const seen = new Set();

const apply = v => {
  if (motion.paused || !seen.has(v)) v.pause();
  else
    v.play().catch(e => {
      if (e.name === 'NotAllowedError') v.controls = true; // the browser blocks autoplay, for example to save power
    });
};

const watch = new IntersectionObserver(
  entries =>
    entries.forEach(e => {
      if (e.isIntersecting) seen.add(e.target);
      else seen.delete(e.target);
      apply(e.target);
    }),
  { threshold: 0.15 }
);

for (const v of videos) {
  const rest = +v.dataset.rest; // milliseconds
  if (rest) {
    v.loop = false;
    v.addEventListener('ended', () =>
      setTimeout(() => {
        v.currentTime = 0;
        apply(v);
      }, rest)
    );
  }
  watch.observe(v);
}

const button = document.querySelector('#pause');
const labels = { pause: button.textContent, play: button.dataset.play };
const label = () => {
  button.textContent = motion.paused ? labels.play : labels.pause;
};
button.addEventListener('click', () => {
  motion.paused = !motion.paused;
  videos.forEach(apply);
  label();
  document.dispatchEvent(new Event('motion')); // the 3D scenes listen to this
});
label();
button.hidden = false;
