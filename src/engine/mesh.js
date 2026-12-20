// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
/**
 * Triangle meshes of a specimen, for 3D printing and CAD.
 *
 * Marching tetrahedra on a regular grid: each cube is cut into the same six tetrahedra around its
 * main diagonal, so neighbouring cubes agree on every shared face and the surface is closed and
 * manifold by construction. Grid values are never exactly zero, and cut points keep clear of the grid
 * corners, so no triangle collapses.
 */
import { sdBlock, strandP, uniforms } from './analysis.js';
import { js } from './evaluate.js';
import { clamp } from './rng.js';

/** Closest a surface vertex gets to a grid corner, as a fraction of the edge. Avoids slivers. */
const EDGE_MARGIN = 0.1;

/** Half-extent of each block shape (sphere, cube, drum) in units of the block size; see sdBlock. */
const BLOCK_EXTENT = [1, 0.82, 0.86];

/**
 * The shader's field() in JS, rounding included: negative inside, positive outside.
 * fieldFn() in analysis.js drops the block's rounded edge and has no value outside the block, so it
 * cannot place a surface there. `m` is the morph offset.
 */
export function surfaceFn(g) {
  const U = uniforms(g),
    F = js(g.t);
  const [iso, thk, mode, bands, bound, bs, fade] = U;
  const mean = U[24],
    ns = U[25],
    grad = U[26],
    strands = U[30] > 0.5;
  return (x, y, z, m = 0) => {
    const b = sdBlock(x, y, z, bound, bs);
    if (b > 0.12) return b;
    const rr = clamp(1 + b / (0.6 * bs), 0, 1);
    const n = (F(x, y, z, m) - mean) * ns - fade * 0.8 * rr * rr;
    let d;
    if (strands) {
      const q = strandP(x, y, z);
      const n2 = (F(q[0], q[1], q[2], m) - mean) * ns;
      d = (Math.hypot(n - iso, n2 - iso) - thk * 1.5) / (grad * 1.42);
    } else if (mode === 0) d = (iso - n) / grad;
    else if (mode === 1) d = (Math.abs(n - iso) - thk) / grad;
    else {
      const k = bands * 2 * Math.PI;
      d = (Math.abs(Math.sin((n - iso) * k)) - thk * 4) / (grad * k);
    }
    const h = clamp(0.5 + (0.5 * (d - b)) / 0.03, 0, 1);
    return b + (d - b) * h + 0.03 * h * (1 - h);
  };
}

const parity = (p) => {
  let s = 1;
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[i] > p[j]) s = -s;
  return s;
};

/**
 * CASES[tet][mask] lists triangles for one tetrahedron: three [inside corner, outside corner] edges
 * each, counter-clockwise seen from outside. Corners are cube corners with bit 1 = x, 2 = y, 4 = z;
 * bit i of mask is set when the tetrahedron's corner i is inside.
 */
const CASES = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
].map((axes) => {
  const a = 1 << axes[0],
    corner = [0, a, a | (1 << axes[1]), 7];
  const orient = parity(axes);
  const masks = [];
  for (let mask = 0; mask < 16; mask++) {
    const inside = [0, 1, 2, 3].filter((i) => mask & (1 << i));
    const outside = [0, 1, 2, 3].filter((i) => !(mask & (1 << i)));
    const e = (i, o) => [corner[i], corner[o]];
    let tris = [],
      sign = orient;
    if (inside.length === 1) {
      const [i] = inside;
      tris = [outside.map((o) => e(i, o))];
      sign *= parity([i, ...outside]);
    } else if (inside.length === 3) {
      const [o] = outside;
      tris = [inside.map((i) => e(i, o))];
      sign *= -parity([o, ...inside]);
    } else if (inside.length === 2) {
      const [i, j] = inside,
        [o, p] = outside;
      tris = [
        [e(i, o), e(i, p), e(j, p)],
        [e(i, o), e(j, p), e(j, o)],
      ];
      sign *= parity([i, j, o, p]);
    }
    masks.push(sign > 0 ? tris : tris.map(([p, q, r]) => [p, r, q]));
  }
  return { corner, masks };
});

/**
 * Build the mesh a slab at a time. Yields progress (0..1) so a page can stay responsive, and returns
 * { positions, triangles, piece, pieces }:
 * - positions: x, y, z per vertex, in sculpture coordinates (y up);
 * - triangles: three vertex indices each, counter-clockwise from outside;
 * - piece: for each triangle, the index into `pieces` of the solid it bounds;
 * - pieces: { volume, triangles, hollows } per separate solid, largest first. `hollows` counts
 *   sealed voids inside it.
 */
export function* meshSteps(g, { cells = 64, morph = 0 } = {}) {
  const U = uniforms(g),
    f = surfaceFn(g);
  const half = U[5] * BLOCK_EXTENT[U[4]] * 1.04;
  const M = cells + 1,
    L2 = M * M,
    h = (2 * half) / cells;
  const val = new Float64Array(L2 * M);
  for (let k = 0, a = 0; k < M; k++) {
    for (let j = 0; j < M; j++)
      for (let i = 0; i < M; i++, a++) {
        const v = f(i * h - half, j * h - half, k * h - half, morph);
        val[a] = Number.isFinite(v) ? v || 1e-12 : 1;
      }
    yield (0.8 * (k + 1)) / M;
  }

  // Connected regions of same-signed grid points, along the same edges the tetrahedra use.
  const root = new Int32Array(L2 * M).map((_, a) => a);
  const find = (a) => {
    while (root[a] !== a) {
      root[a] = root[root[a]];
      a = root[a];
    }
    return a;
  };
  const offset = (c) => (c & 1) + ((c >> 1) & 1) * M + ((c >> 2) & 1) * L2;
  const OFF = [0, 1, 2, 3, 4, 5, 6, 7].map(offset);

  const pos = [],
    tri = [],
    inAt = [],
    outAt = [];
  // Vertex ids for edges that start in this layer and the next: 7 directions per grid point.
  let here = new Int32Array(L2 * 7).fill(-1),
    next = new Int32Array(L2 * 7).fill(-1);
  for (let k = 0; k < M; k++) {
    for (let j = 0; j < M; j++)
      for (let i = 0; i < M; i++) {
        const base = i + j * M + k * L2;
        const room = (i < cells ? 1 : 0) | (j < cells ? 2 : 0) | (k < cells ? 4 : 0);
        const inside = val[base] < 0;
        for (let d = 1; d < 8; d++) {
          if ((d & room) !== d || val[base + OFF[d]] < 0 !== inside) continue;
          const p = find(base),
            q = find(base + OFF[d]);
          if (p !== q) root[p] = q;
        }
        if (room !== 7) continue;
        let cube = 0;
        for (let c = 0; c < 8; c++) if (val[base + OFF[c]] < 0) cube |= 1 << c;
        if (cube === 0 || cube === 255) continue;
        const vertex = ([ci, co]) => {
          const lo = ci & co,
            hi = ci | co;
          const layer = lo & 4 ? next : here;
          const slot = (i + (lo & 1) + (j + ((lo >> 1) & 1)) * M) * 7 + (hi ^ lo) - 1;
          if (layer[slot] < 0) {
            const vl = val[base + OFF[lo]],
              vh = val[base + OFF[hi]];
            const t = clamp(vl / (vl - vh), EDGE_MARGIN, 1 - EDGE_MARGIN);
            const at = (n, bit) =>
              (n + ((lo >> bit) & 1) + t * (((hi ^ lo) >> bit) & 1)) * h - half;
            layer[slot] = pos.length / 3;
            pos.push(at(i, 0), at(j, 1), at(k, 2));
          }
          return layer[slot];
        };
        for (const { corner, masks } of CASES) {
          let mask = 0;
          for (let c = 0; c < 4; c++) if (cube & (1 << corner[c])) mask |= 1 << c;
          for (const [p, q, r] of masks[mask]) {
            tri.push(vertex(p), vertex(q), vertex(r));
            inAt.push(base + OFF[p[0]]);
            outAt.push(base + OFF[p[1]]);
          }
        }
      }
    [here, next] = [next, here];
    next.fill(-1);
    yield 0.8 + (0.2 * (k + 1)) / M;
  }

  // One piece per inside region. The grid's first corner is always outside the block.
  const open = find(0),
    byRoot = new Map();
  for (let t = 0; t < inAt.length; t++) {
    const r = find(inAt[t]),
      void_ = find(outAt[t]);
    let p = byRoot.get(r);
    if (!p) {
      p = { volume: 0, triangles: 0, voids: new Set() };
      byRoot.set(r, p);
    }
    const [a, b, c] = [tri[3 * t] * 3, tri[3 * t + 1] * 3, tri[3 * t + 2] * 3];
    p.volume +=
      (pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) +
        pos[a + 1] * (pos[b + 2] * pos[c] - pos[b] * pos[c + 2]) +
        pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c])) /
      6;
    p.triangles++;
    if (void_ !== open) p.voids.add(void_);
  }
  const order = [...byRoot].sort((p, q) => q[1].volume - p[1].volume);
  const index = new Map(order.map(([r], i) => [r, i]));
  return {
    positions: Float64Array.from(pos),
    triangles: Uint32Array.from(tri),
    piece: Int32Array.from(inAt, (a) => index.get(find(a))),
    pieces: order.map(([, p]) => ({
      volume: p.volume,
      triangles: p.triangles,
      hollows: p.voids.size,
    })),
  };
}

/** meshSteps() without the pauses. */
export function buildMesh(g, opts) {
  const steps = meshSteps(g, opts);
  let s = steps.next();
  while (!s.done) s = steps.next();
  return s.value;
}

/**
 * A model ready to write: the largest piece (or all of them), z up, standing on z = 0, centred, with
 * its longest side `size` long. Returns { positions, triangles, dims } or null for an empty mesh.
 */
export function modelFrom(mesh, { size = 100, all = false } = {}) {
  const map = new Map(),
    src = [],
    tris = [];
  for (let t = 0; t < mesh.piece.length; t++) {
    if (!all && mesh.piece[t] !== 0) continue;
    for (let c = 0; c < 3; c++) {
      const v = mesh.triangles[3 * t + c];
      let id = map.get(v);
      if (id === undefined) {
        id = src.length;
        map.set(v, id);
        src.push(v);
      }
      tris.push(id);
    }
  }
  if (!tris.length) return null;
  const out = new Float64Array(src.length * 3);
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  src.forEach((v, i) => {
    const p = mesh.positions;
    // Rotate y up to z up. A rotation, so triangles keep their orientation.
    const q = [p[3 * v], -p[3 * v + 2], p[3 * v + 1]];
    for (let d = 0; d < 3; d++) {
      out[3 * i + d] = q[d];
      lo[d] = Math.min(lo[d], q[d]);
      hi[d] = Math.max(hi[d], q[d]);
    }
  });
  const k = size / Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const from = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]];
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - from[i % 3]) * k;
  return {
    positions: out,
    triangles: Uint32Array.from(tris),
    dims: [0, 1, 2].map((d) => (hi[d] - lo[d]) * k),
  };
}

/** Binary STL. The format has no units; slicers read millimetres. */
export function toSTL({ positions: p, triangles: t }, title = '') {
  const n = t.length / 3;
  const buf = new ArrayBuffer(84 + 50 * n),
    view = new DataView(buf);
  // Readers take a file that starts with "solid" for a text STL, so never start with the title.
  const head = `Consculpta ${title}`.slice(0, 80);
  for (let i = 0; i < head.length; i++) view.setUint8(i, head.charCodeAt(i) & 0x7f);
  view.setUint32(80, n, true);
  for (let i = 0, at = 84; i < n; i++, at += 50) {
    const [a, b, c] = [t[3 * i] * 3, t[3 * i + 1] * 3, t[3 * i + 2] * 3];
    const u = [0, 1, 2].map((d) => p[b + d] - p[a + d]),
      v = [0, 1, 2].map((d) => p[c + d] - p[a + d]);
    const w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...w) || 1;
    for (let d = 0; d < 3; d++) {
      view.setFloat32(at + 4 * d, w[d] / len, true);
      view.setFloat32(at + 12 + 4 * d, p[a + d], true);
      view.setFloat32(at + 24 + 4 * d, p[b + d], true);
      view.setFloat32(at + 36 + 4 * d, p[c + d], true);
    }
  }
  return new Uint8Array(buf);
}

/** Wavefront OBJ text. `notes` become comment lines at the top. */
export function toOBJ({ positions: p, triangles: t }, notes = []) {
  const lines = notes.map((s) => `# ${String(s).replace(/\s+/g, ' ')}`);
  for (let i = 0; i < p.length; i += 3)
    lines.push(`v ${p[i].toFixed(5)} ${p[i + 1].toFixed(5)} ${p[i + 2].toFixed(5)}`);
  for (let i = 0; i < t.length; i += 3) lines.push(`f ${t[i] + 1} ${t[i + 1] + 1} ${t[i + 2] + 1}`);
  return `${lines.join('\n')}\n`;
}
