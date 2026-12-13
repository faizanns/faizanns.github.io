// The published mesh of the G1's head has an open face. The real robot has a glossy black visor there, so this makes
// one: its outline is the seam around the face, its surface a smooth polynomial that meets the face along that seam.
// Metres, in the frame of the head mesh: x forward, y left, z up.

const MID = 0.44; // height of the middle of the face
const WIDE = 0.05; // half the width and height, to scale the polynomial
const TALL = 0.056;
const ROUND = 72; // corners of the outline
const RINGS = 7;
const STEP = 1e-4;

// depth(y, z) is the x of the first surface that a ray from the front meets, or -Infinity.
// Returns the pane as an indexed mesh with exact normals, and its rim as loose triangles.
export function visor(depth) {
  // Seam: from the edge of the head inwards there is a lip, a thin groove, and then the raised frame of the face
  const half = Array.from({ length: ROUND / 2 + 1 }, (_, i) => {
    const a = (i / ROUND) * 2 * Math.PI;
    const at = r => depth(r * Math.sin(a), MID + r * Math.cos(a));
    let r = 0.08;
    while (at(r) < 0.03) r -= STEP;
    for (let lip = at(r); lip - at(r) < 1.5e-4 || at(r - 4 * STEP) - at(r) < 0.0015; r -= STEP)
      lip = Math.max(lip, at(r));
    return { r: r - 2 * STEP, x: at(r - 0.002) };
  });
  const seam = Array.from({ length: ROUND }, (_, i) => half[Math.min(i, ROUND - i)]);
  const outline = seam.map(({ x }, i) => {
    const a = (i / ROUND) * 2 * Math.PI;
    const r = (seam[(i + ROUND - 1) % ROUND].r + 2 * seam[i].r + seam[(i + 1) % ROUND].r) / 4;
    return { r, x, y: r * Math.sin(a), z: MID + r * Math.cos(a) };
  });

  // Surface x(y, z): just above the frame at the seam, and slightly curved from brow to chin along the middle
  const terms = (y, z) => {
    const u = (y / WIDE) ** 2;
    const v = (z - MID) / TALL;
    return [1, v, v * v, v ** 3, u, u * v, u * v * v, u * u];
  };
  const brow = outline[0];
  const chin = outline[ROUND / 2];
  const rows = outline.map(p => [terms(p.y, p.z), p.x + 0.0013]);
  for (let k = 1; k < 10; k++) {
    const t = k / 10;
    const z = chin.z + (brow.z - chin.z) * t;
    rows.push([terms(0, z), chin.x + (brow.x - chin.x) * t + 0.001 + 0.012 * t * (1 - t)]);
  }
  const c = leastSquares(rows);
  const surface = (y, z) => terms(y, z).reduce((s, t, k) => s + t * c[k], 0);
  const normal = (y, z) => {
    const n = [1, -(surface(y + STEP, z) - surface(y - STEP, z)), -(surface(y, z + STEP) - surface(y, z - STEP))];
    n[1] /= 2 * STEP;
    n[2] /= 2 * STEP;
    const l = Math.hypot(...n);
    return n.map(x => x / l);
  };

  // Pane: rings of points around the middle
  const ring = (share, inset, back = 0) =>
    outline.map(({ r, y, z }) => {
      const k = (share * (r - inset)) / r;
      return [surface(y * k, MID + (z - MID) * k) - back, y * k, MID + (z - MID) * k];
    });
  const rings = Array.from({ length: RINGS }, (_, i) => ring((i + 1) / RINGS, 0.0008));
  const points = [[surface(0, MID), 0, MID], ...rings.flat()];
  const idx = [];
  for (let i = 0; i < ROUND; i++) {
    const j = (i + 1) % ROUND;
    idx.push(0, 1 + j, 1 + i);
    for (let a = 1; a < (RINGS - 1) * ROUND; a += ROUND)
      idx.push(a + i, a + j, a + ROUND + i, a + j, a + ROUND + j, a + ROUND + i);
  }

  // Rim: a bevel, then straight back into the groove
  const edges = [rings.at(-1), ring(1, 0, 0.0007), ring(1, 0, 0.005)];
  const rim = [];
  for (let i = 0; i < ROUND; i++) {
    const j = (i + 1) % ROUND;
    for (let k = 1; k < edges.length; k++) {
      const [a, b] = [edges[k - 1], edges[k]];
      rim.push(...a[i], ...a[j], ...b[i], ...a[j], ...b[j], ...b[i]);
    }
  }
  return {
    pane: {
      pos: Float32Array.from(points.flat()),
      nrm: Float32Array.from(points.flatMap(([, y, z]) => normal(y, z))),
      idx: Uint32Array.from(idx),
    },
    rim: Float32Array.from(rim),
  };
}

// Normal equations and Gaussian elimination
function leastSquares(rows) {
  const n = rows[0][0].length;
  const A = Array.from({ length: n }, () => new Float64Array(n + 1));
  for (const [t, x] of rows)
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) A[i][j] += t[i] * t[j];
      A[i][n] += t[i] * x;
    }
  for (let i = 0; i < n; i++) {
    const p = A.slice(i).reduce((best, row, k) => (Math.abs(row[i]) > Math.abs(A[best][i]) ? i + k : best), i);
    [A[i], A[p]] = [A[p], A[i]];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = A[r][i] / A[i][i];
      for (let k = i; k <= n; k++) A[r][k] -= f * A[i][k];
    }
  }
  return A.map((row, i) => row[n] / row[i]);
}
