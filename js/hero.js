// The opening scene: a G1 stands between two words and reaches for the cube the visitor moves.

import { G1, CUBE } from './g1.js';
import { Renderer, Lines, camera, roundedBox } from './render.js';
import { TAGS } from './tags.js';
import { clamp, mix, smooth, unit, cross, spring, turn } from './math.js';

const RED = [1, 0.33, 0.29];
const GREEN = [0.24, 0.84, 0.5];
const BLUE = [0.35, 0.6, 1];
const WHITE = [0.93, 0.95, 0.97];
const ORANGE = [1, 0.36, 0.12];
const AHEAD = 0.36; // how far in front of the robot the cube moves
const NEAR = 0.15; // how close it may come
const ARM = 0.455; // how far an arm reaches with ease

// Where the cube drifts while nobody steers: [sideways, height, seconds]
const TOUR = [
  [0.4, 1.14, 2.6],
  [0.34, 1.4, 2.4],
  [-0.3, 1.2, 2.6],
  [-0.46, 0.86, 2.2],
  [-0.22, 0.3, 2.8],
  [0.24, 0.62, 2.2],
  [0.8, 1.04, 4.2],
  [0.95, 1.28, 2.4],
  [-0.3, 1.02, 4.2],
  [0.36, 1.02, 3.4],
];

export class Hero {
  constructor(canvas, model, { calm = false } = {}) {
    const R = (this.R = new Renderer(canvas, model, TAGS));
    const g = (this.g = new G1(model));
    this.calm = calm; // reduced motion: nothing moves unless the cube is dragged
    this.slot = model.bodies.length;
    R.props = [
      {
        mesh: R.mesh(roundedBox(CUBE, CUBE, CUBE, 0.0075, this.slot)),
        mat: 4,
        tagHalf: CUBE * 0.8,
        tint: [0.95, 0.085, 0.008, 0.42],
      },
    ];
    this.frames = new Lines(500, { front: true });
    this.grid = new Lines(40, { front: true, opacity: 0.5 });
    R.lines = [this.grid, this.frames];
    this.frame = { fill: 0.765, base: 0.905 }; // share of the canvas height the robot takes, and where its feet are
    this.range = 0.5; // how far it may walk to either side

    this.box = { p: [AHEAD, 0.42, 1.14], v: [0, 0, 0] }; // the cube
    this.last = [...this.box.p]; // where it was asked to go
    this.pull = 0.06; // how much closer it comes because the arm is too short
    this.short = 0; // for how long even that was not enough
    this.hold = 0; // 0 the cube floats, 1 it is in a hand
    this.spin = 0.6;

    this.pointer = null;
    this.away = 99; // seconds since the pointer left
    this.time = 0;
    this.leg = 0; // of the tour, and when it ends
    this.until = 2.4;

    // Springs: camera, torso (two slopes and the height of the pelvis) and viewing direction
    this.sway = { p: [0, 0], v: [0, 0] };
    this.tilt = { p: [0, 0, 0.745], v: [0, 0, 0] };
    this.look = { p: [1, 0], v: [0, 0] };

    this.side = 0; // the hand in use: 0 left, 1 right
    this.hand = [0, 1].map(s => ({ p: this.rest(s, 0), v: [0, 0, 0], close: 0 }));
    this.goal = { x: 0, y: 0, yaw: 0 }; // where the robot should stand
    this.debug = false;
    this.xray = 0; // fades between plastic and glass
    this.ms = 0;
    this.stats = {};
    this.cam = this.view();
    for (let i = 0; i < 80; i++) g.solve(this.hand.map((h, s) => ({ p: h.p, w: 120, ...this.relaxed(s) })));
    const still = this.calm;
    this.calm = false;
    for (let i = 0; i < 140; i++) this.step(1 / 60); // start with the cube in hand, as in the still image
    this.calm = still;
    this.time = 0;
    this.until = 1.8;
    this.ms = 0;
  }

  resize(ratio) {
    this.R.resize(ratio);
  }

  // ---------- camera and input ----------

  view() {
    const c = this.R.canvas;
    const { fill, base } = this.frame;
    const fov = 0.34;
    const tall = 1.33 / fill;
    const d = tall / 2 / Math.tan(fov / 2);
    const mid = tall * (base - 0.5);
    const az = this.sway.p[0] * 0.11;
    return camera(
      [d * Math.cos(az), d * Math.sin(az), mid + 0.62 + this.sway.p[1] * 0.12],
      [0, 0, mid],
      fov,
      c.width / c.height
    );
  }

  // Pointer position as a fraction of the canvas, or nothing when it left
  point(u, v) {
    this.pointer = u == null ? null : [u, v];
    if (u != null) this.away = 0;
  }

  aim() {
    if (!this.calm && !this.pointer && this.away >= 2.5) {
      // nobody steers: follow the tour
      if (this.time > this.until) {
        this.leg = (this.leg + 1) % TOUR.length;
        this.until = this.time + TOUR[this.leg][2];
      }
      const [y, z] = TOUR[this.leg];
      this.last = [AHEAD, clamp(y, -this.range - 0.4, this.range + 0.4), z];
    } else if (this.pointer) {
      const { eye } = this.cam;
      const d = this.cam.ray(...this.pointer);
      const k = (AHEAD - eye[0]) / d[0];
      const far = this.range + 0.53;
      this.last = [AHEAD, clamp(eye[1] + d[1] * k, -far, far), clamp(eye[2] + d[2] * k, 0.17, 1.52)];
    }
    // Where the arm is too short, the cube comes closer along the line of sight, so on screen it stays where it is
    const { eye } = this.cam;
    const p = this.last;
    const k = (p[0] - this.pull - eye[0]) / (p[0] - eye[0]);
    return eye.map((e, i) => e + (p[i] - e) * k);
  }

  // ---------- simulation ----------

  // Where a free hand goes: beside the hip, swinging against the other foot when walking, or on the knee when crouching
  rest(s, low) {
    const { g } = this;
    const c = Math.cos(g.yaw);
    const n = Math.sin(g.yaw);
    const m = s ? -1 : 1;
    const other = g.feet[1 - s].p;
    const [bx, by] = g.com;
    const f = 0.07 + (g.walk ? 0.5 * ((other[0] - bx) * c + (other[1] - by) * n) : 0);
    const l = 0.265 * m;
    const hip = [bx + f * c - l * n, by + f * n + l * c, (this.tilt?.p[2] ?? 0.745) - 0.13];
    const knee = g.robot.point(g.knee[s], [0, 0, 0]);
    return [knee[0] + 0.05 * c, knee[1] + 0.05 * n, knee[2] + 0.1].map((x, i) => mix(hip[i], x, low));
  }
  relaxed(s, low = 0) {
    const c = Math.cos(this.g.yaw);
    const n = Math.sin(this.g.yaw);
    const m = s ? 1 : -1;
    const f = mix(0.35, 1, low);
    return { reach: unit([f * c, f * n, mix(-1, -0.75, low)]), palm: unit([-n * m, c * m, -1.6 * low]) };
  }

  step(dt) {
    const { g, box, hand } = this;
    const r = g.robot;
    this.time += dt;
    this.away += dt;
    this.cam = this.view();
    spring(this.sway, this.pointer ? [this.pointer[0] - 0.5, this.pointer[1] - 0.5] : [0, 0], 3, dt);
    const C = spring(box, this.aim(), this.away < 2.5 ? 17 : 3.6, dt).p;

    // Feet: step sideways or turn and walk when the cube is out of comfortable reach
    const off = C[1] - g.pose.y;
    this.short = !g.walk && this.stats.error > 0.03 && this.pull > AHEAD - NEAR - 0.01 ? this.short + dt : 0;
    if (Math.abs(off) > 0.5 || (this.short > 0.5 && Math.abs(off) > 0.3))
      this.goal.y = clamp(C[1] - Math.sign(off) * 0.24, -this.range, this.range);
    else if (this.away > 2.5 && !g.walk && Math.abs(C[1]) < 0.25) this.goal.y = 0;
    g.updateWalk(dt, this.goal);

    // Which hand: the one on the cube's side, with some hysteresis
    const yaw = g.yaw;
    const fwd = [Math.cos(yaw), Math.sin(yaw)];
    const rel = [C[0] - g.com[0], C[1] - g.com[1]];
    const lateral = rel[1] * fwd[0] - rel[0] * fwd[1];
    if (lateral * (this.side ? -1 : 1) < -0.07) this.side = 1 - this.side;
    const a = this.side;
    const m = a ? -1 : 1; // left is +y

    // Posture: crouch and bend for low cubes, lean when the arm alone is too short
    const S = r.point(g.shoulder[a], [0, 0, 0]);
    const D = C.map((x, i) => x - S[i]);
    const flat = Math.hypot(D[0], D[1]) || 1;
    const reach = Math.hypot(...D);
    if (!g.walk)
      this.pull = clamp(
        this.pull + clamp(9 * (Math.max(reach - ARM, 0) + Math.min(reach - ARM + 0.03, 0)), -0.4, 0.8) * dt,
        0,
        AHEAD - NEAR
      );
    const low = smooth((0.94 - C[2]) / 0.62) * clamp(1.25 - Math.abs(off) / 1.1, 0, 1);
    const lean = clamp((reach - 0.45) * 1.6, 0, 0.42) * (1 - low) * (g.walk ? 0.35 : 1);
    spring(
      this.tilt,
      [
        fwd[0] * low * 1.45 + (D[0] / flat) * lean,
        fwd[1] * low * 1.45 + (D[1] / flat) * lean,
        mix(g.walk ? 0.715 : 0.745, 0.43, low) + (this.calm ? 0 : 0.002 * Math.sin(this.time * 1.7)),
      ],
      9,
      dt
    );
    // Face a cube that is close. For one further away turn the other way, which brings the reaching shoulder forward.
    const near = smooth((0.5 - reach) / 0.12);
    const face =
      clamp(Math.atan2(rel[1], Math.max(rel[0] + 0.25, 0.1)), yaw - 0.5, yaw + 0.5) * 0.7 * near +
      yaw * (1 - 0.7 * near) -
      0.42 * m * (1 - near);
    spring(this.look, [Math.cos(face), Math.sin(face)], 6, dt);

    // Hands: one follows the cube and closes around it, the other relaxes
    const point = (h, reach, palm) => {
      const k = h === hand[0] ? 1 : -1;
      return {
        p: h.p,
        elbow: [-0.35 * fwd[0] - 0.6 * k * fwd[1], -0.35 * fwd[1] + 0.6 * k * fwd[0], -1], // down, a little out and back
        reach: (h.reach = turn(h.reach ?? reach, reach, 8 * dt)),
        palm: (h.palm = turn(h.palm ?? palm, palm, 8 * dt)),
      };
    };
    const goals = hand.map((h, s) => {
      const gap = Math.hypot(h.p[0] - C[0], h.p[1] - C[1], h.p[2] - C[2]);
      if (s !== a) {
        spring(h, this.rest(s, low), 6, dt);
        h.close = Math.max(0, h.close - 5 * dt);
        g.grip(s, mix(0.25, 1, smooth(h.close)));
        const { reach, palm } = this.relaxed(s, low);
        return { w: 120, ...point(h, reach, palm) };
      }
      // Come in from behind the cube. A spring trails a moving goal by 2 v / rate, so aim that far ahead.
      const lead = (2 / 13) * smooth((0.25 - gap) / 0.2);
      spring(
        h,
        C.map((x, i) => x + box.v[i] * lead - (i ? 0 : 0.1 * smooth((gap - 0.015) / 0.12))),
        13,
        dt
      );
      const v = Math.hypot(...h.v);
      if (v > 2.6) h.v = h.v.map(x => (x * 2.6) / v);
      h.close = clamp(h.close + (g.error?.[s] < 0.02 && gap < 0.02 ? 5.5 : -7) * dt, 0, 1);
      g.grip(s, smooth(h.close));
      return {
        w: 300,
        ...point(
          h,
          unit([D[0] * 0.35, D[1] + 0.1 * m, D[2] + 0.06]),
          unit([fwd[0] + 0.25 * m * fwd[1], fwd[1] - 0.25 * m * fwd[0], 0.1])
        ),
      };
    });

    const t0 = performance.now();
    g.solve(goals, { height: this.tilt.p[2], tilt: this.tilt.p, look: [...this.look.p, 0], dt });
    const t = performance.now() - t0;
    this.ms = this.ms ? this.ms + (t - this.ms) * 0.015 : t; // browsers round the clock, so average over many frames

    const G = r.point(g.wrist[a], g.grasp[a]);
    this.stats = {
      error: Math.hypot(G[0] - C[0], G[1] - C[1], G[2] - C[2]),
      margin: g.margin(),
      ms: this.ms,
      walking: !!g.walk,
      held: hand[a].close > 0.95,
    };
    this.hold += ((hand[a].close > 0.5 ? 1 : 0) - this.hold) * (1 - Math.exp(-10 * dt));
    if (!this.calm) this.spin += dt * 0.6 * (1 - this.hold);
    this.xray += ((this.debug ? 1 : 0) - this.xray) * (1 - Math.exp(-9 * dt));
    if (Math.abs(this.xray - this.debug) < 0.003) this.xray = +this.debug;
  }

  // ---------- picture ----------

  draw() {
    const { R, g } = this;
    const r = g.robot;
    const a = this.side;
    const w = g.wrist[a];
    const M = r.R;
    const o = w * 9;
    const n = a ? 1 : -1;
    const C = this.box.p;
    const s = this.hold;
    g.upload(R);
    // The free cube sways. A held cube takes the pose of the hand: the palm is its front, the fingers are its top.
    const turn = 0.45 * Math.sin(this.spin);
    const tip = 0.2 * Math.sin(this.spin * 0.7);
    const ct = Math.cos(tip);
    const st = Math.sin(tip);
    const x = unit([Math.cos(turn) * ct, Math.sin(turn) * ct, st].map((v, i) => mix(v, M[o + i * 3 + 1] * n, s)));
    const up = [-st * Math.cos(turn), -st * Math.sin(turn), ct].map((v, i) => mix(v, M[o + i * 3], s));
    const k = x[0] * up[0] + x[1] * up[1] + x[2] * up[2];
    const z = unit(up.map((v, i) => v - k * x[i]));
    const y = cross(z, x);
    this.T = [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
    R.slot(this.slot, this.T, 0, C);
    const ball = R.ballCount++;
    const bit = 1 << ball;
    R.balls.set([...C, 0.05], ball * 4); // the cube shades the arm that does not hold it, and the floor
    R.skip[this.slot] = (bit | g.balls.reduce((m, [b], i) => (b === w ? m | (1 << i) : m), 0)) >>> 0;
    for (let i = 0; i < r.n; i++)
      if (i === w || r.bodies[i].n.startsWith(a ? 'right_hand' : 'left_hand')) R.skip[i] = (R.skip[i] | bit) >>> 0;
    if (this.xray > 0) this.overlay(R.ratio || 1);
    R.draw(this.cam, { centre: [g.com[0], g.com[1], 0], xray: this.xray, lines: this.xray });
  }

  // Debug view: joint frames, the kinematic tree, the centre of mass and the support polygon
  overlay(px) {
    const { g } = this;
    const r = g.robot;
    const { R, t } = r;
    const at = i => [t[i * 3], t[i * 3 + 1], t[i * 3 + 2]];
    const L = this.frames.clear();
    const G = this.grid.clear();
    for (let i = -8; i <= 8; i++) {
      const k = i * 0.25;
      const c = [...WHITE, 0.22 * (1 - Math.abs(i) / 9)];
      G.add([-1.2, k, 0], [1.2, k, 0], c, 1, 0, px);
      if (Math.abs(k) <= 1.2) G.add([k, -2, 0], [k, 2, 0], c, 1, 0, px);
    }
    const hull = g.support();
    hull.forEach((p, i) => {
      const q = hull[(i + 1) % hull.length];
      L.add([p[0], p[1], 0.002], [q[0], q[1], 0.002], ORANGE, 2, 0, px);
    });
    const c = r.c;
    L.add(c, [c[0], c[1], 0.002], ORANGE, 1.5, 7, px);
    for (const [x, y] of [
      [0.03, 0],
      [0, 0.03],
    ])
      L.add([c[0] - x, c[1] - y, 0.002], [c[0] + x, c[1] + y, 0.002], ORANGE, 2, 0, px);
    for (let i = 1; i < r.n; i++) {
      const fine = r.bodies[i].n.includes('hand');
      L.add(at(r.parent[i]), at(i), fine ? [...WHITE, 0.7] : WHITE, fine ? 1.2 : 2.2, 0, px);
    }
    const triad = (p, M, b, len, w) =>
      [RED, GREEN, BLUE].forEach((col, k) =>
        L.add(p, [p[0] + M[b + k] * len, p[1] + M[b + 3 + k] * len, p[2] + M[b + 6 + k] * len], col, w, 0, px)
      );
    for (const j of g.ik.joints) triad(at(j), R, j * 9, 0.045, 2);
    triad(at(0), R, 0, 0.1, 3);
    triad(this.box.p, this.T, 0, 0.11, 3);
  }

  // Link names for the debug view: text, position on the canvas in pixels, and which part of the text sits there
  // (0 its start, 0.5 its middle, 1 its end)
  names() {
    const { g, cam } = this;
    const { clientWidth: w, clientHeight: h } = this.R.canvas;
    const r = g.robot;
    const metre = (h * this.frame.fill) / 1.33; // in pixels, roughly
    const at = i => [r.t[i * 3], r.t[i * 3 + 1], r.t[i * 3 + 2]];
    const pixel = p => {
      const [u, v] = cam.project(p);
      return [u * w, v * h];
    };
    const put = (text, p, dx, dy, from) => {
      const [x, y] = pixel(p);
      return [text, x + dx, y + dy, from];
    };

    // The tag is named beyond the cube, the wrist to the side of it, so that neither text covers the cube or the other
    const wrist = at(g.wrist[this.side]);
    const [a, b] = [pixel(wrist), pixel(this.box.p)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const along = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const out = this.side ? -1 : 1;
    const turn = along[1] * out * 0.5 + along[0] > 0 ? 1 : -1; // to the side that is further up and out
    const want = [...along, along[1] * turn, -along[0] * turn];
    this.tags ??= want;
    this.tags = this.tags.map((x, i) => x + (want[i] - x) * 0.15);
    const beside = (text, p, [x, y], far) => put(text, p, x * far, y * far, clamp(0.5 - x * 1.5, 0, 1));
    return [
      beside('tag36h11, id 0', this.box.p, this.tags, 0.08 * metre + 18),
      beside(`${this.side ? 'right' : 'left'}_wrist_yaw_link`, wrist, this.tags.slice(2), 0.05 * metre + 18),
      put('torso_link', r.point(g.torso, [0, 0, 0.22]), 0, 0, 0.5),
      put('pelvis', at(0), 0.12 * metre, 0, 0),
      put('centre of mass', [0.17, r.c[1], 0], 0, 16, 0.5),
    ];
  }
}
