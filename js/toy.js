// The toy policy of the thesis figure: a small residual network before and after PPO, with one sparse autoencoder per
// layer.
// Trained by tools/train_toy.mjs. Everything on screen is computed here, live.

export class Toy {
  constructor(data) {
    Object.assign(this, data);
    const typed = list => list.map(p => Float32Array.from(p));
    this.sft = typed(data.sft);
    this.rl = typed(data.rl);
    this.coders = data.coders.map(typed);
    const stream = () => Array.from({ length: this.layers + 1 }, () => new Float32Array(this.n));
    this.before = stream();
    this.after = stream();
    this.act = new Float32Array(this.h);
    this.code = new Float32Array(this.features);
    this.out = [0, 0];
    this.cut = 0;
    this.off = new Set(); // copy the activation after layer `cut`, without the features in `off`
  }

  enter(W, px, py, gx, gy, to) {
    for (let i = 0; i < this.n; i++) {
      const k = i * 5;
      to[i] = W[k] * px + W[k + 1] * py + W[k + 2] * gx + W[k + 3] * gy + W[k + 4];
    }
  }

  // One residual layer: to = from + Up tanh(Down from + b)
  layer(net, l, from, to) {
    const { n, h, act } = this;
    const D = net[1 + 2 * l];
    const U = net[2 + 2 * l];
    for (let j = 0; j < h; j++) {
      let v = D[j * (n + 1) + n];
      for (let i = 0; i < n; i++) v += D[j * (n + 1) + i] * from[i];
      act[j] = Math.tanh(v);
    }
    for (let i = 0; i < n; i++) {
      let v = from[i];
      for (let j = 0; j < h; j++) v += U[i * h + j] * act[j];
      to[i] = v;
    }
  }

  // Sparse code of an activation: the few strongest features
  encode(l, x) {
    const { n, features: M, active, code } = this;
    const [E, , b] = this.coders[l - 1];
    for (let f = 0; f < M; f++) {
      let v = E[f * (n + 1) + n];
      for (let i = 0; i < n; i++) v += E[f * (n + 1) + i] * (x[i] - b[i]);
      code[f] = v > 0 ? v : 0;
    }
    const top = Array.from(code).sort((u, v) => v - u)[active - 1];
    for (let f = 0; f < M; f++) if (code[f] < top) code[f] = 0;
    return code;
  }

  // Remove switched-off features from an activation, leave the rest of it alone
  ablate(l, x) {
    if (!this.off.size || l < 1) return;
    const { n } = this;
    const D = this.coders[l - 1][1];
    const a = this.encode(l, x);
    for (const f of this.off) if (a[f]) for (let i = 0; i < n; i++) x[i] -= a[f] * D[f * n + i];
  }

  // Velocity of the patched policy: the network after RL up to layer `cut`, the one before RL from there on
  velocity(px, py, gx, gy) {
    const { cut, n, layers, after, out } = this;
    let x = after[0];
    let y = after[1];
    this.enter(this.rl[0], px, py, gx, gy, x);
    for (let l = 0; l < cut; l++) {
      this.layer(this.rl, l, x, y);
      const t = x;
      x = y;
      y = t === after[0] ? after[0] : t;
    }
    this.ablate(cut, x);
    for (let l = cut; l < layers; l++) {
      this.layer(this.sft, l, x, y);
      const t = x;
      x = y;
      y = t;
    }
    const W = this.sft.at(-1);
    for (let k = 0; k < 2; k++) {
      let v = W[k * (n + 1) + n];
      for (let i = 0; i < n; i++) v += W[k * (n + 1) + i] * x[i];
      out[k] = v;
    }
    const s = Math.max(1, Math.hypot(out[0], out[1]));
    out[0] /= s;
    out[1] /= s;
    return out;
  }

  // Follow the policy from a start. Returns 0 if it misses the bowl, otherwise how much of its time was left (up to 1).
  arrives(x, y, gx, gy) {
    for (let t = 0; t < this.time; t++) {
      const v = this.velocity(x, y, gx, gy);
      x += v[0] * this.step;
      y += v[1] * this.step;
      if (Math.max(Math.abs(x), Math.abs(y)) < this.box || Math.max(Math.abs(x), Math.abs(y)) > 1.05) return 0;
      if (Math.hypot(x - gx, y - gy) < this.bowl) return 1 - t / this.time;
    }
    return 0;
  }
}
