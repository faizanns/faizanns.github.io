// What is specific to the G1: its stance, its hands, how it reaches and walks, and stand-in spheres for soft shading.

import { Robot, WholeBodyIK } from './robot.js';
import { clamp, mix, unit, distance } from './math.js';

const SIDES = ['left', 'right'];
const ANKLE = 0.035; // height of the ankle roll frame when the sole is flat on the floor
const HIP = 0.125; // half the distance between the feet
const TOE = 0.14; // how far they point outwards
export const CUBE = 0.045; // half the edge of the cube the hands are made to hold

// Pinch grasp of the left hand: where the finger pads meet (wrist frame), and the angle between forearm and approach
export const PINCH = { centre: [0.13, -0.082], tilt: 1.15 };

// Standing posture the solver falls back to wherever the goals leave freedom
const STAND = { hip_pitch: -0.3, knee: 0.6, ankle_pitch: -0.3, shoulder_pitch: 0.28, shoulder_roll: 0.2, elbow: 0.95 };
// How reluctant each joint is to leave that posture
const STIFF = {
  hip_pitch: 0.01,
  hip_roll: 0.1,
  hip_yaw: 0.3,
  knee: 0.01,
  ankle_pitch: 0.01,
  ankle_roll: 0.01,
  waist_yaw: 0.12,
  waist_roll: 0.9,
  waist_pitch: 0.4,
  shoulder_pitch: 0.015,
  shoulder_roll: 0.04,
  shoulder_yaw: 0.05,
  elbow: 0.015,
  wrist_roll: 0.04,
  wrist_pitch: 0.07,
  wrist_yaw: 0.07,
};

const FAST = 12; // speed limit of the arm joints in rad/s, so that no change of plan makes them jump

// Spheres that stand in for the limbs when the shader asks how much light is blocked: [link, x, y, z, radius]
const BALLS = [
  ['pelvis', 0, 0, -0.05, 0.1],
  ['torso_link', 0, 0, 0.08, 0.105],
  ['torso_link', 0, 0, 0.2, 0.125],
  ['torso_link', 0.01, 0, 0.41, 0.085],
  ...SIDES.flatMap(s => [
    [`${s}_hip_yaw_link`, -0.04, 0, -0.07, 0.068],
    [`${s}_knee_link`, 0, 0, -0.02, 0.055],
    [`${s}_knee_link`, 0, 0, -0.15, 0.05],
    [`${s}_ankle_roll_link`, -0.02, 0, 0.0, 0.042],
    [`${s}_ankle_roll_link`, 0.05, 0, -0.01, 0.04],
    [`${s}_ankle_roll_link`, 0.1, 0, -0.018, 0.032],
    [`${s}_shoulder_yaw_link`, 0, 0, -0.03, 0.048],
    [`${s}_elbow_link`, 0.04, 0, 0, 0.042],
    [`${s}_wrist_yaw_link`, 0.0, 0, 0, 0.04],
    [`${s}_wrist_yaw_link`, 0.11, 0, 0, 0.045],
  ]),
];

export class G1 {
  constructor(model) {
    const r = (this.robot = new Robot(model.bodies));
    const ik = (this.ik = new WholeBodyIK(r));
    const id = (this.id = r.index);
    this.torso = id.torso_link;
    this.foot = SIDES.map(s => id[`${s}_ankle_roll_link`]);
    this.knee = SIDES.map(s => id[`${s}_knee_link`]);
    this.wrist = SIDES.map(s => id[`${s}_wrist_yaw_link`]);
    this.shoulder = SIDES.map(s => id[`${s}_shoulder_roll_link`]);
    r.fk();
    const span = (a, b) => distance(r.point(a, [0, 0, 0]), r.point(b, [0, 0, 0]));
    this.elbow = SIDES.map(s => id[`${s}_elbow_link`]);
    this.upper = span(this.shoulder[0], this.elbow[0]);
    this.lower = span(this.elbow[0], this.wrist[0]); // lengths of upper arm and forearm
    this.grasp = [
      [0.119, -0.07, 0],
      [0.119, 0.07, 0],
    ]; // middle of the closed hand, in the wrist frame
    this.reach = 0.482; // shoulder to the middle of the hand, elbow almost straight
    for (const b of ik.joints) {
      const [, side, part] = r.bodies[b].n.match(/^(left_|right_)?(.+?)_link$/);
      const k = part === 'torso' ? 'waist_pitch' : part;
      const mirror = side === 'right_' && /roll|yaw/.test(k) ? -1 : 1;
      ik.nominal[b] = r.q[b] = (STAND[k] ?? 0) * mirror;
      ik.stiff[b] = STIFF[k];
      if (k === 'knee') r.lo[b] = 0.12; // never lock the knees
    }
    this.arms = SIDES.map(s => ik.joints.filter(b => new RegExp(`^${s}_(shoulder|elbow|wrist)`).test(r.bodies[b].n)));
    this.before = new Float64Array(r.n);
    this.grip(0, 0);
    this.grip(1, 0);
    this.pose = { x: 0, y: 0, yaw: 0 }; // where the robot stands: between the feet, and its heading
    this.feet = [0, 1].map(s => this.foothold(s, this.pose));
    this.com = [0.03, 0];
    this.walk = null;
    r.p.set([0, 0, 0.74]);
    r.fk();

    this.balls = BALLS.map(([n, ...b]) => [id[n], ...b]);
    // a link is not shaded by its own sphere or by those of its close neighbours
    const path = i => {
      const c = [];
      for (; i >= 0; i = r.parent[i]) c.push(i);
      return c;
    };
    const hops = (a, b) => {
      const A = path(a);
      const B = path(b);
      while (A.length && B.length && A.at(-1) === B.at(-1)) {
        A.pop();
        B.pop();
      }
      return A.length + B.length;
    };
    this.skip = r.bodies.map((_, i) => this.balls.reduce((m, [b], k) => m | (hops(i, b) <= 3 ? 1 << k : 0), 0) >>> 0);
  }

  // ---------- hands ----------

  // Fingers: 0 open, 1 closed around the cube
  grip(s, c) {
    const q = this.robot.q;
    const id = this.id;
    const n = SIDES[s];
    const k = s ? -1 : 1;
    for (const g of ['index', 'middle']) {
      q[id[`${n}_hand_${g}_0_link`]] = mix(-0.05, -0.16, c) * k;
      q[id[`${n}_hand_${g}_1_link`]] = mix(-0.3, -1.36, c) * k;
    }
    q[id[`${n}_hand_thumb_0_link`]] = 0;
    q[id[`${n}_hand_thumb_1_link`]] = mix(-0.6, 0.02, c) * k;
    q[id[`${n}_hand_thumb_2_link`]] = mix(0.1, 0.12, c) * k;
  }

  // Pinch between the thumb and the other two fingers, `gap` metres apart, around PINCH.centre
  pinch(s, gap) {
    const q = this.robot.q;
    const id = this.id;
    const n = SIDES[s];
    const k = s ? -1 : 1;
    const [cx, cy] = PINCH.centre;
    const ox = (Math.sin(PINCH.tilt) * gap) / 2;
    const oy = (Math.cos(PINCH.tilt) * gap) / 2;
    const reach = (x, y, bend) => {
      // two-link inverse kinematics from the finger's base to the pad
      const a = 0.0458;
      const b = 0.0429;
      const pad = 0.2065;
      const d = Math.min(Math.hypot(x, y), a + b - 1e-4);
      const e = Math.acos((d * d - a * a - b * b) / (2 * a * b));
      const r = Math.atan2(b * Math.sin(e), a + b * Math.cos(e));
      return [Math.atan2(y, x) - bend * r, bend * (e - pad)];
    };
    const f = reach(cx + ox - 0.1192, cy + oy - 0.0046, -1);
    const t = reach(cx - ox - 0.0645, cy - oy + 0.0163, 1);
    for (const g of ['index', 'middle']) {
      q[id[`${n}_hand_${g}_0_link`]] = f[0] * k;
      q[id[`${n}_hand_${g}_1_link`]] = f[1] * k;
    }
    q[id[`${n}_hand_thumb_0_link`]] = 0;
    q[id[`${n}_hand_thumb_1_link`]] = (t[0] + Math.PI / 2) * k;
    q[id[`${n}_hand_thumb_2_link`]] = t[1] * k;
  }

  // ---------- walking ----------
  //
  // Footsteps come from a simple planner: step towards the goal pose within a stride limit, turn into the direction of
  // travel if the way is long. The centre of mass follows a linear inverted pendulum: its divergent component
  // xi = x + v / omega is planned backwards from the next foothold, so weight shifts over the standing foot in time.

  foothold(s, { x, y, yaw }) {
    const k = s ? -1 : 1;
    return { p: [x - Math.sin(yaw) * HIP * k, y + Math.cos(yaw) * HIP * k, ANKLE], yaw: yaw + TOE * k, pitch: 0 };
  }
  get yaw() {
    return (this.feet[0].yaw + this.feet[1].yaw) / 2;
  }

  updateWalk(dt, goal) {
    const OMEGA = 3.75;
    const T = 0.44;
    const p = this.pose;
    const yaw = this.yaw;
    let w = this.walk;
    if (!w && (Math.hypot(goal.x - p.x, goal.y - p.y) > 0.12 || Math.abs(goal.yaw - p.yaw) > 0.4)) {
      const left = -Math.sin(p.yaw) * (goal.x - p.x) + Math.cos(p.yaw) * (goal.y - p.y) + (goal.yaw - p.yaw) * 0.3 >= 0;
      w = this.walk = { swing: left ? 0 : 1, t: -0.2 }; // start: shift weight, then lift the foot on the side we go to
      this.plan(goal);
    }
    const ahead = [0.03 * Math.cos(yaw), 0.03 * Math.sin(yaw)];
    let xi = [0, 1].map(k => (this.feet[0].p[k] + this.feet[1].p[k]) / 2 + ahead[k]);
    if (w) {
      w.t += dt;
      const stance = this.feet[1 - w.swing].p;
      const a = clamp(w.t / T, 0, 1);
      const next = w.to;
      const decay = Math.exp(-OMEGA * T);
      const end = [0, 1].map(k =>
        w.last ? (stance[k] + next.p[k]) / 2 : next.p[k] + decay * (stance[k] - next.p[k]) * 0.5
      );
      xi = [0, 1].map(k => stance[k] + ahead[k] + Math.exp(OMEGA * (Math.max(w.t, 0) - T)) * (end[k] - stance[k]));
      if (w.t > 0) {
        // swing foot: smooth along the floor, a low arc above it
        const f = this.feet[w.swing];
        const u = clamp((a - 0.05) / 0.9, 0, 1);
        const m = u * u * u * (10 - 15 * u + 6 * u * u);
        const h = Math.sin(Math.PI * u);
        for (let k = 0; k < 2; k++) f.p[k] = mix(w.from.p[k], next.p[k], m);
        f.p[2] = ANKLE + 0.05 * h * h;
        f.yaw = mix(w.from.yaw, next.yaw, m);
        f.pitch = 0.22 * Math.sin(2 * Math.PI * u) * w.stride;
      }
      if (a >= 1) {
        this.feet[w.swing] = { ...next, p: [...next.p] };
        w.swing = 1 - w.swing;
        w.t = 0;
        if (w.last) this.walk = null;
        else this.plan(goal);
      }
    }
    const k = 1 - Math.exp(-OMEGA * 1.5 * dt);
    for (let i = 0; i < 2; i++) this.com[i] += (xi[i] - this.com[i]) * k;
  }

  // Choose where the swing foot lands, within what the legs can do relative to the standing foot
  plan(goal) {
    const w = this.walk;
    const { x, y, yaw } = this.pose;
    const dx = goal.x - x;
    const dy = goal.y - y;
    const d = Math.hypot(dx, dy);
    const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
    const heading = d > 0.42 ? mix(goal.yaw, Math.atan2(dy, dx), clamp((d - 0.42) / 0.4, 0, 0.82)) : goal.yaw;
    const next = yaw + clamp(wrap(heading - yaw), -0.42, 0.42);
    const want = this.foothold(w.swing, { x: goal.x, y: goal.y, yaw: next });
    const stand = this.feet[1 - w.swing].p;
    const c = Math.cos(next);
    const s = Math.sin(next);
    const k = w.swing ? -1 : 1;
    const fx = want.p[0] - stand[0];
    const fy = want.p[1] - stand[1];
    const f = clamp(fx * c + fy * s, -0.16, 0.3);
    const l = clamp((-fx * s + fy * c) * k, 0.2, 0.41) * k;
    want.p[0] = stand[0] + f * c - l * s;
    want.p[1] = stand[1] + f * s + l * c;
    this.pose = { x: want.p[0] + s * HIP * k, y: want.p[1] - c * HIP * k, yaw: next };
    w.from = { ...this.feet[w.swing], p: [...this.feet[w.swing].p] };
    w.to = want;
    w.stride = clamp(Math.hypot(want.p[0] - w.from.p[0], want.p[1] - w.from.p[1]) / 0.4, 0, 1);
    const rest = this.foothold(1 - w.swing, this.pose); // done when the standing foot is already where it should end up
    w.last =
      Math.hypot(rest.p[0] - stand[0], rest.p[1] - stand[1]) < 0.03 &&
      Math.abs(goal.yaw - next) < 0.06 &&
      Math.hypot(goal.x - this.pose.x, goal.y - this.pose.y) < 0.04;
  }

  // ---------- whole body ----------

  // hands[s]  null, or { p: goal, w: weight, reach, palm, elbow: directions of the fingers, the palm and the elbow }
  // height    of the pelvis above the floor
  // tilt      horizontal lean of the torso in the world, as a slope
  // look      where the chest faces
  // dt        time since the last call, to respect the speed limit of the arms; without it they go straight to the goal
  solve(hands, { height = 0.745, tilt = [0, 0], look = null, dt = 0, iterations = 4 } = {}) {
    const { ik, robot: r, feet, yaw } = this;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const up = k => {
      const l = Math.hypot(tilt[0] * k, tilt[1] * k, 1);
      return [(tilt[0] * k) / l, (tilt[1] * k) / l, 1 / l];
    };
    // A leg spans 0.60 m from hip to ankle at most, so long strides have to lower the pelvis
    for (let s = 0; s < 2; s++) {
      const k = s ? -0.1165 : 0.1165;
      const dx = feet[s].p[0] - (this.com[0] - 0.03 * cy - sy * k);
      const dy = feet[s].p[1] - (this.com[1] - 0.03 * sy + cy * k);
      height = Math.min(height, feet[s].p[2] + 0.151 + Math.sqrt(Math.max(0.05, 0.36 - dx * dx - dy * dy)));
    }
    const err = [0, 0];
    let slip = 0;
    this.before.set(r.q);
    for (let it = 0; it < iterations; it++) {
      ik.begin();
      slip = 0;
      for (let s = 0; s < 2; s++) {
        const f = feet[s];
        const c = Math.cos(f.yaw);
        const n = Math.sin(f.yaw);
        const cp = Math.cos(f.pitch);
        const sp = Math.sin(f.pitch);
        slip = Math.max(slip, ik.position(this.foot[s], [0, 0, 0], f.p, 8000));
        ik.orientation(this.foot[s], [c * cp, -n, c * sp, n * cp, c, n * sp, -sp, 0, cp], 800);
      }
      ik.balance(this.com, 900);
      ik.position(0, [0, 0, 0], [r.p[0], r.p[1], height], [0, 0, 400]);
      ik.align(0, [0, 0, 1], up(0.5), 6);
      ik.align(0, [1, 0, 0], [cy, sy, 0], 3);
      ik.align(this.torso, [0, 0, 1], up(1), 10);
      if (look) ik.align(this.torso, [1, 0, 0], look, 0.6);
      for (let s = 0; s < 2; s++) {
        const h = hands[s];
        if (!h || h.w < 0.01) continue;
        const S = r.point(this.shoulder[s], [0, 0, 0]);
        const d = [0, 1, 2].map(k => h.p[k] - S[k]);
        const k = Math.min(1, this.reach / Math.hypot(...d)); // out of reach: stretch towards it
        ik.position(this.wrist[s], this.grasp[s], [S[0] + d[0] * k, S[1] + d[1] * k, S[2] + d[2] * k], h.w);
        const G = r.point(this.wrist[s], this.grasp[s]);
        const a = h.w / 300;
        err[s] = Math.hypot(G[0] - h.p[0], G[1] - h.p[1], G[2] - h.p[2]);
        if (h.elbow) ik.position(this.elbow[s], [0, 0, 0], this.bend(s, h, S), 12);
        if (h.reach) ik.align(this.wrist[s], [1, 0, 0], h.reach, 1.0 * a * (h.firm ?? 1));
        if (h.palm) ik.align(this.wrist[s], [0, s ? 1 : -1, 0], h.palm, 0.8 * a * (h.firm ?? 1));
      }
      const chest = r.point(this.torso, [0.02, 0, 0.12]);
      const belly = r.point(0, [0.02, 0, 0]);
      for (let s = 0; s < 2; s++)
        for (const x of [0.12, 0.0, -0.1]) {
          ik.avoid(this.wrist[s], [x, 0, 0], chest, 0.2, 80);
          ik.avoid(this.wrist[s], [x, 0, 0], belly, 0.19, 80);
        }
      ik.solve();
    }
    if (dt) {
      // an arm that would be too fast goes only part of the way
      for (const arm of this.arms) {
        const most = Math.max(...arm.map(b => Math.abs(r.q[b] - this.before[b])));
        const k = Math.min(1, (FAST * dt) / (most || 1));
        for (const b of arm) r.q[b] = mix(this.before[b], r.q[b], k);
      }
      r.fk();
    }
    this.error = err;
    this.slip = slip;
    return this;
  }

  // Where the elbow belongs for a hand goal. Shoulder, elbow and wrist form a triangle with known sides; `h.elbow` says
  // which way its corner should point. Without this hint the solver can get stuck with the elbow behind the back.
  bend(s, h, S) {
    const { upper: a, lower: b } = this;
    const W = h.p.map((x, k) => x - S[k] - h.reach[k] * this.grasp[s][0] - h.palm[k] * Math.abs(this.grasp[s][1]));
    const l = Math.hypot(...W);
    const d = Math.min(l, a + b - 1e-3);
    const u = W.map(x => x / l);
    const along = (a * a - b * b + d * d) / (2 * d);
    const off = Math.sqrt(Math.max(0, a * a - along * along));
    const e = h.elbow;
    const k = e[0] * u[0] + e[1] * u[1] + e[2] * u[2];
    const pole = unit(e.map((x, i) => x - k * u[i]));
    return S.map((x, i) => x + along * u[i] + off * pole[i]);
  }

  // Distance from the centre of mass, seen from above, to the edge of the support polygon. Negative means falling.
  margin() {
    const hull = this.support();
    const [x, y] = this.robot.c;
    let m = Infinity;
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i];
      const b = hull[(i + 1) % hull.length];
      const ex = b[0] - a[0];
      const ey = b[1] - a[1];
      m = Math.min(m, (ex * (y - a[1]) - ey * (x - a[0])) / Math.hypot(ex, ey));
    }
    return m;
  }

  // Convex hull of the sole corners that touch the floor, counter-clockwise
  support() {
    const { robot: r } = this;
    const pts = [];
    this.foot.forEach((f, s) => {
      if (this.feet[s].p[2] < ANKLE + 0.004) for (const c of r.bodies[f].feet) pts.push(r.point(f, c));
    });
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = P => {
      const h = [];
      for (const p of P) {
        while (h.length > 1) {
          const a = h.at(-2);
          const b = h.at(-1);
          if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
          h.pop();
        }
        h.push(p);
      }
      h.pop();
      return h;
    };
    return [...half(pts), ...half(pts.reverse())];
  }

  // Hand the current pose to a renderer
  upload(R) {
    R.pose(this.robot);
    R.skip.set(this.skip);
    this.balls.forEach(([b, x, y, z, rad], i) => {
      R.balls.set(this.robot.point(b, [x, y, z]), i * 4);
      R.balls[i * 4 + 3] = rad;
    });
    R.ballCount = this.balls.length;
  }
}
