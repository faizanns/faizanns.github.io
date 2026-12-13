// Small helpers shared by the scenes. Vectors are plain arrays.

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = t => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};

export const unit = a => {
  const l = Math.hypot(...a) || 1;
  return a.map(x => x / l);
};
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const distance = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));

// Moves the state s = { p, v } towards a goal like a critically damped spring with rate w
export function spring(s, goal, w, dt) {
  const e = Math.exp(-w * dt);
  for (let k = 0; k < goal.length; k++) {
    const d = s.p[k] - goal[k];
    const t = (s.v[k] + w * d) * dt;
    s.v[k] = (s.v[k] - w * t) * e;
    s.p[k] = goal[k] + (d + t) * e;
  }
  return s;
}

// Turn the unit vector a towards the unit vector b, by at most `max` radians
export function turn(a, b, max) {
  let axis = cross(a, b);
  let s = Math.hypot(...axis);
  const angle = Math.atan2(s, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
  if (angle <= max) return b;
  if (s < 1e-3) {
    axis = cross(a, Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]);
    s = Math.hypot(...axis);
  } // opposite directions: any way round will do
  const side = cross(axis, a);
  return unit(a.map((x, i) => x * Math.cos(max) + (side[i] / s) * Math.sin(max)));
}
