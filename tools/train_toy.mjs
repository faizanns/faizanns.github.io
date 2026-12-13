// Trains the toy policy of the thesis figure and writes js/toy.json. Plain JavaScript, no dependencies, under two
// minutes on a laptop, the same result every time: node tools/train_toy.mjs
//
// Task: steer a dot over a table, around a box, into a bowl. Input: positions of dot and bowl. Output: velocity.
//   1. Imitation: the demonstrations only go from the left side of the table to the right side.
//   2. PPO: the same network keeps learning by trial and error, with starts and bowls everywhere.
//   3. A sparse autoencoder learns to rewrite one layer's activation as a few active features.

import { writeFileSync } from 'node:fs';

const SEED = +(process.env.SEED ?? 3);
const N = 16; // width of the stream
const H = 16; // hidden units per layer
const L = 6; // layers
const BOX = 0.27; // half the edge of the box; the table reaches from -1 to 1
const BOWL = 0.13; // radius of the bowl
const STEP = 0.055; // way per step at full speed
const TIME = 64; // steps per attempt

// ---------- small maths ----------

let s = SEED;
const random = () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
const range = (a, b) => a + (b - a) * random();
const matrix = (n, scale) => Float64Array.from({ length: n }, () => normal() * scale);

class Adam {
  constructor(params, rate) {
    this.params = params;
    this.rate = rate;
    this.t = 0;
    this.m = params.map(p => new Float64Array(p.length));
    this.v = params.map(p => new Float64Array(p.length));
  }
  step(grads, rate = this.rate) {
    const a = 1 - 0.9 ** ++this.t;
    const b = 1 - 0.999 ** this.t;
    this.params.forEach((p, k) => {
      const g = grads[k];
      const m = this.m[k];
      const v = this.v[k];
      for (let i = 0; i < p.length; i++) {
        m[i] += 0.1 * (g[i] - m[i]);
        v[i] += 0.001 * (g[i] * g[i] - v[i]);
        p[i] -= (rate * m[i]) / a / (Math.sqrt(v[i] / b) + 1e-8);
      }
    });
  }
}

// ---------- network: h0 = In x,  h(l+1) = h(l) + Up tanh(Down h(l) + b),  output = Out h(L) ----------

class Net {
  constructor(inputs, outputs, n = N, h = H, layers = L) {
    Object.assign(this, { inputs, outputs, n, h, layers });
    this.params = [matrix(n * (inputs + 1), 0.6)];
    for (let l = 0; l < layers; l++)
      this.params.push(matrix(h * (n + 1), (0.45 / Math.sqrt(n)) * 2), matrix(n * h, 0.3 / Math.sqrt(h)));
    this.params.push(matrix(outputs * (n + 1), 0.1));
    this.grads = this.params.map(p => new Float64Array(p.length));
    this.stream = Array.from({ length: layers + 1 }, () => new Float64Array(n));
    this.act = Array.from({ length: layers }, () => new Float64Array(h));
    this.out = new Float64Array(outputs);
    this.x = null;
  }
  clone() {
    const c = new Net(this.inputs, this.outputs, this.n, this.h, this.layers);
    c.params.forEach((p, i) => p.set(this.params[i]));
    return c;
  }
  affine(W, x, n, y) {
    const m = y.length;
    for (let i = 0; i < m; i++) {
      let v = W[i * (n + 1) + n];
      for (let j = 0; j < n; j++) v += W[i * (n + 1) + j] * x[j];
      y[i] = v;
    }
  }
  layer(l, from, to) {
    const { n, h, params, act } = this;
    const a = act[l];
    this.affine(params[1 + 2 * l], from, n, a);
    const U = params[2 + 2 * l];
    for (let j = 0; j < h; j++) a[j] = Math.tanh(a[j]);
    for (let i = 0; i < n; i++) {
      let v = from[i];
      for (let j = 0; j < h; j++) v += U[i * h + j] * a[j];
      to[i] = v;
    }
  }
  forward(x) {
    this.x = x;
    this.affine(this.params[0], x, this.inputs, this.stream[0]);
    for (let l = 0; l < this.layers; l++) this.layer(l, this.stream[l], this.stream[l + 1]);
    this.affine(this.params.at(-1), this.stream[this.layers], this.n, this.out);
    return this.out;
  }
  backward(d) {
    // adds the gradient of sum(d * output) to this.grads
    const { n, h, inputs, layers, params, grads } = this;
    let e = new Float64Array(n);
    const Wo = params.at(-1);
    const Go = grads.at(-1);
    const top = this.stream[layers];
    for (let i = 0; i < d.length; i++) {
      for (let j = 0; j < n; j++) {
        Go[i * (n + 1) + j] += d[i] * top[j];
        e[j] += d[i] * Wo[i * (n + 1) + j];
      }
      Go[i * (n + 1) + n] += d[i];
    }
    for (let l = layers - 1; l >= 0; l--) {
      const a = this.act[l];
      const U = params[2 + 2 * l];
      const GU = grads[2 + 2 * l];
      const W = params[1 + 2 * l];
      const GW = grads[1 + 2 * l];
      const from = this.stream[l];
      const down = Float64Array.from(e);
      for (let j = 0; j < h; j++) {
        let g = 0;
        for (let i = 0; i < n; i++) {
          g += e[i] * U[i * h + j];
          GU[i * h + j] += e[i] * a[j];
        }
        g *= 1 - a[j] * a[j];
        for (let i = 0; i < n; i++) {
          GW[j * (n + 1) + i] += g * from[i];
          down[i] += g * W[j * (n + 1) + i];
        }
        GW[j * (n + 1) + n] += g;
      }
      e = down;
    }
    const Gi = grads[0];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < inputs; j++) Gi[i * (inputs + 1) + j] += e[i] * this.x[j];
      Gi[i * (inputs + 1) + inputs] += e[i];
    }
  }
  zero() {
    for (const g of this.grads) g.fill(0);
  }
  scale(k) {
    for (const g of this.grads) for (let i = 0; i < g.length; i++) g[i] *= k;
  }
}

// ---------- world ----------

const inBox = (x, y, r = BOX) => Math.abs(x) < r && Math.abs(y) < r;
const place = (test = () => true) => {
  for (;;) {
    const p = [range(-0.92, 0.92), range(-0.92, 0.92)];
    if (!inBox(...p, BOX + 0.07) && test(p)) return p;
  }
};
const blocked = (a, b, r) => {
  let t0 = 0;
  let t1 = 1;
  for (let k = 0; k < 2; k++) {
    const d = b[k] - a[k];
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(a[k]) >= r) return false;
      continue;
    }
    let u = (-r - a[k]) / d;
    let v = (r - a[k]) / d;
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u);
    t1 = Math.min(t1, v);
    if (t0 >= t1) return false;
  }
  return true;
};
const C = BOX + 0.09;
const CORNERS = [
  [C, C],
  [-C, C],
  [-C, -C],
  [C, -C],
];
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// Shortest way around the box: distance, and the next point to head for
function way(p, g) {
  if (!blocked(p, g, BOX + 0.05)) return { d: far(p, g), to: g };
  const fromGoal = CORNERS.map(c => (blocked(c, g, BOX + 0.05) ? Infinity : far(c, g)));
  for (let k = 0; k < 3; k++)
    CORNERS.forEach((c, i) => {
      for (const j of [(i + 1) % 4, (i + 3) % 4]) fromGoal[i] = Math.min(fromGoal[i], far(c, CORNERS[j]) + fromGoal[j]);
    });
  let best = { d: Infinity, to: g };
  CORNERS.forEach((c, i) => {
    if (!blocked(p, c, BOX + 0.01)) {
      const d = far(p, c) + fromGoal[i];
      if (d < best.d) best = { d, to: c };
    }
  });
  return best.d < 9 ? best : { d: far(p, g) + 1, to: p.map(v => v * 2) };
}
const limit = v => {
  const l = Math.max(1, Math.hypot(v[0], v[1]));
  return [v[0] / l, v[1] / l];
};
const move = (p, v) => {
  const u = limit(v);
  return [p[0] + u[0] * STEP, p[1] + u[1] * STEP];
};
const obs = (p, g) => [p[0], p[1], g[0], g[1]];

export const success = (policy, starts) => {
  let n = 0;
  for (const [a, g] of starts) {
    let p = a;
    for (let t = 0; t < TIME; t++) {
      p = move(p, policy(p, g));
      if (inBox(...p) || Math.abs(p[0]) > 1.05 || Math.abs(p[1]) > 1.05) break;
      if (far(p, g) < BOWL) {
        n++;
        break;
      }
    }
  }
  return n / starts.length;
};
const TEST = Array.from({ length: 1500 }, () => [place(), place()]).filter(([a, g]) => far(a, g) > 0.3);
const SIDE = Array.from({ length: 600 }, () => [place(p => p[0] < -0.45), place(p => p[0] > 0.45)]);

// ---------- 1. imitation ----------

const sft = new Net(4, 2);
{
  const X = [];
  const Y = [];
  for (let k = 0; k < 160; k++) {
    let p = place(p => p[0] < -0.45);
    const g = place(p => p[0] > 0.45);
    for (let t = 0; t < TIME && far(p, g) > BOWL * 0.5; t++) {
      const { to } = way(p, g);
      const d = far(p, to);
      const v = [(to[0] - p[0]) / Math.max(d, 0.08), (to[1] - p[1]) / Math.max(d, 0.08)];
      X.push(obs(p, g));
      Y.push(v);
      p = move(p, [v[0] + normal() * 0.25, v[1] + normal() * 0.25]);
      if (inBox(...p)) break;
    }
  }
  const opt = new Adam(sft.params, 2e-3);
  const B = 64;
  const steps = 14000;
  for (let i = 0; i < steps; i++) {
    sft.zero();
    for (let b = 0; b < B; b++) {
      const k = (random() * X.length) | 0;
      const o = sft.forward(X[k]);
      sft.backward([o[0] - Y[k][0], o[1] - Y[k][1]]);
    }
    sft.scale(1 / B);
    opt.step(sft.grads, 2e-3 * (1 - (0.9 * i) / steps));
  }
  console.log(
    `imitation  ${X.length} samples  success: shown side ${success((p, g) => sft.forward(obs(p, g)), SIDE).toFixed(2)}  everywhere ${success((p, g) => sft.forward(obs(p, g)), TEST).toFixed(2)}`
  );
}

// ---------- 2. PPO ----------

const rl = sft.clone();
{
  const value = new Net(4, 1, 24, 24, 2);
  const opt = new Adam(rl.params, 7e-4);
  const vopt = new Adam(value.params, 2e-3);
  const E = 384;
  const T = 24;
  const GAMMA = 0.98;
  const LAMBDA = 0.95;
  const ROUNDS = +(process.env.ROUNDS ?? 140);
  const fresh = () => {
    const p = place();
    const g = place(q => far(q, p) > 0.25);
    return { p, g, t: 0, d: way(p, g).d };
  };
  const envs = Array.from({ length: E }, fresh);
  for (let round = 0; round < ROUNDS; round++) {
    const sd = 0.35 - (0.25 * round) / ROUNDS;
    const data = [];
    for (const e of envs) {
      const run = [];
      for (let t = 0; t < T; t++) {
        const x = obs(e.p, e.g);
        const o = rl.forward(x);
        const a = [o[0] + sd * normal(), o[1] + sd * normal()];
        const lp = -((a[0] - o[0]) ** 2 + (a[1] - o[1]) ** 2) / (2 * sd * sd);
        const v = value.forward(x)[0];
        e.p = move(e.p, a);
        const crash = inBox(...e.p) || Math.abs(e.p[0]) > 1 || Math.abs(e.p[1]) > 1;
        const hit = far(e.p, e.g) < BOWL * 0.7;
        const d = crash ? e.d : way(e.p, e.g).d;
        const r = 2 * (e.d - d) - 0.02 + (hit ? 1 : 0) - (crash ? 1 : 0);
        e.d = d;
        const late = ++e.t >= TIME;
        const end = crash || hit;
        run.push({ x, a, lp, v, r, end, late });
        if (end || late) Object.assign(e, fresh());
      }
      let adv = 0;
      let next = value.forward(obs(e.p, e.g))[0];
      for (let t = T - 1; t >= 0; t--) {
        const s = run[t];
        if (s.end || s.late) {
          adv = 0;
          next = s.end ? 0 : s.v;
        }
        adv = s.r + GAMMA * next - s.v + GAMMA * LAMBDA * adv;
        s.adv = adv;
        s.ret = adv + s.v;
        next = s.v;
        data.push(s);
      }
    }
    const mean = data.reduce((a, b) => a + b.adv, 0) / data.length;
    const dev = Math.sqrt(data.reduce((a, b) => a + (b.adv - mean) ** 2, 0) / data.length) + 1e-6;
    const B = 512;
    for (let epoch = 0; epoch < 4; epoch++) {
      for (let i = data.length - 1; i > 0; i--) {
        const j = (random() * (i + 1)) | 0;
        [data[i], data[j]] = [data[j], data[i]];
      }
      for (let i = 0; i + B <= data.length; i += B) {
        rl.zero();
        value.zero();
        for (let b = i; b < i + B; b++) {
          const s = data[b];
          const A = (s.adv - mean) / dev;
          const o = rl.forward(s.x);
          const e0 = s.a[0] - o[0];
          const e1 = s.a[1] - o[1];
          const ratio = Math.exp(-(e0 * e0 + e1 * e1) / (2 * sd * sd) - s.lp);
          const clipped = (ratio > 1.2 && A > 0) || (ratio < 0.8 && A < 0);
          if (!clipped) {
            const k = (-A * ratio) / (sd * sd);
            rl.backward([k * e0, k * e1]);
          }
          const v = value.forward(s.x)[0];
          value.backward([v - s.ret]);
        }
        rl.scale(1 / B);
        value.scale(1 / B);
        const norm = Math.sqrt(rl.grads.reduce((a, g) => a + g.reduce((x, y) => x + y * y, 0), 0));
        if (norm > 0.5) rl.scale(0.5 / norm);
        opt.step(rl.grads, 7e-4 * (1 - (0.9 * round) / ROUNDS));
        vopt.step(value.grads);
      }
    }
    if (round % 20 === 19 || round === 0)
      console.log(
        `ppo round ${round + 1}  success everywhere ${success((p, g) => rl.forward(obs(p, g)), TEST).toFixed(3)}`
      );
  }
}

// ---------- what patching does: RL layers up to k, imitation layers after it ----------

export function hybrid(k, edit) {
  const a = new Float64Array(N);
  const b = new Float64Array(N);
  return (p, g) => {
    (k < 0 ? sft : rl).affine((k < 0 ? sft : rl).params[0], obs(p, g), 4, a);
    let x = a;
    let y = b;
    for (let l = 0; l < L; l++) {
      if (edit && l === edit.layer) edit.run(x);
      (l < k ? rl : sft).layer(l, x, y);
      [x, y] = [y, x];
    }
    if (edit && edit.layer === L) edit.run(x);
    const out = new Float64Array(2);
    (k > L ? rl : sft).affine((k > L ? rl : sft).params.at(-1), x, N, out);
    return out;
  };
}
console.log(
  'patched after layer:',
  Array.from({ length: L + 3 }, (_, i) => `${i - 1}: ${success(hybrid(i - 1), TEST).toFixed(2)}`).join('  ')
);
const change = rl.params.map((p, i) =>
  Math.sqrt(p.reduce((a, v, j) => a + (v - sft.params[i][j]) ** 2, 0) / sft.params[i].reduce((a, v) => a + v * v, 0))
);
console.log('relative weight change', change.map(v => v.toFixed(2)).join(' '));

// ---------- 3. one sparse autoencoder per layer, trained on both networks so that their features compare ----------

const M = 24;
const ACTIVE = 4;
const coders = []; // features per layer, and how many may be active at once
const scene = () => {
  const p = [range(-1, 1), range(-1, 1)];
  return inBox(...p) ? scene() : [p, place()];
};
for (let l = 1; l <= L; l++) {
  const sample = () => {
    const net = random() < 0.5 ? sft : rl;
    net.forward(obs(...scene()));
    return Float64Array.from(net.stream[l]);
  };
  const X = Array.from({ length: 30000 }, sample);
  const bias = new Float64Array(N);
  for (const x of X) for (let i = 0; i < N; i++) bias[i] += x[i] / X.length;
  const variance = X.reduce((a, x) => a + x.reduce((b, v, i) => b + (v - bias[i]) ** 2, 0), 0) / X.length;
  const dec = matrix(M * N, 1);
  const unitise = () => {
    for (let f = 0; f < M; f++) {
      let n = 0;
      for (let i = 0; i < N; i++) n += dec[f * N + i] ** 2;
      n = Math.sqrt(n);
      for (let i = 0; i < N; i++) dec[f * N + i] /= n;
    }
  };
  unitise();
  const enc = new Float64Array(M * (N + 1));
  for (let f = 0; f < M; f++) for (let i = 0; i < N; i++) enc[f * (N + 1) + i] = dec[f * N + i];
  const params = [enc, dec, bias];
  const grads = params.map(p => new Float64Array(p.length));
  const opt = new Adam(params, 3e-3);
  const B = 128;
  const steps = 9000;
  const used = new Float64Array(M);
  const encode = x => {
    const a = new Float64Array(M);
    for (let f = 0; f < M; f++) {
      let v = enc[f * (N + 1) + N];
      for (let i = 0; i < N; i++) v += enc[f * (N + 1) + i] * (x[i] - bias[i]);
      a[f] = Math.max(v, 0);
    }
    const cut = Array.from(a).sort((u, v) => v - u)[ACTIVE - 1];
    for (let f = 0; f < M; f++) if (a[f] < cut) a[f] = 0;
    return a;
  };
  const decode = a => {
    const y = Float64Array.from(bias);
    for (let f = 0; f < M; f++) if (a[f]) for (let i = 0; i < N; i++) y[i] += a[f] * dec[f * N + i];
    return y;
  };
  for (let k = 0; k < steps; k++) {
    for (const g of grads) g.fill(0);
    for (let b = 0; b < B; b++) {
      const x = X[(random() * X.length) | 0];
      const a = encode(x);
      const y = decode(a);
      const e = y.map((v, i) => ((v - x[i]) / B / variance) * N);
      for (let i = 0; i < N; i++) grads[2][i] += e[i];
      for (let f = 0; f < M; f++) {
        used[f] *= 0.9997;
        if (!a[f]) continue;
        used[f]++;
        let g = 0;
        for (let i = 0; i < N; i++) {
          grads[1][f * N + i] += e[i] * a[f];
          g += e[i] * dec[f * N + i];
        }
        for (let i = 0; i < N; i++) {
          grads[0][f * (N + 1) + i] += g * (x[i] - bias[i]);
          grads[2][i] -= g * enc[f * (N + 1) + i];
        }
        grads[0][f * (N + 1) + N] += g;
      }
    }
    opt.step(grads, 3e-3 * (1 - (0.9 * k) / steps));
    unitise();
    if (k % 1500 === 1499 && k < steps * 0.7)
      for (let f = 0; f < M; f++)
        if (used[f] < 20) {
          const x = X.slice(0, 2000)
            .map(x => [decode(encode(x)).reduce((s, v, i) => s + (v - x[i]) ** 2, 0), x])
            .sort((u, v) => v[0] - u[0])[(random() * 40) | 0][1];
          const y = decode(encode(x));
          for (let i = 0; i < N; i++) {
            dec[f * N + i] = x[i] - y[i];
          }
          unitise();
          for (let i = 0; i < N; i++) enc[f * (N + 1) + i] = dec[f * N + i] * 0.8;
          enc[f * (N + 1) + N] = 0;
          used[f] = 200;
        } // revive dead features on badly explained samples
  }
  let err = 0;
  const alive = new Set();
  for (const x of X.slice(0, 4000)) {
    const a = encode(x);
    const y = decode(a);
    a.forEach((v, f) => v && alive.add(f));
    err += y.reduce((s, v, i) => s + (v - x[i]) ** 2, 0) / 4000;
  }
  console.log(
    `sparse autoencoder, layer ${l}: explains ${(100 * (1 - err / variance)).toFixed(1)}% of the variance with ${ACTIVE} of ${M} features, ${alive.size} in use`
  );
  coders.push(params);
}

const round = p => Array.from(p, v => +v.toFixed(3));
writeFileSync(
  process.env.OUT ?? new URL('../js/toy.json', import.meta.url),
  JSON.stringify({
    n: N,
    h: H,
    layers: L,
    features: M,
    active: ACTIVE,
    box: BOX,
    bowl: BOWL,
    step: STEP,
    time: TIME,
    sft: sft.params.map(round),
    rl: rl.params.map(round),
    coders: coders.map(c => c.map(round)),
  })
);
