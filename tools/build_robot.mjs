// Builds robot/g1.bin: the Unitree G1 with Dex3-1 hands, packed for the browser (js/robot.js reads it).
//
// Source: MuJoCo Menagerie, unitree_g1/g1_with_hands.xml and its meshes (BSD-3-Clause, Unitree Robotics).
// The site itself has no build step. This script only has to run again if the robot model changes.
//
// Usage, from a folder where `npm i meshoptimizer` was run:
//   node path/to/tools/build_robot.mjs path/to/mujoco_menagerie/unitree_g1 path/to/robot/g1.bin
//
// What it does, per link: weld the STL, drop triangles nobody can see (motor internals), keep creases sharp,
// simplify to a fixed error in metres, bake ambient occlusion by ray casting, then quantise, delta-code and gzip.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { visor } from './visor.mjs';

const require = createRequire(path.join(process.cwd(), 'x.js'));
const { MeshoptSimplifier, MeshoptEncoder } = await import(pathToFileURL(require.resolve('meshoptimizer')));
await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;

const [srcDir, outFile] = process.argv.slice(2);
if (!srcDir || !outFile) {
  console.error('usage: build_robot.mjs <unitree_g1 dir> <out.bin>');
  process.exit(1);
}

const ERROR = +(process.env.ERROR ?? 0.00035); // simplification error, metres
// The same for fingertips. Their hundreds of dimples are also shaded smooth, or they would take half the triangles.
const TIPS = +(process.env.TIPS ?? 0.0005);
const CREASE = Math.cos((32 * Math.PI) / 180);
const AO_RAYS = +(process.env.AO_RAYS ?? 256);
const AO_DIST = 0.11; // metres; occluders further away than this do not darken

// ---------- small vector helpers (row-major 3x3) ----------

const quatMat = ([w, x, y, z]) => {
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
const axisMat = ([x, y, z], a) =>
  quatMat([Math.cos(a / 2), x * Math.sin(a / 2), y * Math.sin(a / 2), z * Math.sin(a / 2)]);
const mul = (a, b) =>
  [0, 1, 2].flatMap(r => [0, 1, 2].map(c => a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]));
const app = (m, v) => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

// ---------- MJCF: a tag-level reader is enough for this file ----------

const xml = fs.readFileSync(path.join(srcDir, 'g1_with_hands.xml'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
const meshFile = {};
for (const m of xml.matchAll(/<mesh\s+([^>]*?)\/>/g)) {
  const a = attrs(m[1]);
  if (a.file) meshFile[a.name ?? a.file.replace(/\.STL$/i, '')] = a.file;
}
function attrs(s) {
  const o = {};
  for (const m of s.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)) o[m[1]] = m[2];
  return o;
}
const nums = (s, d) => (s ? s.trim().split(/\s+/).map(Number) : d);

const bodies = [];
{
  const world = xml.slice(xml.indexOf('<worldbody>'), xml.indexOf('</worldbody>'));
  const stack = [];
  for (const m of world.matchAll(/<(\/?)(\w+)\s*([^>]*?)(\/?)>/g)) {
    const [, close, tag, rest] = m;
    if (tag === 'body') {
      if (close) {
        stack.pop();
        continue;
      }
      const a = attrs(rest);
      bodies.push({
        name: a.name,
        parent: stack.length ? stack.at(-1) : -1,
        pos: nums(a.pos, [0, 0, 0]),
        quat: nums(a.quat, [1, 0, 0, 0]),
        geoms: [],
        feet: [],
      });
      stack.push(bodies.length - 1);
      continue;
    }
    if (!stack.length) continue;
    const b = bodies[stack.at(-1)];
    const a = attrs(rest);
    if (tag === 'inertial') {
      b.mass = +a.mass;
      b.com = nums(a.pos);
    }
    if (tag === 'joint') {
      b.axis = nums(a.axis);
      b.range = nums(a.range);
      b.joint = a.name;
    }
    if (tag === 'geom' && a.class === 'visual')
      b.geoms.push({
        mesh: a.mesh,
        pos: nums(a.pos, [0, 0, 0]),
        quat: nums(a.quat, [1, 0, 0, 0]),
        black: a.material === 'black',
      });
    if (tag === 'geom' && a.class === 'foot') b.feet.push(nums(a.pos));
  }
}
console.log(
  `${bodies.length} bodies, ${bodies.filter(b => b.axis).length} joints, ${bodies.reduce((s, b) => s + b.mass, 0).toFixed(2)} kg`
);

// ---------- BVH ray caster (binned median split, double-sided triangles) ----------

class BVH {
  constructor(tri) {
    const n = tri.length / 9;
    const cen = new Float32Array(n * 3);
    const lo = new Float32Array(n * 3);
    const hi = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        const a = tri[i * 9 + k];
        const b = tri[i * 9 + 3 + k];
        const c = tri[i * 9 + 6 + k];
        lo[i * 3 + k] = Math.min(a, b, c);
        hi[i * 3 + k] = Math.max(a, b, c);
        cen[i * 3 + k] = (a + b + c) / 3;
      }
    }
    this.ids = Uint32Array.from({ length: n }, (_, i) => i);
    this.box = new Float32Array(Math.max(1, n) * 2 * 6);
    this.a = new Int32Array(Math.max(1, n) * 2);
    this.n = new Int32Array(Math.max(1, n) * 2);
    this.count = 1;
    const build = (node, s, e) => {
      const bx = this.box;
      const o = node * 6;
      const cl = [1e9, 1e9, 1e9];
      const ch = [-1e9, -1e9, -1e9];
      for (let k = 0; k < 3; k++) {
        bx[o + k] = 1e9;
        bx[o + 3 + k] = -1e9;
      }
      for (let i = s; i < e; i++) {
        const t = this.ids[i] * 3;
        for (let k = 0; k < 3; k++) {
          if (lo[t + k] < bx[o + k]) bx[o + k] = lo[t + k];
          if (hi[t + k] > bx[o + 3 + k]) bx[o + 3 + k] = hi[t + k];
          if (cen[t + k] < cl[k]) cl[k] = cen[t + k];
          if (cen[t + k] > ch[k]) ch[k] = cen[t + k];
        }
      }
      const ext = [ch[0] - cl[0], ch[1] - cl[1], ch[2] - cl[2]];
      const ax = ext[0] > ext[1] ? (ext[0] > ext[2] ? 0 : 2) : ext[1] > ext[2] ? 1 : 2;
      if (e - s <= 4 || ext[ax] < 1e-9) {
        this.a[node] = s;
        this.n[node] = e - s;
        return;
      }
      // binned SAH on the longest axis
      const B = 12;
      const cnt = new Array(B).fill(0);
      const bl = Array.from({ length: B }, () => [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]);
      const bin = t => Math.min(B - 1, ((B * (cen[t * 3 + ax] - cl[ax])) / ext[ax]) | 0);
      for (let i = s; i < e; i++) {
        const t = this.ids[i];
        const q = bin(t);
        cnt[q]++;
        const r = bl[q];
        for (let k = 0; k < 3; k++) {
          r[k] = Math.min(r[k], lo[t * 3 + k]);
          r[k + 3] = Math.max(r[k + 3], hi[t * 3 + k]);
        }
      }
      const area = r => {
        const x = r[3] - r[0];
        const y = r[4] - r[1];
        const z = r[5] - r[2];
        return x < 0 ? 0 : x * y + y * z + z * x;
      };
      const merge = (p, q) => [
        Math.min(p[0], q[0]),
        Math.min(p[1], q[1]),
        Math.min(p[2], q[2]),
        Math.max(p[3], q[3]),
        Math.max(p[4], q[4]),
        Math.max(p[5], q[5]),
      ];
      const E = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      const L = [];
      const R = [];
      let acc = E;
      let c = 0;
      for (let q = 0; q < B - 1; q++) {
        acc = merge(acc, bl[q]);
        c += cnt[q];
        L[q] = c * area(acc);
      }
      acc = E;
      c = 0;
      for (let q = B - 1; q > 0; q--) {
        acc = merge(acc, bl[q]);
        c += cnt[q];
        R[q - 1] = c * area(acc);
      }
      let best = 0;
      for (let q = 1; q < B - 1; q++) if (L[q] + R[q] < L[best] + R[best]) best = q;
      let i = s;
      let j = e - 1;
      while (i <= j) {
        if (bin(this.ids[i]) <= best) i++;
        else {
          const t = this.ids[i];
          this.ids[i] = this.ids[j];
          this.ids[j] = t;
          j--;
        }
      }
      if (i === s || i === e) i = (s + e) >> 1;
      const left = this.count;
      this.count += 2;
      this.a[node] = left;
      this.n[node] = 0;
      build(left, s, i);
      build(left + 1, i, e);
    };
    build(0, 0, n);
    // triangles in leaf order, as origin + two edges
    this.t = new Float32Array(n * 9);
    for (let i = 0; i < n; i++) {
      const s = this.ids[i] * 9;
      const d = i * 9;
      for (let k = 0; k < 3; k++) {
        this.t[d + k] = tri[s + k];
        this.t[d + 3 + k] = tri[s + 3 + k] - tri[s + k];
        this.t[d + 6 + k] = tri[s + 6 + k] - tri[s + k];
      }
    }
    this.stack = new Int32Array(128);
    this.empty = n === 0;
  }
  cast(ox, oy, oz, dx, dy, dz, tmax, any) {
    if (this.empty) return Infinity;
    const { box, a, n, t, stack } = this;
    const ix = 1 / dx;
    const iy = 1 / dy;
    const iz = 1 / dz;
    let sp = 0;
    let best = tmax;
    let hit = false;
    stack[sp++] = 0;
    while (sp) {
      const node = stack[--sp];
      const o = node * 6;
      const x0 = (box[o] - ox) * ix;
      const x1 = (box[o + 3] - ox) * ix;
      const y0 = (box[o + 1] - oy) * iy;
      const y1 = (box[o + 4] - oy) * iy;
      const z0 = (box[o + 2] - oz) * iz;
      const z1 = (box[o + 5] - oz) * iz;
      const tn = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0);
      const tf = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), best);
      if (!(tn <= tf)) continue;
      const c = n[node];
      if (!c) {
        stack[sp++] = a[node];
        stack[sp++] = a[node] + 1;
        continue;
      }
      for (let i = a[node], e = i + c; i < e; i++) {
        const k = i * 9;
        const e1x = t[k + 3];
        const e1y = t[k + 4];
        const e1z = t[k + 5];
        const e2x = t[k + 6];
        const e2y = t[k + 7];
        const e2z = t[k + 8];
        const px = dy * e2z - dz * e2y;
        const py = dz * e2x - dx * e2z;
        const pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-14 && det < 1e-14) continue;
        const inv = 1 / det;
        const sx = ox - t[k];
        const sy = oy - t[k + 1];
        const sz = oz - t[k + 2];
        const u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y;
        const qy = sz * e1x - sx * e1z;
        const qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (d > 0 && d < best) {
          best = d;
          hit = true;
          if (any) return d;
        }
      }
    }
    return hit ? best : Infinity;
  }
}

// Fixed direction set on the sphere (Fibonacci) and cosine-weighted set on the hemisphere.
const sphere = n =>
  Array.from({ length: n }, (_, i) => {
    const z = 1 - (2 * i + 1) / n;
    const r = Math.sqrt(1 - z * z);
    const a = i * 2.399963229728653;
    return [r * Math.cos(a), r * Math.sin(a), z];
  });
const cosine = n =>
  Array.from({ length: n }, (_, i) => {
    const u = (i + 0.5) / n;
    const r = Math.sqrt(u);
    const a = i * 2.399963229728653;
    return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)];
  });
const SPH = sphere(72);
const COS = cosine(AO_RAYS);

// ---------- per mesh: read, weld, cull hidden, crease, simplify ----------

function readSTL(file) {
  const b = fs.readFileSync(path.join(srcDir, 'assets', file));
  const n = b.readUInt32LE(80);
  const out = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) out[i * 9 + k] = b.readFloatLE(84 + i * 50 + 12 + k * 4);
  return out;
}

function cullHidden(tri) {
  const bvh = new BVH(tri);
  const n = tri.length / 9;
  const keep = [];
  for (let i = 0; i < n; i++) {
    const p = tri.subarray(i * 9, i * 9 + 9);
    let seen = 0;
    const samples = [
      [1 / 3, 1 / 3],
      [0.8, 0.1],
      [0.1, 0.8],
      [0.1, 0.1],
    ];
    outer: for (const [u, v] of samples) {
      const w = 1 - u - v;
      const x = p[0] * w + p[3] * u + p[6] * v;
      const y = p[1] * w + p[4] * u + p[7] * v;
      const z = p[2] * w + p[5] * u + p[8] * v;
      for (const d of SPH) {
        if (
          bvh.cast(x + d[0] * 2e-5, y + d[1] * 2e-5, z + d[2] * 2e-5, d[0], d[1], d[2], 2, true) === Infinity &&
          ++seen > 1
        )
          break outer;
      }
    }
    if (seen > 1) keep.push(i);
  }
  const out = new Float32Array(keep.length * 9);
  keep.forEach((t, i) => out.set(tri.subarray(t * 9, t * 9 + 9), i * 9));
  return out;
}

function weld(tri) {
  const map = new Map();
  const pos = [];
  const idx = new Uint32Array(tri.length / 3);
  for (let i = 0; i < idx.length; i++) {
    const x = tri[i * 3];
    const y = tri[i * 3 + 1];
    const z = tri[i * 3 + 2];
    const key = `${Math.round(x * 1e6)},${Math.round(y * 1e6)},${Math.round(z * 1e6)}`;
    let v = map.get(key);
    if (v === undefined) {
      v = pos.length / 3;
      pos.push(x, y, z);
      map.set(key, v);
    }
    idx[i] = v;
  }
  const good = [];
  for (let i = 0; i < idx.length; i += 3)
    if (idx[i] !== idx[i + 1] && idx[i + 1] !== idx[i + 2] && idx[i] !== idx[i + 2])
      good.push(idx[i], idx[i + 1], idx[i + 2]);
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(good) };
}

// Split vertices where neighbouring faces meet at more than the crease angle; normals are angle-weighted averages.
function crease({ pos, idx }, limit) {
  const nt = idx.length / 3;
  const fn = new Float32Array(nt * 3);
  const ang = new Float32Array(nt * 3);
  const head = new Int32Array(pos.length / 3).fill(-1);
  const next = new Int32Array(idx.length);
  for (let t = 0; t < nt; t++) {
    const P = [0, 1, 2].map(k => {
      const v = idx[t * 3 + k] * 3;
      return [pos[v], pos[v + 1], pos[v + 2]];
    });
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const e1 = sub(P[1], P[0]);
    const e2 = sub(P[2], P[0]);
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n) || 1;
    fn[t * 3] = n[0] / l;
    fn[t * 3 + 1] = n[1] / l;
    fn[t * 3 + 2] = n[2] / l;
    for (let k = 0; k < 3; k++) {
      const a = sub(P[(k + 1) % 3], P[k]);
      const b = sub(P[(k + 2) % 3], P[k]);
      const c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b) || 1);
      ang[t * 3 + k] = Math.acos(Math.max(-1, Math.min(1, c))) * Math.sqrt(l); // angle, with a bias to larger faces
      const v = idx[t * 3 + k];
      next[t * 3 + k] = head[v];
      head[v] = t * 3 + k;
    }
  }
  const map = new Map();
  const op = [];
  const on = [];
  const oi = new Uint32Array(idx.length);
  for (let c = 0; c < idx.length; c++) {
    const t = (c / 3) | 0;
    const v = idx[c];
    let x = 0;
    let y = 0;
    let z = 0;
    for (let o = head[v]; o >= 0; o = next[o]) {
      const u = (o / 3) | 0;
      if (fn[u * 3] * fn[t * 3] + fn[u * 3 + 1] * fn[t * 3 + 1] + fn[u * 3 + 2] * fn[t * 3 + 2] >= limit) {
        const w = ang[o];
        x += fn[u * 3] * w;
        y += fn[u * 3 + 1] * w;
        z += fn[u * 3 + 2] * w;
      }
    }
    const l = Math.hypot(x, y, z) || 1;
    x /= l;
    y /= l;
    z /= l;
    const key = `${v},${Math.round(x * 60)},${Math.round(y * 60)},${Math.round(z * 60)}`;
    let i = map.get(key);
    if (i === undefined) {
      i = op.length / 3;
      op.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
      on.push(x, y, z);
      map.set(key, i);
    }
    oi[c] = i;
  }
  return { pos: Float32Array.from(op), nrm: Float32Array.from(on), idx: oi };
}

function simplify(m, err) {
  const w = 0.12;
  const [idx] = MeshoptSimplifier.simplifyWithAttributes(m.idx, m.pos, 3, m.nrm, 3, [w, w, w], null, 0, err, [
    'ErrorAbsolute',
    'Prune',
  ]);
  const [remap, n] = MeshoptSimplifier.compactMesh(idx);
  const pos = new Float32Array(n * 3);
  const nrm = new Float32Array(n * 3);
  for (let v = 0; v < remap.length; v++)
    if (remap[v] !== 0xffffffff) {
      pos.set(m.pos.subarray(v * 3, v * 3 + 3), remap[v] * 3);
      nrm.set(m.nrm.subarray(v * 3, v * 3 + 3), remap[v] * 3);
    }
  return { pos, nrm, idx };
}

// Materials: 0 white shells, 1 black parts, 2 hands and logo, 3 visor
const material = (b, g) => (/hand|logo/.test(g.mesh) ? 2 : g.black ? 1 : 0);

const t0 = Date.now();
const parts = [];
let srcTris = 0;
bodies.forEach((b, bi) =>
  b.geoms.forEach(g => {
    const raw = readSTL(meshFile[g.mesh]);
    srcTris += raw.length / 9;
    const R = quatMat(g.quat);
    const place = tri => {
      for (let i = 0; i < tri.length; i += 3) tri.set(add(app(R, tri.subarray(i, i + 3)), g.pos), i);
      return tri;
    };
    const tri = place(cullHidden(raw));
    const tip = /hand_(thumb_2|index_1|middle_1)/.test(g.mesh);
    const s = simplify(crease(weld(tri), tip ? -1 : CREASE), tip ? TIPS : ERROR);
    parts.push({ body: bi, mat: material(b, g), name: g.mesh, ...s });
    if (g.mesh === 'head_link') {
      const bvh = new BVH(raw);
      const { pane, rim } = visor((y, z) => 0.2 - bvh.cast(0.2, y + 1e-6, z + 1e-6, -1, 0, 0, 1, false));
      place(pane.pos);
      parts.push({ body: bi, mat: 3, name: 'visor', fine: true, ...pane });
      parts.push({ body: bi, mat: 1, name: 'visor rim', ...crease(weld(place(rim)), CREASE) });
    }
    console.log(
      `${g.mesh.padEnd(28)} ${String(raw.length / 9).padStart(6)} -> visible ${String(tri.length / 9).padStart(6)} -> ${String(s.idx.length / 3).padStart(5)} tris`
    );
  })
);

// ---------- ambient occlusion in a neutral pose, against the link itself and its near neighbours ----------

const POSE = {
  left_shoulder_roll_joint: 0.35,
  right_shoulder_roll_joint: -0.35,
  left_elbow_joint: 0.9,
  right_elbow_joint: 0.9,
  left_hip_pitch_joint: -0.2,
  right_hip_pitch_joint: -0.2,
  left_knee_joint: 0.4,
  right_knee_joint: 0.4,
  left_ankle_pitch_joint: -0.2,
  right_ankle_pitch_joint: -0.2,
  left_hand_thumb_2_joint: 0.3,
  right_hand_thumb_2_joint: -0.3,
  left_hand_index_0_joint: -0.4,
  left_hand_middle_0_joint: -0.4,
  right_hand_index_0_joint: 0.4,
  right_hand_middle_0_joint: 0.4,
};
const X = [];
bodies.forEach((b, i) => {
  const local = b.axis ? mul(quatMat(b.quat), axisMat(b.axis, POSE[b.joint] ?? 0)) : quatMat(b.quat);
  X[i] =
    b.parent < 0
      ? { R: local, t: b.pos }
      : { R: mul(X[b.parent].R, local), t: add(app(X[b.parent].R, b.pos), X[b.parent].t) };
});
const depth = i => (bodies[i].parent < 0 ? 0 : 1 + depth(bodies[i].parent));
const hops = (a, b) => {
  let n = 0;
  while (a !== b) {
    if (depth(a) >= depth(b)) a = bodies[a].parent;
    else b = bodies[b].parent;
    n++;
  }
  return n;
};
for (const p of parts) {
  p.w = new Float32Array(p.pos.length);
  p.wn = new Float32Array(p.nrm.length);
  for (let i = 0; i < p.pos.length; i += 3) {
    p.w.set(add(app(X[p.body].R, p.pos.subarray(i, i + 3)), X[p.body].t), i);
    p.wn.set(app(X[p.body].R, p.nrm.subarray(i, i + 3)), i);
  }
}
bodies.forEach((_, bi) => {
  const mine = parts.filter(p => p.body === bi);
  const near = parts.filter(p => hops(p.body, bi) <= 2);
  const tri = new Float32Array(near.reduce((s, p) => s + p.idx.length * 3, 0));
  let o = 0;
  for (const p of near)
    for (const v of p.idx) {
      tri.set(p.w.subarray(v * 3, v * 3 + 3), o);
      o += 3;
    }
  const bvh = new BVH(tri);
  for (const p of mine) {
    p.ao = new Float32Array(p.pos.length / 3);
    for (let v = 0; v < p.ao.length; v++) {
      const nx = p.wn[v * 3];
      const ny = p.wn[v * 3 + 1];
      const nz = p.wn[v * 3 + 2];
      const s = nz >= 0 ? 1 : -1;
      const a = -1 / (s + nz);
      const c = nx * ny * a;
      const T = [1 + s * nx * nx * a, s * c, -s * nx];
      const B = [c, s + ny * ny * a, -ny];
      let occ = 0;
      const e = 4e-4;
      const x = p.w[v * 3] + nx * e;
      const y = p.w[v * 3 + 1] + ny * e;
      const z = p.w[v * 3 + 2] + nz * e;
      for (const d of COS) {
        const dx = T[0] * d[0] + B[0] * d[1] + nx * d[2];
        const dy = T[1] * d[0] + B[1] * d[1] + ny * d[2];
        const dz = T[2] * d[0] + B[2] * d[1] + nz * d[2];
        const t = bvh.cast(x, y, z, dx, dy, dz, AO_DIST, false);
        if (t < AO_DIST) {
          const f = 1 - t / AO_DIST;
          occ += f * f * (3 - 2 * f) * 0.35 + f * 0.65;
        }
      }
      p.ao[v] = 1 - occ / COS.length;
    }
  }
});

// ---------- merge, order for the GPU cache, quantise, pack ----------

const nv = parts.reduce((s, p) => s + p.pos.length / 3, 0);
const ni = parts.reduce((s, p) => s + p.idx.length, 0);
const SCALE = 0.6; // link-local coordinates fit in +-0.6 m, so one step is 0.018 mm
const Q = {
  px: new Int32Array(nv),
  py: new Int32Array(nv),
  pz: new Int32Array(nv),
  nu: new Int32Array(nv),
  nv: new Int32Array(nv),
  fu: new Int32Array(nv),
  fv: new Int32Array(nv),
  ao: new Int32Array(nv),
  id: new Int32Array(nv),
};
const index = new Uint32Array(ni);
let vo = 0;
let io = 0;
for (const p of parts) {
  const idx = Uint32Array.from(p.idx);
  const [remap, used] = MeshoptEncoder.reorderMesh(idx, true, true);
  for (let v = 0; v < remap.length; v++) {
    const d = vo + remap[v];
    if (remap[v] === 0xffffffff) continue;
    const q = k => Math.round((p.pos[v * 3 + k] / SCALE) * 32767);
    Q.px[d] = q(0);
    Q.py[d] = q(1);
    Q.pz[d] = q(2);
    let [x, y, z] = p.nrm.subarray(v * 3, v * 3 + 3);
    const l = Math.abs(x) + Math.abs(y) + Math.abs(z);
    x /= l;
    y /= l;
    if (z < 0) {
      const u = x;
      x = (1 - Math.abs(y)) * (u >= 0 ? 1 : -1);
      y = (1 - Math.abs(u)) * (y >= 0 ? 1 : -1);
    }
    Q.nu[d] = Math.round(x * 127);
    Q.nv[d] = Math.round(y * 127);
    if (p.fine) {
      // reflections in the visor need more than 8 bits: the rest goes into a second pair of bytes
      Q.fu[d] = Math.round((x * 127 - Q.nu[d]) * 127);
      Q.fv[d] = Math.round((y * 127 - Q.nv[d]) * 127);
    }
    Q.ao[d] = Math.round(p.ao[v] * 255);
    Q.id[d] = p.body | (p.mat << 6);
  }
  for (let i = 0; i < idx.length; i++) index[io + i] = idx[i] + vo;
  vo += used;
  io += idx.length;
}

const zig = d => (d << 1) ^ (d >> 31);
const delta16 = a => {
  const lo = Buffer.alloc(vo);
  const hi = Buffer.alloc(vo);
  let p = 0;
  for (let i = 0; i < vo; i++) {
    const d = ((a[i] - p) << 16) >> 16;
    p = a[i];
    const z = zig(d) & 0xffff;
    lo[i] = z & 255;
    hi[i] = z >> 8;
  }
  return [lo, hi];
};
const delta8 = a => {
  const o = Buffer.alloc(vo);
  let p = 0;
  for (let i = 0; i < vo; i++) {
    o[i] = (a[i] - p) & 255;
    p = a[i];
  }
  return [o];
};
// Indices: distance below the highest index seen so far ("high-water mark" coding), split into two bytes + escape
const hw = () => {
  const lo = Buffer.alloc(io);
  const hi = Buffer.alloc(io);
  let top = 0;
  for (let i = 0; i < io; i++) {
    const c = top - index[i];
    if (c < 0 || c > 65535) throw Error('index range');
    lo[i] = c & 255;
    hi[i] = c >> 8;
    if (c === 0) top++;
  }
  return [lo, hi];
};

const header = Buffer.from(
  JSON.stringify({
    v: vo,
    i: io,
    scale: SCALE,
    bodies: bodies.map(b => ({
      n: b.name,
      p: b.parent,
      pos: b.pos,
      quat: b.quat,
      axis: b.axis,
      range: b.range,
      m: b.mass,
      com: b.com,
      ...(b.feet.length ? { feet: b.feet } : {}),
    })),
  })
);
const len = Buffer.alloc(4);
len.writeUInt32LE(header.length);
const raw = Buffer.concat([
  len,
  header,
  ...delta16(Q.px),
  ...delta16(Q.py),
  ...delta16(Q.pz),
  ...delta8(Q.nu),
  ...delta8(Q.nv),
  ...delta8(Q.fu),
  ...delta8(Q.fv),
  ...delta8(Q.ao),
  ...delta8(Q.id),
  ...hw(),
]);
const gz = zlib.gzipSync(raw, { level: 9 });
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, gz);
console.log(
  `\n${srcTris} -> ${io / 3} triangles, ${vo} vertices, ${(raw.length / 1024).toFixed(0)} KB raw, ${(gz.length / 1024).toFixed(0)} KB on disk, ${((Date.now() - t0) / 1000).toFixed(1)} s`
);
