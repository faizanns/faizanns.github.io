// Unitree G1: loading the packed model, forward kinematics and whole-body inverse kinematics.
// World frame: x forward, y left, z up, metres. Rotations are row-major 3x3 in flat arrays.

// ---------- model file (written by tools/build_robot.mjs) ----------

export async function loadModel(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`robot model: HTTP ${res.status}`);
  return unpack(
    new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  );
}

export function unpack(buf) {
  const n = new DataView(buf.buffer, buf.byteOffset).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + n)));
  let o = 4 + n;
  const take = k => buf.subarray(o, (o += k));

  // Vertex: int16 x y z | uint8 ao | uint8 link + material | int8 octahedral normal u v | int8 finer digits of u v
  const vertices = new ArrayBuffer(head.v * 12);
  const i16 = new Int16Array(vertices);
  const u8 = new Uint8Array(vertices);
  const i8 = new Int8Array(vertices);
  for (let k = 0; k < 3; k++) {
    const lo = take(head.v);
    const hi = take(head.v);
    for (let i = 0, p = 0; i < head.v; i++) {
      const z = lo[i] | (hi[i] << 8);
      p = ((p + ((z >> 1) ^ -(z & 1))) << 16) >> 16;
      i16[i * 6 + k] = p;
    }
  }
  for (const [arr, at] of [
    [i8, 8],
    [i8, 9],
    [i8, 10],
    [i8, 11],
    [u8, 6],
    [u8, 7],
  ]) {
    const d = take(head.v);
    for (let i = 0, p = 0; i < head.v; i++) {
      p = (p + d[i]) & 255;
      arr[i * 12 + at] = p;
    }
  }
  const lo = take(head.i);
  const hi = take(head.i);
  const indices = new Uint32Array(head.i);
  for (let i = 0, top = 0; i < head.i; i++) {
    const c = lo[i] | (hi[i] << 8);
    indices[i] = top - c;
    if (!c) top++;
  }
  return { vertices, indices, scale: head.scale, bodies: head.bodies };
}

// ---------- kinematics ----------

const quatToMat = ([w, x, y, z]) => {
  const n = 1 / Math.hypot(w, x, y, z);
  w *= n;
  x *= n;
  y *= n;
  z *= n;
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y - w * z),
    2 * (x * z + w * y),
    2 * (x * y + w * z),
    1 - 2 * (x * x + z * z),
    2 * (y * z - w * x),
    2 * (x * z - w * y),
    2 * (y * z + w * x),
    1 - 2 * (x * x + y * y),
  ];
};

export class Robot {
  constructor(bodies) {
    const n = (this.n = bodies.length);
    this.bodies = bodies;
    this.index = Object.fromEntries(bodies.map((b, i) => [b.n, i]));
    this.parent = Int8Array.from(bodies, b => b.p);
    this.rest = new Float64Array(n * 9);
    this.off = new Float64Array(n * 3);
    this.axis = new Uint8Array(n);
    this.lo = new Float64Array(n);
    this.hi = new Float64Array(n);
    this.mass = Float64Array.from(bodies, b => b.m);
    this.com = new Float64Array(n * 3);
    bodies.forEach((b, i) => {
      this.rest.set(quatToMat(b.quat), i * 9);
      this.off.set(b.pos, i * 3);
      this.com.set(b.com, i * 3);
      if (b.axis) {
        this.axis[i] = b.axis.indexOf(1);
        [this.lo[i], this.hi[i]] = b.range;
      } // every G1 joint turns about x, y or z of its own link
    });
    this.totalMass = this.mass.reduce((a, b) => a + b);
    this.q = new Float64Array(n); // joint angle of the joint that carries body i
    this.p = new Float64Array(bodies[0].pos); // floating base
    this.B = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    this.R = new Float64Array(n * 9);
    this.t = new Float64Array(n * 3); // link poses in the world
    this.sub = new Float64Array(n * 4); // mass and first moment of everything a joint carries
    this.c = new Float64Array(3); // centre of mass
  }

  fk() {
    const { n, parent, rest, off, axis, q, R, t } = this;
    R.set(this.B);
    t.set(this.p);
    for (let i = 1; i < n; i++) {
      const a = parent[i] * 9;
      const b = parent[i] * 3;
      const r = i * 9;
      const o = i * 3;
      for (let k = 0; k < 3; k++) {
        const x = R[a + k * 3];
        const y = R[a + k * 3 + 1];
        const z = R[a + k * 3 + 2];
        t[o + k] = t[b + k] + x * off[o] + y * off[o + 1] + z * off[o + 2];
        for (let j = 0; j < 3; j++) R[r + k * 3 + j] = x * rest[r + j] + y * rest[r + 3 + j] + z * rest[r + 6 + j];
      }
      const c = Math.cos(q[i]);
      const s = Math.sin(q[i]);
      const u = (axis[i] + 1) % 3;
      const v = (axis[i] + 2) % 3;
      for (let k = 0; k < 9; k += 3) {
        const x = R[r + k + u];
        const y = R[r + k + v];
        R[r + k + u] = c * x + s * y;
        R[r + k + v] = c * y - s * x;
      }
    }
    const { sub, mass, com } = this;
    for (let i = 0; i < n; i++) {
      const r = i * 9;
      const o = i * 3;
      const m = mass[i];
      sub[i * 4] = m;
      for (let k = 0; k < 3; k++)
        sub[i * 4 + 1 + k] =
          m * (t[o + k] + R[r + k * 3] * com[o] + R[r + k * 3 + 1] * com[o + 1] + R[r + k * 3 + 2] * com[o + 2]);
    }
    for (let i = n - 1; i > 0; i--) for (let k = 0; k < 4; k++) sub[parent[i] * 4 + k] += sub[i * 4 + k];
    for (let k = 0; k < 3; k++) this.c[k] = sub[1 + k] / sub[0];
    return this;
  }

  // World position of a point fixed to a link.
  point(i, l, out = [0, 0, 0]) {
    const r = i * 9;
    const { R, t } = this;
    for (let k = 0; k < 3; k++)
      out[k] = t[i * 3 + k] + R[r + k * 3] * l[0] + R[r + k * 3 + 1] * l[1] + R[r + k * 3 + 2] * l[2];
    return out;
  }
  dir(i, l, out = [0, 0, 0]) {
    const r = i * 9;
    const { R } = this;
    for (let k = 0; k < 3; k++) out[k] = R[r + k * 3] * l[0] + R[r + k * 3 + 1] * l[1] + R[r + k * 3 + 2] * l[2];
    return out;
  }
}

// ---------- whole-body inverse kinematics ----------
//
// Unknowns: 6 for the floating base and 29 joint angles. Every goal (feet planted, hand on target, centre of mass
// over the feet, ...) adds weighted rows J dx = e. Each iteration solves the damped normal equations
// (sum w J'J + lambda I) dx = sum w J'e by Cholesky factorisation, then integrates and clamps to the joint limits.

export class WholeBodyIK {
  constructor(robot) {
    this.r = robot;
    this.joints = robot.bodies.map((b, i) => i).filter(i => i && !robot.bodies[i].n.includes('hand'));
    const N = (this.N = 6 + this.joints.length);
    this.col = new Int8Array(robot.n).fill(-1);
    this.joints.forEach((b, k) => (this.col[b] = 6 + k));
    this.chain = robot.bodies.map((_, i) => {
      const c = [];
      for (let b = i; b > 0; b = robot.parent[b]) if (this.col[b] > 0) c.push(b);
      return c;
    });
    this.H = new Float64Array(N * N);
    this.g = new Float64Array(N);
    this.dx = new Float64Array(N);
    this.J = new Float64Array(N * 3);
    this.nominal = new Float64Array(robot.n);
    this.stiff = new Float64Array(robot.n).fill(0.02);
    this.atLimit = 0;
    const side = /^(left|right)_(shoulder|elbow|wrist)/;
    // Unknowns of each arm, and all the others
    const named = test => this.joints.filter(b => test(robot.bodies[b].n)).map(b => this.col[b]);
    this.arms = ['left', 'right'].map(s => named(n => n.match(side)?.[1] === s));
    this.trunk = [0, 1, 2, 3, 4, 5, ...named(n => !side.test(n))];
  }

  begin() {
    this.H.fill(0);
    this.g.fill(0);
  }

  // Three rows at once: J (3 x N, only `cols` non-zero), error e, weight w
  add(cols, e, w) {
    const { H, g, J, N } = this;
    for (let a = 0; a < cols.length; a++) {
      const i = cols[a];
      const x = J[i] * w;
      const y = J[N + i] * w;
      const z = J[2 * N + i] * w;
      g[i] += x * e[0] + y * e[1] + z * e[2];
      for (let b = 0; b <= a; b++) {
        const j = cols[b];
        const v = x * J[j] + y * J[N + j] + z * J[2 * N + j];
        if (i > j) H[i * N + j] += v;
        else H[j * N + i] += v;
      }
    }
  }

  cols(body) {
    const c = [0, 1, 2, 3, 4, 5];
    for (const b of this.chain[body]) c.push(this.col[b]);
    return c;
  }

  // Jacobian of a world point P moving with `body`; angular = true gives the rotation Jacobian instead.
  jacobian(body, P, angular) {
    const { J, N, r, col } = this;
    const { R, t, axis } = r;
    const put = (c, ax, ay, az, ox, oy, oz) => {
      if (angular) {
        J[c] = ax;
        J[N + c] = ay;
        J[2 * N + c] = az;
        return;
      }
      const x = P[0] - ox;
      const y = P[1] - oy;
      const z = P[2] - oz;
      J[c] = ay * z - az * y;
      J[N + c] = az * x - ax * z;
      J[2 * N + c] = ax * y - ay * x;
    };
    for (let k = 0; k < 3; k++) {
      J[k] = J[N + k] = J[2 * N + k] = 0;
      if (!angular) J[k * N + k] = 1;
    }
    put(3, 1, 0, 0, t[0], t[1], t[2]);
    put(4, 0, 1, 0, t[0], t[1], t[2]);
    put(5, 0, 0, 1, t[0], t[1], t[2]);
    for (const b of this.chain[body]) {
      const a = b * 9 + axis[b];
      const o = b * 3;
      put(col[b], R[a], R[a + 3], R[a + 6], t[o], t[o + 1], t[o + 2]);
    }
  }

  // Goals. `w` is the weight; a three-element weight acts per world axis.
  position(body, local, target, w) {
    const P = this.r.point(body, local);
    this.jacobian(body, P, false);
    const e = [target[0] - P[0], target[1] - P[1], target[2] - P[2]];
    if (w.length) {
      const { J, N } = this;
      const c = this.cols(body);
      for (let k = 0; k < 3; k++) {
        const s = Math.sqrt(w[k]);
        e[k] *= s;
        for (const i of c) J[k * N + i] *= s;
      }
      this.add(c, e, 1);
    } else this.add(this.cols(body), e, w);
    return Math.hypot(target[0] - P[0], target[1] - P[1], target[2] - P[2]);
  }

  orientation(body, T, w) {
    const { R } = this.r;
    const r = body * 9;
    const e = [0, 0, 0]; // half the sum of cross products of the axes: small-angle error
    for (let c = 0; c < 3; c++) {
      const ax = R[r + c];
      const ay = R[r + 3 + c];
      const az = R[r + 6 + c];
      const bx = T[c];
      const by = T[3 + c];
      const bz = T[6 + c];
      e[0] += (ay * bz - az * by) / 2;
      e[1] += (az * bx - ax * bz) / 2;
      e[2] += (ax * by - ay * bx) / 2;
    }
    this.jacobian(body, null, true);
    this.add(this.cols(body), e, w);
  }

  // Turn a link so that its local direction `l` points along the world direction `d`. Rotation about d stays free.
  align(body, l, d, w) {
    const a = this.r.dir(body, l);
    const e = [a[1] * d[2] - a[2] * d[1], a[2] * d[0] - a[0] * d[2], a[0] * d[1] - a[1] * d[0]];
    if (a[0] * d[0] + a[1] * d[1] + a[2] * d[2] < 0) {
      const s = Math.hypot(...e) || 1;
      e[0] /= s;
      e[1] /= s;
      e[2] /= s;
    }
    this.jacobian(body, null, true);
    this.add(this.cols(body), e, w);
  }

  // Centre of mass over a floor point. Height is left free.
  balance(target, w) {
    const { J, N, r, col, joints } = this;
    const { R, t, axis, sub, c, totalMass } = r;
    const all = [0, 1, 2, 3, 4, 5];
    J.fill(0);
    J[0] = J[N + 1] = 1;
    const put = (i, ax, ay, az, m, x, y, z) => {
      J[i] = m * (ay * z - az * y);
      J[N + i] = m * (az * x - ax * z);
    };
    const x = c[0] - t[0];
    const y = c[1] - t[1];
    const z = c[2] - t[2];
    put(3, 1, 0, 0, 1, x, y, z);
    put(4, 0, 1, 0, 1, x, y, z);
    put(5, 0, 0, 1, 1, x, y, z);
    for (const b of joints) {
      const a = b * 9 + axis[b];
      const s = b * 4;
      const m = sub[s];
      const o = b * 3;
      put(
        col[b],
        R[a],
        R[a + 3],
        R[a + 6],
        m / totalMass,
        sub[s + 1] / m - t[o],
        sub[s + 2] / m - t[o + 1],
        sub[s + 3] / m - t[o + 2]
      );
      all.push(col[b]);
    }
    this.add(all, [target[0] - c[0], target[1] - c[1], 0], w);
  }

  // Stay out of a sphere-shaped keep-out zone: active only while the point is inside it.
  avoid(body, local, centre, radius, w) {
    const P = this.r.point(body, local);
    const d = [P[0] - centre[0], P[1] - centre[1], P[2] - centre[2]];
    const l = Math.hypot(...d);
    if (l >= radius || l < 1e-6) return;
    const k = (radius - l) / l;
    const s = w * Math.min(1, (radius - l) / 0.03);
    this.jacobian(body, P, false);
    this.add(this.cols(body), [d[0] * k, d[1] * k, d[2] * k], s);
  }

  solve(damping = 1e-3) {
    const { H, g, dx, N, joints, col, nominal, stiff } = this;
    const { q, lo, hi, p, B } = this.r;
    for (let i = 0; i < 6; i++) H[i * N + i] += damping;
    for (const b of joints) {
      const i = col[b];
      H[i * N + i] += damping + stiff[b];
      g[i] += stiff[b] * (nominal[b] - q[b]);
    }
    // Joints resting on a limit and still being pushed outwards are frozen for this step.
    this.atLimit = 0;
    for (const b of joints) {
      const i = col[b];
      if ((q[b] <= lo[b] + 1e-6 && g[i] < 0) || (q[b] >= hi[b] - 1e-6 && g[i] > 0)) {
        for (let k = 0; k < i; k++) H[i * N + k] = 0;
        for (let k = i + 1; k < N; k++) H[k * N + i] = 0;
        H[i * N + i] = 1;
        g[i] = 0;
        this.atLimit++;
      }
    }
    // Cholesky H = L L' in place, then two triangular solves
    for (let i = 0; i < N; i++) {
      for (let j = 0; j <= i; j++) {
        let s = H[i * N + j];
        for (let k = 0; k < j; k++) s -= H[i * N + k] * H[j * N + k];
        H[i * N + j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / H[j * N + j];
      }
    }
    for (let i = 0; i < N; i++) {
      let s = g[i];
      for (let k = 0; k < i; k++) s -= H[i * N + k] * dx[k];
      dx[i] = s / H[i * N + i];
    }
    for (let i = N - 1; i >= 0; i--) {
      let s = dx[i];
      for (let k = i + 1; k < N; k++) s -= H[k * N + i] * dx[k];
      dx[i] = s / H[i * N + i];
    }

    // Long steps are shortened as a whole, so that they keep their direction: body and legs together, which keeps the
    // feet in place, and each arm for itself, so that a swinging arm does not slow down the rest.
    const shrink = (is, max) => {
      let m = 0;
      for (const i of is) m = Math.max(m, Math.abs(dx[i]));
      if (m > max) for (const i of is) dx[i] *= max / m;
    };
    const t = Math.max(Math.abs(dx[0]), Math.abs(dx[1]), Math.abs(dx[2]));
    if (t > 0.05) for (const i of this.trunk) dx[i] *= 0.05 / t;
    shrink(this.trunk, 0.2);
    for (const arm of this.arms) shrink(arm, 0.2);
    for (let k = 0; k < 3; k++) p[k] += dx[k];
    rotate(B, dx[3], dx[4], dx[5]);
    for (const b of joints) q[b] = Math.max(lo[b], Math.min(hi[b], q[b] + dx[col[b]]));
    this.r.fk();
  }
}

// B <- exp([w]) B, with B kept orthonormal
export function rotate(B, x, y, z) {
  const a = Math.hypot(x, y, z);
  if (a < 1e-12) return;
  const E = quatToMat([
    Math.cos(a / 2),
    (x / a) * Math.sin(a / 2),
    (y / a) * Math.sin(a / 2),
    (z / a) * Math.sin(a / 2),
  ]);
  const C = Array.from(B);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) B[r * 3 + c] = E[r * 3] * C[c] + E[r * 3 + 1] * C[3 + c] + E[r * 3 + 2] * C[6 + c];
  let l = Math.hypot(B[0], B[3], B[6]);
  B[0] /= l;
  B[3] /= l;
  B[6] /= l;
  const d = B[0] * B[1] + B[3] * B[4] + B[6] * B[7];
  B[1] -= d * B[0];
  B[4] -= d * B[3];
  B[7] -= d * B[6];
  l = Math.hypot(B[1], B[4], B[7]);
  B[1] /= l;
  B[4] /= l;
  B[7] /= l;
  B[2] = B[3] * B[7] - B[6] * B[4];
  B[5] = B[6] * B[1] - B[0] * B[7];
  B[8] = B[0] * B[4] - B[3] * B[1];
}
