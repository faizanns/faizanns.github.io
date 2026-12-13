// A small WebGL2 renderer for one robot and a few props. No dependencies.
// The canvas stays transparent: the floor only contributes shadow, so the page itself is the studio backdrop.

import { unit, cross } from './math.js';
import { SURFACE_VS, SURFACE_FS, FLOOR_VS, FLOOR_FS, DEPTH_FS, LINE_VS, LINE_FS } from './shaders.js';

// ---------- matrices (column-major, as WebGL wants them) ----------

export const mat = {
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
        o[c * 4 + r] = s;
      }
    return o;
  },
  persp(fovy, aspect, n, f, sx = 0, sy = 0) {
    const t = 1 / Math.tan(fovy / 2);
    // prettier-ignore
    return new Float32Array([
      t / aspect, 0, 0, 0,
      0, t, 0, 0,
      sx, sy, (f + n) / (n - f), -1,
      0, 0, (2 * f * n) / (n - f), 0,
    ]);
  },
  ortho(h, n, f) {
    // prettier-ignore
    return new Float32Array([
      1 / h, 0, 0, 0,
      0, 1 / h, 0, 0,
      0, 0, 2 / (n - f), 0,
      0, 0, (f + n) / (n - f), 1,
    ]);
  },
  look(eye, at, up = [0, 0, 1]) {
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const z = unit(eye.map((x, i) => x - at[i]));
    const x = unit(cross(up, z));
    const y = cross(z, x);
    // prettier-ignore
    return new Float32Array([
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
    ]);
  },
};

// ---------- geometry for props, in the robot's vertex format ----------

function pack(pos, nrm, idx, slot) {
  const n = pos.length / 3;
  const scale = pos.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  const vertices = new ArrayBuffer(n * 12);
  const i16 = new Int16Array(vertices);
  const u8 = new Uint8Array(vertices);
  const i8 = new Int8Array(vertices);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) i16[i * 6 + k] = Math.round((pos[i * 3 + k] / scale) * 32767);
    let [x, y, z] = nrm.slice(i * 3, i * 3 + 3);
    const l = Math.abs(x) + Math.abs(y) + Math.abs(z);
    x /= l;
    y /= l;
    if (z < 0) {
      const q = x;
      x = (1 - Math.abs(y)) * (q >= 0 ? 1 : -1);
      y = (1 - Math.abs(q)) * (y >= 0 ? 1 : -1);
    }
    u8[i * 12 + 6] = 255;
    u8[i * 12 + 7] = slot;
    i8[i * 12 + 8] = Math.round(x * 127);
    i8[i * 12 + 9] = Math.round(y * 127);
  }
  return { vertices, indices: Uint32Array.from(idx), scale };
}

// Box with rounded edges: each face is a grid whose outer rings bend around the edge
export function roundedBox(hx, hy, hz, r, slot, steps = 4) {
  const pos = [];
  const nrm = [];
  const idx = [];
  const H = [hx, hy, hz];
  const g = [];
  for (let i = 0; i <= steps; i++) g.push([-1, Math.tan(((1 - i / steps) * Math.PI) / 4)]);
  for (let i = 0; i <= steps; i++) g.push([1, Math.tan(((i / steps) * Math.PI) / 4)]);
  for (let ax = 0; ax < 3; ax++) {
    for (const s of [1, -1]) {
      const u = (ax + 1) % 3;
      const v = (ax + 2) % 3;
      const start = pos.length / 3;
      const w = g.length;
      for (const [fa, ta] of g) {
        for (const [fb, tb] of g) {
          const n = [0, 0, 0];
          const p = [0, 0, 0];
          n[ax] = s;
          n[u] = fa * ta;
          n[v] = fb * tb;
          const l = Math.hypot(...n);
          for (let k = 0; k < 3; k++) n[k] /= l;
          p[ax] = s * (H[ax] - r);
          p[u] = fa * (H[u] - r);
          p[v] = fb * (H[v] - r);
          pos.push(p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r);
          nrm.push(...n);
        }
      }
      for (let i = 0; i < w - 1; i++)
        for (let j = 0; j < w - 1; j++) {
          const a = start + i * w + j;
          const b = a + w;
          idx.push(...(s > 0 ? [a, b, a + 1, a + 1, b, b + 1] : [a, a + 1, b, a + 1, b + 1, b]));
        }
    }
  }
  return pack(pos, nrm, idx, slot);
}

// Turned part: a profile of [radius, height] points swept around z, with flat shading between the points
export function turned(profile, slot, sides = 64) {
  const pos = [];
  const nrm = [];
  const idx = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [r0, z0] = profile[i];
    const [r1, z1] = profile[i + 1];
    const l = Math.hypot(r1 - r0, z1 - z0);
    const nr = (z1 - z0) / l;
    const nz = (r0 - r1) / l;
    const start = pos.length / 3;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * 2 * Math.PI;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pos.push(r0 * c, r0 * s, z0, r1 * c, r1 * s, z1);
      nrm.push(nr * c, nr * s, nz, nr * c, nr * s, nz);
    }
    for (let k = 0; k < sides; k++) {
      const a = start + k * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  return pack(pos, nrm, idx, slot);
}

// ---------- renderer ----------

const SHADOW = 2048; // shadow map size
const SLOTS = 52; // poses the shaders can hold: 44 robot links, the rest for props

export class Renderer {
  constructor(canvas, model, tags) {
    const gl = (this.gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: true, // emulated graphics crawl; the still image is better
    }));
    if (!gl) throw new Error('WebGL2 is not available');
    this.canvas = canvas;
    this.prog = {
      shade: this.program(SURFACE_VS, SURFACE_FS),
      depth: this.program(SURFACE_VS, DEPTH_FS),
      floor: this.program(FLOOR_VS, FLOOR_FS),
      line: this.program(LINE_VS, LINE_FS),
    };
    this.robot = this.mesh(model);
    this.links = new Float32Array(SLOTS * 12);
    this.skip = new Uint32Array(SLOTS);
    for (let i = 0; i < SLOTS; i++) {
      this.links[i * 12] = this.links[i * 12 + 5] = this.links[i * 12 + 10] = 1;
    }
    this.balls = new Float32Array(32 * 4);
    this.ballCount = 0;
    this.props = [];
    this.lines = [];
    this.sun = unit([0.62, -0.62, 0.95]);

    // shadow map, read through two samplers: one compares (filtering), one returns raw depth (blocker search)
    const tex = (this.shadowTex = gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    const samp = (f, cmp) => {
      const s = gl.createSampler();
      gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, f);
      gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, f);
      gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (cmp) {
        gl.samplerParameteri(s, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
        gl.samplerParameteri(s, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      }
      return s;
    };
    this.cmp = samp(gl.LINEAR, true);
    this.raw = samp(gl.NEAREST, false);
    this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // tag prints: one texture layer per tag
    const px = 20;
    const size = px * 10;
    const data = new Uint8Array(size * size * tags.length);
    tags.forEach((rows, l) => {
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++)
          data[(l * size + y) * size + x] = rows[(y / px) | 0][(x / px) | 0] === '#' ? 0 : 255;
    });
    this.tagTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tagTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.R8, size, size, tags.length, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, w, gl.CLAMP_TO_EDGE);
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    if (sharp) gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);

    // floor quad and line corners
    this.quad = gl.createVertexArray();
    gl.bindVertexArray(this.quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.lineVao = gl.createVertexArray();
    gl.bindVertexArray(this.lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.lineBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    [
      [1, 3, 0],
      [2, 3, 12],
      [3, 4, 24],
      [4, 2, 40],
    ].forEach(([l, n, o]) => {
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, n, gl.FLOAT, false, 48, o);
      gl.vertexAttribDivisor(l, 1);
    });
    gl.bindVertexArray(null);
  }

  program(vs, fs) {
    const { gl } = this;
    const p = gl.createProgram();
    for (const [t, s] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const h = gl.createShader(t);
      gl.shaderSource(h, s);
      gl.compileShader(h);
      gl.attachShader(p, h);
      p[t] = h;
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error(
        gl.getProgramInfoLog(p) + gl.getShaderInfoLog(p[gl.VERTEX_SHADER]) + gl.getShaderInfoLog(p[gl.FRAGMENT_SHADER])
      );
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }

  mesh({ vertices, indices, scale }) {
    const { gl } = this;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.SHORT, true, 12, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.UNSIGNED_BYTE, true, 12, 6);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribIPointer(2, 1, gl.UNSIGNED_BYTE, 12, 7);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.BYTE, true, 12, 8);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: indices.length, scale };
  }

  // Copy link poses (row-major R, t) into the uniform array: three vec4 rows per link
  pose(robot) {
    const L = this.links;
    const { R, t, n } = robot;
    for (let i = 0; i < n; i++) this.slot(i, R, i * 9, t, i * 3, L);
  }
  slot(i, R, r = 0, t, o = 0, L = this.links) {
    for (let k = 0; k < 3; k++) {
      L[i * 12 + k * 4] = R[r + k * 3];
      L[i * 12 + k * 4 + 1] = R[r + k * 3 + 1];
      L[i * 12 + k * 4 + 2] = R[r + k * 3 + 2];
      L[i * 12 + k * 4 + 3] = t[o + k];
    }
  }

  resize(maxRatio = 2) {
    const c = this.canvas;
    const d = Math.min(devicePixelRatio || 1, maxRatio);
    const w = Math.max(1, Math.round(c.clientWidth * d));
    const h = Math.max(1, Math.round(c.clientHeight * d));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    this.ratio = d;
  }

  // Shadow map and picture. `xray` turns the robot from solid (0) to glass (1); props with a `glass` colour always are.
  // `port` draws into a part of the canvas [x, y, w, h], `shadows: false` reuses the shadow map of the last call.
  draw(
    cam,
    {
      centre = [0, 0, 0],
      mid = 0.6,
      span = 1.55,
      xray = 0,
      floor = 1,
      floorSize = 1.9,
      lines = 1,
      port,
      shadows = true,
    } = {}
  ) {
    const { gl, prog, canvas } = this;
    const s = this.sun;
    const [px, py, pw, ph] = port ?? [0, 0, canvas.width, canvas.height];
    const sunVP = mat.mul(
      mat.ortho(span, 0.5, 6),
      mat.look([centre[0] + s[0] * 3, centre[1] + s[1] * 3, mid + s[2] * 3], [centre[0], centre[1], mid])
    );
    const shown = this.props.filter(p => !p.hidden);
    const solid = shown.filter(p => !p.glass);
    const glass = shown.filter(p => p.glass);
    const body = { mesh: this.robot, mat: -1 };
    const geometry = (pr, items) => {
      gl.uniform4fv(pr.u.uLink, this.links);
      if (pr.u.uSkip) gl.uniform1uiv(pr.u.uSkip, this.skip);
      for (const p of items) {
        gl.uniform1f(pr.u.uScale, p.mesh.scale);
        if (pr.u.uMat) gl.uniform1i(pr.u.uMat, p.mat);
        if (pr.u.uTint) {
          gl.uniform4fv(pr.u.uTint, p.tint ?? [1, 1, 1, 0.5]);
          gl.uniform1f(pr.u.uTagHalf, p.tagHalf ?? 1);
          gl.uniform1f(pr.u.uTagLayer, p.tag ?? -1);
        }
        gl.bindVertexArray(p.mesh.vao);
        gl.drawElements(gl.TRIANGLES, p.mesh.count, gl.UNSIGNED_INT, 0);
      }
    };

    // 1. depth as the key light sees it
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (shadows) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.viewport(0, 0, SHADOW, SHADOW);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.5, 2);
      gl.useProgram(prog.depth.p);
      gl.uniformMatrix4fv(prog.depth.u.uVP, false, sunVP);
      geometry(prog.depth, [body, ...solid.filter(p => !p.flat)]);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // 2. picture
    gl.viewport(px, py, pw, ph);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.bindSampler(0, this.cmp);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.bindSampler(1, this.raw);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tagTex);
    const light = pr => {
      gl.useProgram(pr.p);
      gl.uniformMatrix4fv(pr.u.uVP, false, cam.vp);
      gl.uniformMatrix4fv(pr.u.uSunVP, false, sunVP);
      gl.uniform3fv(pr.u.uSun, s);
      gl.uniform1i(pr.u.uShadow, 0);
      gl.uniform1i(pr.u.uDepth, 1);
      gl.uniform1f(pr.u.uTexel, 1 / SHADOW);
      gl.uniform1f(pr.u.uSpan, 5.5);
      gl.uniform1f(pr.u.uWide, 2 * span);
      gl.uniform4fv(pr.u.uBall, this.balls);
      gl.uniform1i(pr.u.uBalls, this.ballCount);
    };
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (floor > 0) {
      light(prog.floor);
      gl.uniform3f(prog.floor.u.uCentre, centre[0], centre[1], 0);
      gl.uniform1f(prog.floor.u.uSize, floorSize);
      gl.uniform1f(prog.floor.u.uDark, floor);
      gl.depthMask(false);
      gl.bindVertexArray(this.quad);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.depthMask(true);
    }
    const u = prog.shade.u;
    light(prog.shade);
    gl.uniform3fv(u.uEye, cam.eye);
    gl.uniform3f(u.uKey, centre[0] + s[0] * 2.5, centre[1] + s[1] * 2.5, mid + 0.15 + s[2] * 2.5);
    gl.uniform1i(u.uTags, 2);
    gl.uniform1f(u.uSide, s[1] > 0 ? -1 : 1);
    const paint = (items, colour, amount, fill) => {
      gl.uniform4f(u.uGlass, ...colour, amount);
      gl.uniform1f(u.uFill, fill);
      if (amount > 0) {
        gl.colorMask(false, false, false, false);
        geometry(prog.shade, items);
        gl.colorMask(true, true, true, true);
        gl.depthFunc(gl.EQUAL);
      } // keep only the front surface
      geometry(prog.shade, items);
      gl.depthFunc(gl.LEQUAL);
    };
    paint(solid, [0, 0, 0], 0, 0);
    paint([body], [0.7, 0.8, 0.9], xray, 0.07);
    if (glass.length) paint(glass, glass[0].glass, 1, glass[0].fill);

    // 3. lines on top
    for (const set of this.lines) {
      const opacity = lines * (set.opacity ?? 1);
      if (!set.count || opacity < 0.004) continue;
      if (set.front) gl.disable(gl.DEPTH_TEST);
      else gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.useProgram(prog.line.p);
      gl.uniformMatrix4fv(prog.line.u.uVP, false, cam.vp);
      gl.uniform2f(prog.line.u.uPx, pw / 2, ph / 2);
      gl.uniform1f(prog.line.u.uOpacity, opacity);
      gl.bindVertexArray(this.lineVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
      gl.bufferData(gl.ARRAY_BUFFER, set.data.subarray(0, set.count * 12), gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, set.count);
    }
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
  }
}

// A growable list of line segments: a, b, rgba, width in CSS pixels, dash length in CSS pixels (0 = solid)
export class Lines {
  constructor(max = 256, opts = {}) {
    this.data = new Float32Array(max * 12);
    this.count = 0;
    Object.assign(this, opts);
  }
  clear() {
    this.count = 0;
    return this;
  }
  add(a, b, col, width = 2, dash = 0, ratio = 1) {
    if ((this.count + 1) * 12 > this.data.length) return this;
    const o = this.count++ * 12;
    const d = this.data;
    d.set(a, o);
    d.set(b, o + 3);
    d[o + 6] = col[0];
    d[o + 7] = col[1];
    d[o + 8] = col[2];
    d[o + 9] = col[3] ?? 1;
    d[o + 10] = width * ratio;
    d[o + 11] = dash * ratio;
    return this;
  }
}

export function camera(eye, at, fovy, aspect, shiftX = 0, shiftY = 0) {
  const proj = mat.persp(fovy, aspect, 0.2, 14, shiftX, shiftY);
  const vp = mat.mul(proj, mat.look(eye, at));
  return {
    eye,
    vp,
    project(p) {
      const v = [0, 1, 3].map(r => vp[r] * p[0] + vp[4 + r] * p[1] + vp[8 + r] * p[2] + vp[12 + r]);
      return [(v[0] / v[2]) * 0.5 + 0.5, 0.5 - (v[1] / v[2]) * 0.5, v[2]];
    }, // 0..1 across the canvas, and depth
    ray(u, v) {
      // direction through canvas point (u, v)
      const f = unit(at.map((x, i) => x - eye[i]));
      const r = unit([f[1], -f[0], 0]);
      const up = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      const t = Math.tan(fovy / 2);
      const x = (u * 2 - 1 + shiftX) * t * aspect;
      const y = (1 - v * 2 + shiftY) * t;
      return unit(f.map((c, i) => c + r[i] * x + up[i] * y));
    },
  };
}
