// Why the camera mount matters. The head camera sits a little off from where the robot believes it is, so the robot
// sees the part in the wrong place and reaches there. Geometry: the public G1 model and the mount from Unitree's URDF.

import { G1, PINCH } from './g1.js';
import { Renderer, Lines, camera, roundedBox, turned } from './render.js';
import { TAGS } from './tags.js';
import { mix, unit, distance, spring } from './math.js';

const TOP = 0.8; // table height
const SPOT = [0.41, 0.14, TOP + 0.011]; // where the fingers should close: the middle of the part
const LENS = [0.0576, 0.0175, 0.4299]; // head camera in the torso frame
const PITCH = 0.8308; // and how far it looks down
const OPEN = 0.062; // gap between the fingers
const CLOSED = 0.053;
const TIP = 0.01; // how far the fingertips reach below the pads
const TOLERANCE = 0.0055; // the fingers centre a part that is off by less than this

const INK = [0.055, 0.067, 0.075];
const ORANGE = [1, 0.3, 0.07];
const STEEL = [0.46, 0.475, 0.5, 0.34];
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const TAG_AT = [
  [0.275, -0.09],
  [0.275, 0.33],
  [0.585, -0.09],
  [0.585, 0.33],
];
// Arm posture at the table: elbow in, forearm level
const AT_TABLE = {
  left_shoulder_pitch: -1.0,
  left_shoulder_roll: 0.3,
  left_shoulder_yaw: -0.5,
  left_elbow: 0.75,
  left_wrist_roll: 0.85,
  left_wrist_pitch: 0.3,
  left_wrist_yaw: -0.4,
};

export class Cell {
  constructor(canvas, loupe, model, { calm = false } = {}) {
    const R = (this.R = new Renderer(canvas, model, TAGS));
    const g = (this.g = new G1(model));
    const n = model.bodies.length;
    this.calm = calm;
    this.loupe = loupe;
    this.ctx = loupe.getContext('2d');
    R.sun = unit([0.42, 0.66, 0.95]);
    this.slots = { table: n, part: n + 1, ghost: n + 2, tag: n + 3 };
    const part = slot => [
      R.mesh(roundedBox(0.027, 0.027, 0.011, 0.0035, slot)),
      R.mesh(
        turned(
          [
            [0.0165, 0.0105],
            [0.0165, 0.0155],
            [0.015, 0.017],
            [0.0085, 0.017],
            [0.0085, 0.012],
            [0, 0.012],
          ],
          slot
        )
      ),
    ];
    R.props = [
      { mesh: R.mesh(roundedBox(0.225, 0.29, 0.016, 0.005, n)), mat: 5, tint: [0.06, 0.067, 0.076, 0.95] },
      ...TAG_AT.map((_, i) => ({
        mesh: R.mesh(roundedBox(0.034, 0.034, 0.0008, 0.0007, n + 3 + i)),
        mat: 4,
        tag: i + 1,
        tagHalf: 0.032,
        tint: [0.8, 0.8, 0.8, 0.5],
        flat: true,
      })),
      ...part(n + 1).map(mesh => ({ mesh, mat: 5, tint: STEEL })),
      ...part(n + 2).map(mesh => ({ mesh, mat: 5, glass: ORANGE, fill: 0.3, flat: true, ghost: true })),
    ];
    this.rays = new Lines(120, { front: true });
    R.lines = [this.rays];
    R.slot(this.slots.table, I, 0, [0.43, 0.12, TOP - 0.016]);
    TAG_AT.forEach(([x, y], i) => R.slot(this.slots.tag + i, I, 0, [x, y, TOP + 0.0008]));

    this.error = 2;
    this.tilt = { p: [2], v: [0] }; // mount error in degrees, and its smoothed copy
    this.phase = 'look';
    this.clock = 0;
    this.see = 1;
    this.held = 0;
    this.time = 0;
    this.height = { p: [0.09], v: [0] };
    this.gap = { p: [OPEN], v: [0] };
    this.hand = { p: [...SPOT], v: [0, 0, 0] };
    this.hand.p[2] += 0.09;
    this.follow = { p: [...SPOT], v: [0, 0, 0] };
    g.grasp[0] = [...PINCH.centre, 0];
    g.reach = 1;
    g.pinch(0, OPEN);
    for (const [k, q] of Object.entries(AT_TABLE)) {
      const i = g.id[`${k}_link`];
      g.robot.q[i] = g.ik.nominal[i] = q;
    }
    // The arm does the work, so that the camera stays put
    for (const k of ['waist_yaw', 'waist_roll', 'torso']) g.ik.stiff[g.id[`${k}_link`]] = 8;
    for (let i = 0; i < 150; i++) this.step(1 / 60);
    this.phase = 'look';
    this.clock = 0;
  }

  resize(ratio) {
    this.R.resize(ratio);
  }

  get miss() {
    return distance(this.believed, SPOT);
  }
  offset(degrees) {
    return distance(this.seen(SPOT, degrees), SPOT);
  }
  reaches(degrees) {
    return this.offset(degrees) < TOLERANCE;
  }

  // Where the robot believes a point is. The camera is tilted further down than it thinks, so whatever it sees appears
  // rotated about the lens.
  seen(p, degrees) {
    const L = this.lens;
    const a = (degrees * Math.PI) / 180;
    const x = p[0] - L[0];
    const z = p[2] - L[2];
    return [L[0] + x * Math.cos(a) - z * Math.sin(a), p[1], L[2] + x * Math.sin(a) + z * Math.cos(a)];
  }

  go(phase) {
    this.phase = phase;
    this.clock = 0;
  }

  step(dt) {
    const { g } = this;
    const r = g.robot;
    this.time += dt;
    this.clock += dt;
    this.lens = r.point(g.torso, LENS);
    spring(this.tilt, [this.error], 16, dt);
    const B = (this.believed = this.seen(SPOT, this.tilt.p[0]));
    const good = this.miss < TOLERANCE;
    const t = this.clock;

    // look -> reach -> close -> lift -> place -> open, or back up from a failed attempt
    const P = this.phase;
    if (P === 'look' && t > 0.9) this.go('reach');
    else if (P === 'reach' && t > 0.95 && !(this.calm && !good)) this.go('close');
    else if (P === 'close') {
      if (good && t > 0.45) {
        this.grab();
        this.go('lift');
      } else if (!good && t > 1.1) this.go('look');
    } else if (P === 'lift') {
      if (!good || (!this.calm && t > 2.8)) this.go('place');
    } else if (P === 'place' && t > 0.9) {
      this.held = 0;
      this.go('open');
    } else if (P === 'open' && t > 0.35) this.go('look');

    // Height over the goal. A fingertip that comes down on the part stays on top of it.
    const side = B[0] - SPOT[0];
    const over = Math.abs(side) - (OPEN / 2 - 0.027);
    const top = over > 0.0105 ? 0.028 : 0.022;
    const floor = over > 0 && !good && !this.held ? TOP + top + TIP : TOP + TIP + 0.001;
    const carry = this.held || P === 'lift';
    spring(this.height, [P === 'look' ? 0.085 : P === 'lift' ? 0.155 : 0], P === 'lift' ? 5 : 7, dt);
    const settle = carry || P === 'open' || (P === 'close' && good) ? 1 : 0;
    const goal = B.map((x, k) => mix(x, SPOT[k], settle));
    goal[0] -= 0.25 * Math.max(0, this.height.p[0] - 0.085);
    goal[2] = Math.max(goal[2] + this.height.p[0], floor);
    spring(this.hand, goal, 22, dt);
    spring(this.gap, [(P === 'close' && good) || this.held ? CLOSED : OPEN], 16, dt);
    g.pinch(0, this.gap.p[0]);
    this.see += ((carry ? 0 : 1) - this.see) * (1 - Math.exp(-8 * dt));

    const a = PINCH.tilt;
    const hip = [r.p[0], r.p[1]];
    g.solve(
      [
        {
          p: this.hand.p,
          w: 3000,
          firm: 0.4,
          reach: [Math.sin(a), 0, -Math.cos(a)],
          palm: [-Math.cos(a), 0, -Math.sin(a)],
        },
        { p: [hip[0] + 0.08, hip[1] - 0.27, 0.62], w: 120, reach: unit([0.35, 0, -1]), palm: [0, 1, 0] },
      ],
      { tilt: [0.13, 0], look: [1, 0, 0], height: 0.745 + (this.calm ? 0 : 0.0015 * Math.sin(this.time * 1.6)) }
    );

    if (this.held) {
      // the part moves with the hand it is in
      const w = g.wrist[0] * 9;
      const A = this.grabbed;
      this.partAt = r.point(g.wrist[0], g.grasp[0]);
      this.partR = I.map((_, i) => {
        const a = (i / 3) | 0;
        const b = i % 3;
        return [0, 1, 2].reduce((s, k) => s + r.R[w + a * 3 + k] * A[b * 3 + k], 0);
      });
    } else {
      this.partAt = SPOT;
      this.partR = I;
    }
    spring(this.follow, this.partAt, 9, dt);
  }

  grab() {
    const w = this.g.wrist[0] * 9;
    this.grabbed = Array.from(this.g.robot.R.slice(w, w + 9));
    this.held = 1;
  }

  // ---------- picture ----------

  view() {
    const c = this.R.canvas;
    const az = 1.24;
    const el = 0.2;
    const d = 3.4;
    const at = [0.315, 0, 0.99];
    const eye = [
      at[0] + d * Math.cos(az) * Math.cos(el),
      at[1] + d * Math.sin(az) * Math.cos(el),
      at[2] + d * Math.sin(el),
    ];
    const f = this.follow.p;
    const p = [f[0] - 0.004, f[1], f[2] + 0.014];
    const near = [
      p[0] + d * Math.cos(az) * Math.cos(el),
      p[1] + d * Math.sin(az) * Math.cos(el),
      p[2] + d * Math.sin(el),
    ];
    this.cam = camera(eye, at, 0.252, c.width / c.height);
    this.zoom = camera(near, p, 0.0465, 1);
  }

  draw() {
    const { R, g, slots, rays, believed: B, see } = this;
    const px = R.ratio || 1;
    this.view();
    g.upload(R);
    R.slot(slots.part, this.partR, 0, this.partAt);
    R.slot(slots.ghost, I, 0, B);
    const same = this.miss < 0.0008;
    for (const p of R.props) if (p.ghost) p.hidden = see < 0.5 || same;

    // The camera's view, the two lines of sight, and the outline of the part where the robot believes it is
    rays.clear();
    const L = this.lens;
    const f = this.g.robot;
    const a = PITCH + (this.tilt.p[0] * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const k = 0.085;
    const corner = (u, v) =>
      f.point(g.torso, [LENS[0] + k * (c - v * 0.42 * -s), LENS[1] + k * u * 0.72, LENS[2] + k * (-s + v * 0.42 * c)]);
    const q = [corner(1, 1), corner(1, -1), corner(-1, -1), corner(-1, 1)];
    q.forEach((p, i) => {
      rays.add(L, p, INK, 1.4, 0, px);
      rays.add(p, q[(i + 1) % 4], INK, 1.4, 0, px);
    });
    if (see > 0.01) {
      const tip = [0, 0, 0.012];
      rays.add(
        L,
        SPOT.map((x, i) => x + tip[i]),
        [...INK, 0.85 * see],
        1.4,
        0,
        px
      );
      if (!same) {
        rays.add(
          L,
          B.map((x, i) => x + tip[i]),
          [...ORANGE, see],
          1.8,
          0,
          px
        );
        const E = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([x, y]) => [B[0] + x * 0.027, B[1] + y * 0.027]);
        E.forEach((e, i) => {
          const n = E[(i + 1) % 4];
          for (const z of [-0.011, 0.011]) rays.add([...e, B[2] + z], [...n, B[2] + z], [...ORANGE, see], 1.6, 0, px);
          rays.add([...e, B[2] - 0.011], [...e, B[2] + 0.011], [...ORANGE, see], 1.6, 0, px);
        });
      }
    }

    const opts = { centre: [0.25, 0, 0], mid: 1.0, span: 0.85, floor: 0 };
    const l = this.loupe;
    const size = Math.min(Math.round(l.clientWidth * px), R.canvas.width, R.canvas.height);
    if (size > 8) {
      // the magnifier is a second picture, copied into its own small canvas
      if (l.width !== size) l.width = l.height = size;
      R.draw(this.zoom, { ...opts, port: [0, 0, size, size] });
      this.ctx.clearRect(0, 0, size, size);
      this.ctx.drawImage(R.canvas, 0, R.canvas.height - size, size, size, 0, 0, size, size);
    }
    R.draw(this.cam, { ...opts, shadows: size <= 8 });
  }
}
