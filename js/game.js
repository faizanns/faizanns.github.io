// The game: carry the cube into the ring before the time is up. The robot has to hold the cube while it is in the ring,
// and its hand only closes around a cube that does not run away from it.

import { clamp, mix } from './math.js';

export const SECONDS = 45;
const AHEAD = 0.36; // the rings stand in the plane the cube moves in
export const RADIUS = 0.085; // of a ring, in metres
const STAY = 0.35; // seconds the cube has to be held inside
const DRIFT = 5; // from this many points on, the rings move

export class Game {
  // `free(u, v, r)` says whether a ring at this place on the canvas would be clear of the text
  constructor(scene, free = () => true, random = Math.random) {
    Object.assign(this, { scene, free, random, on: false, score: 0, left: SECONDS, fill: 0, ring: null });
  }

  start() {
    Object.assign(this, { on: true, score: 0, left: SECONDS, fill: 0, ring: null, last: this.scene.time });
    this.next();
  }

  stop() {
    this.on = false;
    this.ring = null;
  }

  // Where a ring is on the canvas: the middle and the radius, as fractions of the width and the height
  place(y, z) {
    const { cam } = this.scene;
    const [u, v] = cam.project([AHEAD, y, z]);
    return { u, v, r: Math.abs(cam.project([AHEAD, y, z + RADIUS])[1] - v) };
  }

  // A new ring, not too close to the cube and not behind any text
  next() {
    const { scene, random } = this;
    const far = scene.range + 0.33;
    const [, y0, z0] = scene.last;
    let best = null;
    for (let i = 0; i < 60; i++) {
      const y = mix(-far, far, random());
      const z = mix(0.4, 1.4, random());
      const d = Math.hypot(y - y0, z - z0);
      const { u, v, r } = this.place(y, z);
      if (!this.free(u, v, r)) continue;
      if (!best || (best.d < 0.4 && d > best.d)) best = { y, z, d };
      if (best.d >= 0.4) break;
    }
    const { y, z } = best ?? { y: y0 > 0 ? -0.3 : 0.3, z: 1.1 };
    this.ring = { y, z, born: scene.time, phase: random() * 6.28 };
    this.fill = 0;
  }

  // Call once per frame. Returns 'point' or 'end' when that happened.
  step() {
    const { scene } = this;
    const dt = scene.time - this.last;
    this.last = scene.time;
    if (!this.on) return null;
    scene.away = 0; // the cube stays where the player left it
    this.left = Math.max(0, this.left - dt);
    if (!this.left) {
      this.stop();
      return 'end';
    }
    const { ring } = this;
    const t = scene.time - ring.born;
    const sway = this.score >= DRIFT && !scene.calm ? 0.09 * Math.sin(1.1 * t) : 0;
    Object.assign(ring, this.place(ring.y + sway * Math.cos(ring.phase), ring.z + sway * Math.sin(ring.phase)));
    // Compare on screen, because the cube may come a little closer to the robot than the ring
    const { clientWidth: w, clientHeight: h } = scene.R.canvas;
    const [u, v] = scene.cam.project(scene.box.p);
    this.inside = Math.hypot((u - ring.u) * w, (v - ring.v) * h) < ring.r * h * 0.8;
    this.fill = clamp(this.fill + (this.inside && scene.stats.held ? dt : -dt) / STAY, 0, 1);
    if (this.fill < 1) return null;
    this.score++;
    this.next();
    return 'point';
  }
}
