// SPDX-License-Identifier: Apache-2.0
import { beforeEach, describe, expect, it } from 'vitest';
import * as E from '../../../src/engine/index.js';

/** Scalars by index: 0 iso, 2 surface, 4 block, 6 edge fade, 24 strands. */
function specimen(formula, v = {}) {
  const g = E.defaultSpecimenGenome();
  g.t = E.parse(formula);
  Object.assign(g.v, { 0: 0.5, 2: 0, 4: 0, 6: 0, 24: E.STRANDS_OFF, ...v });
  return g;
}

/** Every directed edge appears once and its reverse appears once: closed, manifold, consistent. */
function openEdges(triangles) {
  const seen = new Set();
  let bad = 0;
  for (let i = 0; i < triangles.length; i += 3)
    for (let c = 0; c < 3; c++) {
      const key = `${triangles[i + c]},${triangles[i + ((c + 1) % 3)]}`;
      if (seen.has(key)) bad++;
      seen.add(key);
    }
  for (const key of seen) if (!seen.has(key.split(',').reverse().join(','))) bad++;
  return bad;
}

function volume({ positions: p, triangles: t }) {
  let v = 0;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3];
    v +=
      p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) +
      p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) +
      p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

/** Radius at which a formula of r alone crosses the iso level. */
function radiusWhere(g, lo, hi) {
  const f = E.surfaceFn(g),
    s = f(lo, 0, 0) < 0;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (f(m, 0, 0) < 0 === s) lo = m;
    else hi = m;
  }
  return lo;
}

describe('mesh export', () => {
  beforeEach(() => E.setRandom(E.mulberry32(7)));

  it('agrees with fieldFn about what is inside, away from the rounded block edge', () => {
    const r = E.mulberry32(3);
    for (let i = 0; i < 12; i++) {
      const g = E.randomGenome(),
        margin = E.fieldFn(g),
        f = E.surfaceFn(g);
      const bound = E.val(g.v, 4),
        bs = E.val(g.v, 5);
      for (let n = 0; n < 200; n++) {
        const p = [r(), r(), r()].map((u) => (2 * u - 1) * bs);
        if (E.sdBlock(...p, bound, bs) > -0.05 || Math.abs(margin(...p)) < 1e-9) continue;
        // The blend with the block can only take material away, and only close to its edge.
        if (f(...p) < 0) expect(margin(...p)).toBeGreaterThan(0);
        else if (E.sdBlock(...p, bound, bs) < -0.06) expect(margin(...p)).toBeLessThan(1e-9);
      }
    }
  });

  it('meshes a ball with the right volume, as one closed piece', () => {
    const g = specimen('sub(0.6, r)');
    const R = radiusWhere(g, 0.05, 0.95);
    const mesh = E.buildMesh(g, { cells: 48 });
    expect(openEdges(mesh.triangles)).toBe(0);
    expect(mesh.pieces).toHaveLength(1);
    expect(mesh.pieces[0].hollows).toBe(0);
    expect(mesh.pieces[0].volume / ((4 / 3) * Math.PI * R ** 3)).toBeCloseTo(1, 1.9);
    expect(volume(mesh)).toBeCloseTo(mesh.pieces[0].volume, 10);
  });

  it('is closed for solids, shells, contours, strands and every block shape', () => {
    for (const [mode, strands] of [
      [0, 0],
      [1, 0],
      [2, 0],
      [0, 1],
    ])
      for (const block of [0, 1, 2]) {
        const g = E.defaultSpecimenGenome();
        g.v[2] = (mode + 0.5) / 3;
        g.v[4] = (block + 0.5) / 3;
        g.v[24] = strands ? E.STRANDS_ON : E.STRANDS_OFF;
        const mesh = E.buildMesh(g, { cells: 24 });
        expect(mesh.triangles.length).toBeGreaterThan(0);
        expect(openEdges(mesh.triangles)).toBe(0);
        for (const p of mesh.pieces) expect(p.volume).toBeGreaterThan(0);
      }
  });

  it('is closed for bred specimens, and the largest piece is closed on its own', () => {
    for (let i = 0; i < 15; i++) {
      const mesh = E.buildMesh(E.randomGenome(), { cells: 24 });
      expect(openEdges(mesh.triangles)).toBe(0);
      const main = E.modelFrom(mesh);
      if (main) expect(openEdges(main.triangles)).toBe(0);
    }
  });

  it('keeps sealed hollows with their piece and counts them', () => {
    // Solid where |r - 0.5| is small: a ball with a ball-shaped void.
    const mesh = E.buildMesh(specimen('neg(abs(sub(r, 0.5)))', { 0: 0.6 }), { cells: 40 });
    expect(mesh.pieces).toHaveLength(1);
    expect(mesh.pieces[0].hollows).toBe(1);
    expect(E.modelFrom(mesh).triangles).toHaveLength(mesh.triangles.length);
  });

  it('separates loose pieces, largest first, and drops them unless asked', () => {
    // Two lobes along x, the one at positive x larger.
    const mesh = E.buildMesh(specimen('sub(add(abs(x), scale(0.12, x)), 0.5)', { 0: 0.5 }), {
      cells: 40,
    });
    expect(mesh.pieces).toHaveLength(2);
    expect(mesh.pieces[0].volume).toBeGreaterThan(mesh.pieces[1].volume);
    const main = E.modelFrom(mesh),
      all = E.modelFrom(mesh, { all: true });
    expect(main.triangles.length / 3).toBe(mesh.pieces[0].triangles);
    expect(all.triangles.length).toBe(mesh.triangles.length);
    expect(main.positions.length).toBeLessThan(all.positions.length);
  });

  it('scales the longest side, stands on z = 0 and turns y up into z up', () => {
    // Solid in the upper half (y > 0) only, so the model is about half as tall as it is wide.
    const model = E.modelFrom(E.buildMesh(specimen('y', { 0: 0.5 }), { cells: 32 }), { size: 80 });
    expect(Math.max(...model.dims)).toBeCloseTo(80, 9);
    expect(model.dims[2]).toBeLessThan(0.7 * model.dims[0]);
    let low = Infinity;
    for (let i = 2; i < model.positions.length; i += 3) low = Math.min(low, model.positions[i]);
    expect(low).toBeCloseTo(0, 9);
    expect(volume(model)).toBeGreaterThan(0);
  });

  it('follows the morph offset', () => {
    const g = E.defaultSpecimenGenome();
    const a = E.buildMesh(g, { cells: 24 }),
      b = E.buildMesh(g, { cells: 24, morph: 0.5 });
    expect(b.pieces[0].volume).not.toBeCloseTo(a.pieces[0].volume, 4);
  });

  it('reports rising progress and treats undefined field values as outside', () => {
    const steps = E.meshSteps(specimen('sub(0.6, r)'), { cells: 12 });
    let last = 0;
    for (const p of steps) {
      expect(p).toBeGreaterThan(last);
      last = p;
    }
    expect(last).toBeCloseTo(1, 12);
    const g = specimen('sub(0.6, r)');
    g.t = { op: 'num', v: Number.NaN };
    expect(E.modelFrom(E.buildMesh(g, { cells: 8 }))).toBeNull();
  });

  it('writes binary STL that reads back with outward normals', () => {
    const model = E.modelFrom(E.buildMesh(specimen('sub(0.6, r)'), { cells: 16 }), { size: 50 });
    const bytes = E.toSTL(model, 'solid test é'),
      view = new DataView(bytes.buffer);
    const n = view.getUint32(80, true);
    expect(n).toBe(model.triangles.length / 3);
    expect(bytes).toHaveLength(84 + 50 * n);
    expect(new TextDecoder().decode(bytes.slice(0, 16))).toBe('Consculpta solid');
    for (let i = 0; i < n; i += 37) {
      const at = 84 + 50 * i,
        f = (k) => view.getFloat32(at + 4 * k, true);
      expect(Math.hypot(f(0), f(1), f(2))).toBeCloseTo(1, 5);
      // The ball is centred on (0, 0, 25).
      expect(f(0) * f(3) + f(1) * f(4) + f(2) * (f(5) - 25)).toBeGreaterThan(0);
    }
  });

  it('writes OBJ with one-based faces and single-line notes', () => {
    const model = E.modelFrom(E.buildMesh(specimen('sub(0.6, r)'), { cells: 12 }));
    const lines = E.toOBJ(model, ['one\ntwo', 'nsb3.x']).trimEnd().split('\n');
    expect(lines.slice(0, 2)).toEqual(['# one two', '# nsb3.x']);
    expect(lines.filter((l) => l.startsWith('v '))).toHaveLength(model.positions.length / 3);
    const faces = lines
      .filter((l) => l.startsWith('f '))
      .map((l) => l.slice(2).split(' ').map(Number));
    expect(faces).toHaveLength(model.triangles.length / 3);
    expect(Math.min(...faces.flat())).toBe(1);
    expect(Math.max(...faces.flat())).toBe(model.positions.length / 3);
    expect(E.toOBJ(model).startsWith('v ')).toBe(true);
  });
});
