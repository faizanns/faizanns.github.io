// Where did reinforcement learning change the network? Activation patching and feature ablation on a policy small
// enough to run hundreds of times per frame. See toy.js for the network and tools/train_toy.mjs for its training.

import { Toy } from './toy.js';
import { clamp, mix, spring } from './math.js';

const GRID = 40; // start positions per side of the table
const QUICK = 240; // how many of them give a first estimate
const DOTS = 300;
const TAIL = 38; // length of their trails
const PACE = 0.17; // share of a policy step per frame
const FIELD = 26; // resolution of the feature maps
const WHITE = [236, 241, 244];
const BLUE = [125, 184, 247];
const DARK = [26, 32, 37];
const ORANGE = '#ff4d12';
const rgb = (c, a = 1) => `rgb(${c[0] | 0} ${c[1] | 0} ${c[2] | 0} / ${a})`;
const blend = (a, b, t) => a.map((x, i) => mix(x, b[i], t));
const NONE = new Set();

export class Patch {
  constructor({ table, net, maps }, data, { calm = false } = {}) {
    this.toy = new Toy(data);
    this.table = table;
    this.net = net;
    this.calm = calm;
    this.bowl = [-0.55, -0.45];
    this.probe = null;
    this.time = 0;
    this.slide = { p: [0], v: [0] }; // the orange frame, on its way to the chosen layer
    this.map = new Float32Array(GRID * GRID);
    this.shown = new Float32Array(GRID * GRID); // 0 where a start misses the bowl, up to 1 where it arrives soon
    this.order = Array.from(this.map.keys()).sort(() => Math.random() - 0.5);
    this.cells = this.order.map(i => [(((i % GRID) + 0.5) / GRID) * 2 - 1, 1 - ((((i / GRID) | 0) + 0.5) / GRID) * 2]);
    this.reach = new Float32Array(this.toy.layers + 1);
    this.bars = { p: Array.from(this.reach), v: Array.from(this.reach) };
    this.glow = Object.assign(document.createElement('canvas'), { width: GRID, height: GRID });
    this.dots = Array.from({ length: DOTS }, () => this.spawn({ trail: [] }, true));
    this.sparks = [];
    this.maps = maps.map(button => ({ button, canvas: button.querySelector('canvas'), feature: -1 }));
    this.set(0);
  }

  // ---------- controls ----------

  // Copy the activation after layer `cut` from the network after RL into the one before RL
  set(cut) {
    this.toy.cut = cut;
    this.toy.off.clear();
    const data = cut ? this.fields() : null;
    this.rank(data);
    this.paint(data);
    this.refresh();
  }
  move(x, y) {
    const far = this.toy.box + this.toy.bowl + 0.02;
    x = clamp(x, -0.84, 0.84);
    y = clamp(y, -0.84, 0.84);
    if (Math.max(Math.abs(x), Math.abs(y)) < far) {
      if (Math.abs(x) > Math.abs(y)) x = Math.sign(x || 1) * far;
      else y = Math.sign(y || 1) * far;
    } // not inside the box
    this.bowl = [x, y];
    this.paint();
    this.refresh(true);
  }
  toggle(i) {
    const f = this.maps[i].feature;
    const { off } = this.toy;
    if (f < 0) return;
    off.has(f) ? off.delete(f) : off.add(f);
    this.paint();
    this.refresh();
  }

  // ---------- which starts reach the bowl: worked out bit by bit, a few milliseconds per frame ----------

  refresh(all = false) {
    this.next = 0;
    if (all || !this.todo) {
      this.todo = [];
      for (let c = 0; c <= this.toy.layers; c++) this.todo.push({ cut: c, next: 0, hits: 0 });
    }
  }

  work(budget) {
    const {
      toy,
      bowl: [gx, gy],
      map,
      order,
      cells,
      todo,
    } = this;
    const end = performance.now() + budget;
    do {
      if (this.next < order.length) {
        const [x, y] = cells[this.next];
        map[order[this.next]] = Math.max(Math.abs(x), Math.abs(y)) < toy.box + 0.02 ? 0 : toy.arrives(x, y, gx, gy);
        if (++this.next === QUICK || this.next === order.length) {
          // the order is random, so the first few hundred already give a good estimate
          let hits = 0;
          let free = 0;
          for (let i = 0; i < this.next; i++) {
            const [x, y] = cells[i];
            if (Math.max(Math.abs(x), Math.abs(y)) >= toy.box + 0.02) {
              free++;
              hits += map[order[i]] > 0;
            }
          }
          this.share = hits / free;
          this.onsettle?.();
        }
      } else if (todo.length) {
        // then the same question for every other layer, on fewer starts
        const job = todo[0];
        const { cut, off } = toy;
        toy.cut = job.cut;
        toy.off = NONE;
        for (let k = 0; k < 4; k++) {
          const [x, y] = cells[(job.next++ * 7) % cells.length];
          if (Math.max(Math.abs(x), Math.abs(y)) < toy.box + 0.02) continue;
          job.n = (job.n ?? 0) + 1;
          job.hits += toy.arrives(x, y, gx, gy) > 0;
        }
        toy.cut = cut;
        toy.off = off;
        if (job.next >= 160) {
          this.reach[job.cut] = job.hits / job.n;
          todo.shift();
          if (!todo.length) this.onsettle?.();
        }
      } else return;
    } while (performance.now() < end);
  }

  // ---------- simulation ----------

  spawn(d, anywhere) {
    do {
      d.x = Math.random() * 1.9 - 0.95;
      d.y = Math.random() * 1.9 - 0.95;
    } while (Math.max(Math.abs(d.x), Math.abs(d.y)) < this.toy.box + 0.04);
    d.trail.length = 0;
    d.slow = 0;
    d.age = anywhere ? Math.random() * 200 : 0;
    d.dead = 0;
    return d;
  }

  step(dt) {
    const {
      toy,
      bowl: [gx, gy],
    } = this;
    const k = PACE * dt * 60;
    this.time += dt;
    this.work(this.calm ? 8 : 4.5);
    spring(this.slide, [toy.cut], 16, dt);
    spring(this.bars, Array.from(this.reach), 12, dt);
    for (let i = 0; i < this.map.length; i++) this.shown[i] += (this.map[i] - this.shown[i]) * (1 - Math.exp(-12 * dt));
    if (this.calm) return;
    for (const d of this.dots) {
      if (d.dead) {
        if (d.trail.length) d.trail.splice(0, 4);
        if (!d.trail.length) this.spawn(d);
        continue;
      }
      const v = toy.velocity(d.x, d.y, gx, gy);
      d.x += v[0] * toy.step * k;
      d.y += v[1] * toy.step * k;
      d.age += dt * 60;
      d.slow = Math.hypot(v[0], v[1]) < 0.12 ? d.slow + 1 : 0;
      d.trail.push(d.x, d.y);
      if (d.trail.length > TAIL * 2) d.trail.splice(0, 2);
      if (Math.hypot(d.x - gx, d.y - gy) < toy.bowl * 0.72) {
        d.dead = 1;
        this.sparks.push({ x: d.x, y: d.y, t: 0 });
      } else if (
        Math.max(Math.abs(d.x), Math.abs(d.y)) < toy.box + 0.012 ||
        Math.max(Math.abs(d.x), Math.abs(d.y)) > 0.985 ||
        d.age > 420 ||
        d.slow > 50
      )
        d.dead = 1;
    }
    for (const s of this.sparks) s.t += dt * 2.6;
    this.sparks = this.sparks.filter(s => s.t < 1);
  }

  // ---------- features: where on the table is each one active? ----------

  // Codes of both networks for every position on the table, with the bowl where it is now
  fields() {
    const {
      toy,
      bowl: [gx, gy],
    } = this;
    const l = toy.cut;
    const run = (net, x, y) => {
      let a = toy.before[0];
      let b = toy.before[1];
      toy.enter(net[0], x, y, gx, gy, a);
      for (let k = 0; k < l; k++) {
        toy.layer(net, k, a, b);
        [a, b] = [b, a];
      }
      return Float32Array.from(toy.encode(l, a));
    };
    const after = [];
    const before = [];
    for (let j = 0; j < FIELD; j++)
      for (let i = 0; i < FIELD; i++) {
        const x = ((i + 0.5) / FIELD) * 2 - 1;
        const y = 1 - ((j + 0.5) / FIELD) * 2;
        after.push(run(toy.rl, x, y));
        before.push(run(toy.sft, x, y));
      }
    return { after, before };
  }

  // Give the maps to the features that are active most
  rank(data) {
    const { toy } = this;
    if (!data) {
      for (const m of this.maps) m.feature = -1;
      return;
    }
    const { after, before } = data;
    const mass = Array.from({ length: toy.features }, (_, f) =>
      after.reduce((s, a, i) => s + a[f] + 0.5 * before[i][f], 0)
    );
    const best = [...mass.keys()].sort((a, b) => mass[b] - mass[a]);
    this.maps.forEach((m, i) => {
      m.feature = best[i];
    });
  }

  paint(data = this.toy.cut ? this.fields() : null) {
    const { toy } = this;
    this.maps.forEach(({ button, canvas, feature: f }, i) => {
      const c = canvas.getContext('2d');
      const img = c.createImageData(FIELD, FIELD);
      const off = toy.off.has(f);
      button.disabled = f < 0;
      button.setAttribute('aria-pressed', !off && f >= 0);
      button.setAttribute('aria-label', f < 0 ? 'No feature' : `Feature ${f + 1}`);
      const top = data ? Math.max(0.05, ...data.after.map(a => a[f]), ...data.before.map(a => a[f])) : 1;
      for (let k = 0; k < FIELD * FIELD; k++) {
        const a = data ? data.after[k][f] / top : 0;
        const b = data ? data.before[k][f] / top : 0;
        const fresh = a > 0 ? clamp(((a - b) / a) * 1.3, 0, 1) : 0; // blue: stronger after RL than before
        img.data.set([...blend(DARK, blend(WHITE, BLUE, fresh), Math.pow(a, 0.8)), 255], k * 4);
      }
      c.putImageData(img, 0, 0);
    });
  }

  // ---------- pictures ----------

  resize(max = 2) {
    const d = (this.ratio = Math.min(devicePixelRatio || 1, max));
    for (const c of [this.table, this.net]) {
      const w = Math.round(c.clientWidth * d);
      const h = Math.round(c.clientHeight * d);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
    }
  }

  draw() {
    this.drawTable();
    this.drawNet();
  }

  drawTable() {
    const {
      table: c,
      toy,
      dots,
      shown,
      glow,
      ratio: d,
      bowl: [gx, gy],
    } = this;
    const g = c.getContext('2d');
    const S = c.width;
    const X = x => ((x + 1) / 2) * S;
    const Y = y => ((1 - y) / 2) * S;
    const r = (toy.bowl / 2) * S;
    g.clearRect(0, 0, S, S);
    const G = glow.getContext('2d');
    const img = G.createImageData(GRID, GRID);
    for (let i = 0; i < shown.length; i++)
      img.data.set([...BLUE, shown[i] > 0.01 ? 34 + 120 * shown[i] ** 2.2 : 0], i * 4);
    G.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(glow, 0, 0, S, S);

    // Trails, newest part brightest; dots that start where the policy works are drawn white, the others grey
    const here = p =>
      shown[clamp((((1 - p.y) / 2) * GRID) | 0, 0, GRID - 1) * GRID + clamp((((p.x + 1) / 2) * GRID) | 0, 0, GRID - 1)];
    g.lineCap = 'round';
    g.lineWidth = 1.6 * d;
    for (const lost of [true, false]) {
      for (let part = 0; part < 4; part++) {
        g.beginPath();
        for (const p of dots) {
          const t = p.trail;
          const n = t.length / 2;
          if (n < 3 || here(p) < 0.12 !== lost) continue;
          const a = Math.floor((n * part) / 4);
          const b = Math.min(n - 1, Math.floor((n * (part + 1)) / 4));
          g.moveTo(X(t[a * 2]), Y(t[a * 2 + 1]));
          for (let i = a + 1; i <= b; i++) g.lineTo(X(t[i * 2]), Y(t[i * 2 + 1]));
        }
        g.strokeStyle = lost ? rgb([128, 140, 150], 0.1 + 0.16 * part) : rgb([255, 255, 255], 0.12 + 0.27 * part);
        g.stroke();
      }
    }

    const b = (toy.box / 2) * S;
    g.beginPath();
    g.roundRect(S / 2 - b, S / 2 - b, 2 * b, 2 * b, 10 * d);
    g.fillStyle = '#39424a';
    g.fill();
    g.beginPath();
    g.roundRect(S / 2 - b, S / 2 - b, 2 * b, 2 * b - 7 * d, 10 * d);
    g.fillStyle = '#4a555e';
    g.fill();

    g.beginPath();
    g.arc(X(gx), Y(gy), r, 0, 7);
    g.fillStyle = 'rgb(14 17 19 / .55)';
    g.fill();
    for (const s of this.sparks) {
      g.beginPath();
      g.arc(X(s.x), Y(s.y), r * 0.55 * s.t + 2 * d, 0, 7);
      g.strokeStyle = rgb([255, 255, 255], (1 - s.t) * 0.9);
      g.lineWidth = 1.5 * d;
      g.stroke();
    }
    g.beginPath();
    g.arc(X(gx), Y(gy), r, 0, 7);
    g.strokeStyle = ORANGE;
    g.lineWidth = 4 * d;
    g.stroke();

    // The position whose activations are shown next to the table
    const p = this.watched();
    const v = toy.velocity(p.x, p.y, gx, gy);
    const l = 30 * d;
    const x = X(p.x);
    const y = Y(p.y);
    const ex = x + v[0] * l;
    const ey = y - v[1] * l;
    g.strokeStyle = g.fillStyle = '#fff';
    g.lineWidth = 2.4 * d;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(ex, ey);
    g.stroke();
    g.beginPath();
    g.arc(x, y, 6.5 * d, 0, 7);
    g.fill();
    g.beginPath();
    g.arc(x, y, 12 * d, 0, 7);
    g.strokeStyle = 'rgb(255 255 255 / .45)';
    g.lineWidth = 1.5 * d;
    g.stroke();
  }

  watched() {
    if (this.probe) return this.probe;
    if (this.calm) return { x: 0.62, y: 0.5 };
    if (!this.lead || this.lead.dead)
      this.lead = this.dots.filter(d => !d.dead).sort((a, b) => a.age - b.age)[0] ?? this.dots[0];
    return this.lead;
  }

  // Two rows of tiles with the 16 numbers of the stream after every layer. Top: after RL. Bottom: before RL, with the copy.
  drawNet() {
    const {
      net: c,
      toy,
      ratio: d,
      slide,
      bars,
      bowl: [gx, gy],
    } = this;
    const g = c.getContext('2d');
    const pad = 8 * d;
    const W = c.width - 2 * pad;
    const H = c.height - 2 * pad;
    const n = toy.layers + 1;
    const size = W / (n + (n - 1) * 0.28);
    const pitch = size * 1.28;
    const p = this.watched();
    const row = [0, 1.62 * size];
    const base = H;
    const bar = 0.72 * size;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.translate(pad, pad); // room for the frame around the tiles
    const run = (first, other, cut) => {
      const S = [new Float32Array(toy.n)];
      toy.enter(first[0], p.x, p.y, gx, gy, S[0]);
      for (let l = 0; l < toy.layers; l++) {
        if (l === cut) {
          toy.ablate(cut, S[l]);
        }
        S.push(new Float32Array(toy.n));
        toy.layer(l < cut ? first : other, l, S[l], S[l + 1]);
      }
      if (cut === toy.layers) toy.ablate(cut, S[cut]);
      return S;
    };
    const after = run(toy.rl, toy.rl, -1);
    const before = run(toy.sft, toy.sft, -1);
    const mixed = run(toy.rl, toy.sft, toy.cut);
    const level = v => 0.5 + 0.5 * Math.tanh(v * 0.75);
    const k = slide.p[0];
    const cell = size / 4;
    const gap = 2 * d;
    const tile = (x, y, values, colour) => {
      for (let i = 0; i < 16; i++) {
        g.fillStyle = rgb(blend(DARK, colour(i), level(values[i])));
        g.beginPath();
        g.roundRect(x + (i % 4) * cell + gap / 2, y + ((i / 4) | 0) * cell + gap / 2, cell - gap, cell - gap, 2 * d);
        g.fill();
      }
    };
    for (let l = 0; l < n; l++) {
      const x = l * pitch;
      const copied = l >= toy.cut;
      if (l)
        for (const [i, y] of row.entries()) {
          g.fillStyle = i === 0 || l > toy.cut ? rgb(BLUE, i === 0 ? 0.55 : 0.55) : 'rgb(255 255 255 / .3)';
          g.fillRect(x - pitch + size + 3 * d, y + size / 2 - d * 0.75, pitch - size - 6 * d, 1.5 * d);
        }
      tile(x, row[0], after[l], () => BLUE);
      tile(x, row[1], copied ? mixed[l] : before[l], i =>
        copied ? blend(WHITE, BLUE, clamp(Math.abs(mixed[l][i] - before[l][i]) * 2.2, 0, 1)) : WHITE
      );
      g.fillStyle = 'rgb(255 255 255 / .10)';
      g.fillRect(x, base - bar, size, bar);
      g.fillStyle = l === toy.cut ? ORANGE : rgb(WHITE, 0.75);
      const h = Math.max(1.5 * d, bars.p[l] * bar);
      g.fillRect(x, base - h, size, h);
    }
    // the orange frame and the copy arrow
    const x = k * pitch;
    const o = 5 * d;
    const mid = x + size / 2;
    const y0 = row[0] + size + o + 4 * d;
    const y1 = row[1] - o - 5 * d;
    g.strokeStyle = g.fillStyle = ORANGE;
    g.lineWidth = 3 * d;
    for (const y of row) {
      g.beginPath();
      g.roundRect(x - o + 1.5 * d, y - o + 1.5 * d, size + 2 * o - 3 * d, size + 2 * o - 3 * d, 7 * d);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(mid, y0);
    g.lineTo(mid, y1 - 6 * d);
    g.stroke();
    g.beginPath();
    g.moveTo(mid - 8 * d, y1 - 9 * d);
    g.lineTo(mid + 8 * d, y1 - 9 * d);
    g.lineTo(mid, y1);
    g.fill();
  }
}
