// Page glue of the game: loads the robot and runs the scene only while it is on screen.

import { loadModel } from './robot.js';
import { Hero } from './hero.js';
import { Game } from './game.js';
import { motion } from './videos.js';

const $ = s => document.querySelector(s);
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// Run a scene's step and draw while its canvas is visible. When frames take too long, draw fewer pixels. If that does
// not help, the limit is elsewhere, for example a phone saving power: go back to full resolution. Where nothing helps,
// `quit` returns to the still image.
function play(scene, canvas, after, quit) {
  let weak = false;
  let visible = false;
  let running = false;
  let last = 0;
  let ratio = Math.min(2, devicePixelRatio || 1);
  let before = null; // resolution and frame time before the last reduction
  let settled = false;
  let times = []; // of the frames since the last change
  let spent = 0;

  const measure = () => {
    times = [];
    spent = -1; // the first frame after a change does not count
  };
  const adapt = ms => {
    if (settled) return;
    if (spent < 0) {
      spent = 0;
      return;
    }
    times.push(ms);
    spent += ms;
    if (times.length < 5 || (times.length < 32 && spent < 1500)) return;
    // Nearly a third of the frames may be late, so a hiccup or a tab coming back changes nothing
    const time = times.sort((a, b) => a - b)[Math.floor(times.length * 0.7)];
    measure();
    if (time < 22) before = null;
    else if (before && time > 0.85 * before.time) {
      ratio = before.ratio;
      settled = true;
    } else if (ratio > 0.7) {
      before = { ratio, time };
      ratio = Math.max(0.7, ratio * (time > 90 ? 0.35 : 0.7));
    } else settled = true;
    if (settled && time > 70) weak = true;
  };

  const tick = now => {
    running = visible && !document.hidden && !weak;
    if (weak) {
      watch.disconnect();
      quit();
    }
    if (!running) return;
    const ms = now - last;
    last = now;
    adapt(ms);
    scene.resize(ratio);
    for (let t = Math.min(ms, 50) / 1000; t > 1e-4; t -= 1 / 60) scene.step(Math.min(t, 1 / 60));
    scene.draw();
    after(scene);
    requestAnimationFrame(tick);
  };
  const start = () => {
    if (!visible || running || document.hidden) return;
    running = true;
    last = performance.now() - 16;
    measure();
    requestAnimationFrame(tick);
  };
  const watch = new IntersectionObserver(
    ([e]) => {
      visible = e.isIntersecting;
      start();
    },
    { rootMargin: '80px' }
  );
  watch.observe(canvas);
  document.addEventListener('visibilitychange', start);
}

// ---------- the robot and the game ----------

function hero(model) {
  const root = $('.hero');
  const stage = $('#stage');
  const canvas = $('#stage canvas');
  const handle = $('.handle');
  const names = $('.names');
  const panel = $('#demo');
  const debug = $('#debug');
  const scene = new Hero(canvas, model, { calm: motion.paused });
  scene.R.resize();

  // How far the robot may walk without covering the text in the corners, and where that text is
  let texts = [];
  const fit = () => {
    const metres = canvas.clientWidth / ((canvas.clientHeight * scene.frame.fill) / 1.33);
    scene.range = innerWidth <= 860 ? 0 : Math.max(0, Math.min(1.1, metres / 2 - 1));
    const { left, top } = canvas.getBoundingClientRect();
    texts = [...root.querySelectorAll('p, .demo, .view')]
      .map(e => e.getBoundingClientRect())
      .map(b => ({
        left: b.left - left - 8,
        right: b.right - left + 8,
        top: b.top - top - 14,
        bottom: b.bottom - top + 14,
      }));
  };
  fit();
  addEventListener('resize', fit);

  // Mouse: the cube follows the pointer anywhere on the stage. Touch: drag the cube, or tap where it should go.
  let release; // after a tap the cube stays for a while, then drifts on
  const at = e => {
    const b = canvas.getBoundingClientRect();
    scene.point((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height);
  };
  root.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' && !calm.matches) {
      if (e.target.closest('a, label, .demo, .view')) scene.point();
      else at(e);
    }
  });
  root.addEventListener('pointerleave', () => scene.point());
  stage.addEventListener('click', e => {
    if (e.target !== handle) {
      at(e);
      clearTimeout(release);
      if (matchMedia('(hover: none)').matches && !game.on) release = setTimeout(() => scene.point(), 4000);
    }
  });
  handle.addEventListener('pointerdown', e => {
    handle.setPointerCapture(e.pointerId);
    clearTimeout(release);
  });
  handle.addEventListener('pointermove', e => {
    if (handle.hasPointerCapture(e.pointerId)) at(e);
  });
  handle.addEventListener('pointerup', () => scene.point());
  handle.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-0.045, 0], ArrowRight: [0.045, 0], ArrowUp: [0, -0.06], ArrowDown: [0, 0.06] }[e.key];
    if (!d) return;
    e.preventDefault();
    const [u, v] = scene.pointer ?? scene.cam.project(scene.box.p);
    scene.point(Math.max(0.02, Math.min(0.98, u + d[0])), Math.max(0.02, Math.min(0.98, v + d[1])));
  });
  handle.addEventListener('blur', () => scene.point());
  debug.addEventListener('change', () => {
    fit();
    scene.debug = debug.checked;
    root.classList.toggle('debug', debug.checked);
  });

  // The game. Its clock is the scene's, so it stops while the page is hidden.
  const free = (u, v, r) => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const [x, y, k] = [u * w, v * h, r * h + 6];
    if (x < k || x > w - k || y < k || y > h - k) return false;
    return !texts.some(b => x + k > b.left && x - k < b.right && y + k > b.top && y - k < b.bottom);
  };
  const game = (scene.game = new Game(scene, free));
  const ring = $('.ring');
  const fill = $('.ring .fill');
  const start = $('#play');
  const says = $('#says');
  const score = { rings: $('#g-rings'), left: $('#g-left'), best: $('#g-best') };
  const KEY = 'ring-best';
  let best = 0;
  try {
    best = +localStorage.getItem(KEY) || 0;
  } catch {} // storage can be switched off
  score.best.textContent = best;
  const rest = () => {
    root.classList.remove('playing');
    start.textContent = 'Play again';
  };
  start.addEventListener('click', () => {
    if (game.on) {
      game.stop();
      says.textContent = 'Stopped.';
      rest();
      return;
    }
    fit();
    if (innerWidth <= 860) stage.scrollIntoView({ block: 'start' });
    clearTimeout(release);
    game.start();
    root.classList.add('playing');
    start.textContent = 'Stop';
    says.textContent = '';
    handle.focus({ preventScroll: true }); // so that the arrow keys work at once
  });
  const advance = () => {
    const event = game.step();
    if (event === 'end') {
      const record = game.score > best;
      if (record) {
        best = game.score;
        try {
          localStorage.setItem(KEY, best);
        } catch {}
      }
      says.textContent = `Time is up: ${game.score} ${game.score === 1 ? 'ring' : 'rings'}.${record ? ' A new best.' : ''}`;
      rest();
    }
    if (game.ring?.r) {
      const { u, v, r } = game.ring;
      const size = 2 * r * canvas.clientHeight;
      ring.style.width = ring.style.height = `${size}px`;
      ring.style.transform = `translate(${u * canvas.clientWidth - size / 2}px, ${v * canvas.clientHeight - size / 2}px)`;
      fill.style.strokeDashoffset = 1 - game.fill;
    }
    const left = Math.ceil(game.left);
    if (+score.left.textContent !== left) score.left.textContent = left;
    if (+score.rings.textContent !== game.score) score.rings.textContent = game.score;
    if (+score.best.textContent !== best) score.best.textContent = best;
  };

  const out = { error: $('#n-error'), margin: $('#n-margin'), ms: $('#n-ms') };
  const tags = scene.names().map(() => names.appendChild(document.createElement('span')));
  let next = 0;
  const show = s => {
    advance();
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const [u, v] = s.cam.project(s.box.p);
    handle.style.transform = `translate(${u * w}px, ${v * h}px)`;
    if (s.xray > 0)
      s.names().forEach(([text, x, y, from], i) => {
        const l = x - from * text.length * 7.5; // about as wide as the text
        const r = l + text.length * 7.5;
        tags[i].textContent = text;
        tags[i].style.transform = `translate(${x}px, ${y}px) translate(${-100 * from}%, -50%)`;
        tags[i].style.opacity = +!texts.some(b => r > b.left && l < b.right && y > b.top && y < b.bottom);
      });
    if (s.time > next) {
      next = s.time + 0.12;
      const { error, margin, ms, walking } = s.stats;
      out.error.textContent = `${(error * 1000).toFixed(error < 0.1 ? 1 : 0)} mm`;
      out.margin.textContent = walking ? 'walking' : `${(margin * 1000).toFixed(0)} mm`;
      out.ms.textContent = `${ms.toFixed(2)} ms`;
    }
    if (!root.classList.contains('live')) root.classList.add('live');
  };
  play(scene, canvas, show, () => {
    root.classList.remove('live', 'debug', 'playing');
    handle.hidden = panel.hidden = true;
    $('#sorry').hidden = false;
  });
  handle.hidden = panel.hidden = false;
  return scene;
}

// ---------- start ----------

const scenes = [];
document.addEventListener('motion', () =>
  scenes.forEach(s => {
    s.calm = motion.paused;
  })
);
try {
  scenes.push(hero(await loadModel('robot/g1.bin')));
} catch (e) {
  $('#sorry').hidden = false;
  console.warn('The robot cannot run here, so the page shows its still.', e);
}
// For the browser's console and for automated checks
window.READY = true;
window.scenes = scenes;
