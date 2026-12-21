// Measuring, enhancing, aligning and exporting. No DOM use, so it runs in Node tests too.
import { tidyTracks } from "./tracks.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ---------- shapes ----------
// A shape has a type (point, line, box, ellipse) and two corners a and b, as parts (u, v) of the layer from its top left.
export function cells({ type, a, b }, w, h) {
  const cx = u => clamp(Math.floor(u * w), 0, w - 1), cy = v => clamp(Math.floor(v * h), 0, h - 1);
  if (type === "point") return [cy(a.v) * w + cx(a.u)];
  if (type === "line") {
    const n = Math.max(1, Math.ceil(Math.hypot((b.u - a.u) * w, (b.v - a.v) * h)));
    return Array.from({ length: n + 1 }, (_, i) => cy(a.v + (b.v - a.v) * i / n) * w + cx(a.u + (b.u - a.u) * i / n));
  }
  const x0 = cx(Math.min(a.u, b.u)), x1 = cx(Math.max(a.u, b.u)), y0 = cy(Math.min(a.v, b.v)), y1 = cy(Math.max(a.v, b.v)), list = [];
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, rx = (x1 - x0 + 1) / 2, ry = (y1 - y0 + 1) / 2;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++)
    if (type === "box" || ((x - mx) / rx) ** 2 + ((y - my) / ry) ** 2 <= 1) list.push(y * w + x);
  return list;
}

// Lowest, highest and average over cells. Cells without a value are left out.
export function stats(list, get) {
  let min = Infinity, max = -Infinity, sum = 0, n = 0, atMin = -1, atMax = -1;
  for (const p of list) {
    const v = get(p);
    if (v !== v) continue;
    if (v < min) { min = v; atMin = p; }
    if (v > max) { max = v; atMax = p; }
    sum += v; n++;
  }
  return n ? { min, max, avg: sum / n, atMin, atMax, n } : { min: NaN, max: NaN, avg: NaN, atMin, atMax, n };
}

// Where a box or ellipse goes when it follows what is hot (or loud) in it: one shift [du, dv] per frame, zero at `start`.
// It looks a bit around itself and moves to the centre of the upper half of the values. Below `least` contrast it waits.
export function follow(shape, frames, start, w, h, least) {
  const size = { u: Math.abs(shape.b.u - shape.a.u), v: Math.abs(shape.b.v - shape.a.v) }, mid = { u: (shape.a.u + shape.b.u) / 2, v: (shape.a.v + shape.b.v) / 2 };
  const grow = { u: Math.max(size.u * 0.25, 2 / w), v: Math.max(size.v * 0.25, 2 / h) }, path = new Array(frames.length);
  const centre = (f, at) => {
    const list = cells({ type: "box", a: { u: at.u - size.u / 2 - grow.u, v: at.v - size.v / 2 - grow.v }, b: { u: at.u + size.u / 2 + grow.u, v: at.v + size.v / 2 + grow.v } }, w, h);
    const s = stats(list, p => f[p]);
    if (!(s.max - s.min >= least)) return at;
    const limit = (s.max + s.min) / 2;
    let sum = 0, x = 0, y = 0;
    for (const p of list) { const g = f[p] - limit; if (g > 0) { sum += g; x += g * (p % w + 0.5); y += g * (Math.floor(p / w) + 0.5); } }
    return { u: clamp(x / sum / w, size.u / 2, 1 - size.u / 2), v: clamp(y / sum / h, size.v / 2, 1 - size.v / 2) };
  };
  let home = mid;
  for (const step of [1, -1]) {
    let at = mid;
    for (let i = start; i >= 0 && i < frames.length; i += step) {
      const to = centre(frames[i], at);
      if (i === start) { home = at = to; path[i] = [0, 0]; continue; } // keeps the distance between box and hot spot
      at = { u: (at.u + 2 * to.u) / 3, v: (at.v + 2 * to.v) / 3 };
      path[i] = [at.u - home.u, at.v - home.v];
    }
  }
  return path;
}

// Follows the thing inside a box or ellipse by its looks: where does the next picture match best? One shift [du, dv] per
// frame, zero at `start`. Where nothing matches (the thing is gone) it waits and goes on when the thing is back near there.
export function track(shape, frames, start, w, h, reach = 10) {
  const path = new Array(frames.length), all = cells(shape, w, h), skip = Math.max(1, Math.floor(all.length / 500)), spots = all.filter((_, i) => i % skip === 0).map(p => [p % w, Math.floor(p / w)]), n = spots.length;
  const xs = spots.map(p => p[0]), ys = spots.map(p => p[1]), room = [-Math.min(...xs), w - 1 - Math.max(...xs), -Math.min(...ys), h - 1 - Math.max(...ys)];
  const look = (f, x, y) => { const v = new Float32Array(n); let m = 0; for (let i = 0; i < n; i++) m += v[i] = f[(ys[i] + y) * w + xs[i] + x]; m /= n; let s = 0; for (let i = 0; i < n; i++) { v[i] -= m; s += v[i] * v[i]; } return { v, s: Math.sqrt(s), m }; };
  const first = look(frames[start], 0, 0);
  for (const step of [1, -1]) {
    let x = 0, y = 0, like = first;
    for (let i = start; i >= 0 && i < frames.length; i += step) {
      if (i !== start) {
        let best = -1, bx = x, by = y;
        const tried = new Set(), test = (a, b) => {
          if (a < room[0] || a > room[1] || b < room[2] || b > room[3] || tried.has(a * 1000 + b)) return;
          tried.add(a * 1000 + b);
          const c = look(frames[i], a, b);
          if (c.s < like.s * 0.3) return; // too flat to be the same thing
          let sum = 0; for (let k = 0; k < n; k++) sum += c.v[k] * like.v[k];
          const score = sum / (c.s * like.s) - 0.002 * Math.hypot(a - x, b - y);
          if (score > best) { best = score; bx = a; by = b; }
        };
        for (let a = -reach; a <= reach; a += 2) for (let b = -reach; b <= reach; b += 2) test(x + a, y + b);
        const cx = bx, cy = by;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) test(cx + a, cy + b);
        if (best > 0.6) {
          x = bx; y = by;
          const c = look(frames[i], x, y), v = new Float32Array(n); // learn slowly, and never forget the first look
          let s = 0; for (let k = 0; k < n; k++) { v[k] = 0.9 * like.v[k] + 0.07 * c.v[k] + 0.03 * first.v[k]; s += v[k] * v[k]; }
          like = { v, s: Math.sqrt(s) };
        }
      }
      path[i] = [x / w, y / h];
    }
  }
  return path;
}
// How the heat picture lies on the camera picture, as a 3 x 3 matrix by rows. Both in parts of the width from their middle, y
// down. pull: how far each corner (top left, top right, bottom right, bottom left) is moved, before size, angle and shift.
export const CORNERS = [[-0.5, -0.375], [0.5, -0.375], [0.5, 0.375], [-0.5, 0.375]];
export const times = (a, b) => Array.from({ length: 9 }, (_, n) => { const r = n - n % 3, c = n % 3; return a[r] * b[c] + a[r + 1] * b[c + 3] + a[r + 2] * b[c + 6]; });
export function turnedBack([a, b, c, d, e, f, g, h, i]) { // the inverse, up to a factor
  const m = [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d], k = a * m[0] + b * m[3] + c * m[6];
  return m.map(x => x / k);
}
// m: the matrix itself, where a place is put together from others.
export function placing({ x, y, size, angle, pull, m: ready }) {
  if (ready) return ready;
  const c = size * Math.cos(angle), s = size * Math.sin(angle), m = [c, -s, x, s, c, y, 0, 0, 1];
  if (!pull?.flat().some(Boolean)) return m;
  const [p0, p1, p2, p3] = CORNERS.map(([u, v], i) => [u + pull[i][0], v + pull[i][1]]); // from the unit square to these four
  const dx1 = p1[0] - p2[0], dx2 = p3[0] - p2[0], dy1 = p1[1] - p2[1], dy2 = p3[1] - p2[1], sx = p0[0] - p1[0] + p2[0] - p3[0], sy = p0[1] - p1[1] + p2[1] - p3[1], k = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / k, h = (dx1 * sy - sx * dy1) / k;
  const q = [p1[0] - p0[0] + g * p1[0], p3[0] - p0[0] + h * p3[0], p0[0], p1[1] - p0[1] + g * p1[1], p3[1] - p0[1] + h * p3[1], p0[1], g, h, 1];
  const all = times(m, times(q, [1, 0, 0.5, 0, 1 / 0.75, 0.5, 0, 0, 1]));
  return all.map(x => x / all[8]);
}
// The same for a picture of another shape, h / w: it fits inside the 4 : 3 frame, and its own corners are pulled.
export const inFrame = ratio => { const k = Math.min(1, 0.75 / ratio); return [k, 0, 0, 0, k * ratio / 0.75, 0, 0, 0, 1]; };
export const ASIS = { x: 0, y: 0, size: 1, angle: 0, pull: null };
export const pictureAt = (place, ratio = 0.75) => times(times(placing({ ...ASIS, ...place, pull: null }), inFrame(ratio)), placing({ ...ASIS, pull: place?.pull }));
export const through = (m, x, y) => { const w = m[6] * x + m[7] * y + m[8]; return w > 0 ? [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w] : null; };
// Can a picture be pulled like this? No corner may fold inwards.
export function holds(pull) {
  const c = CORNERS.map(([u, v], i) => [u + pull[i][0], v + pull[i][1]]);
  return c.every((b, i) => { const a = c[(i + 3) % 4], d = c[(i + 1) % 4]; return (b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0]) > 0.04; });
}
// The same place on the other layer. Sound covers the camera picture, heat lies on it as `align` says. Null outside.
// free: also places beside it.
export const bridge = (align, toHeat, free = false) => {
  const m = placing(align), n = toHeat ? turnedBack(m) : m;
  return (u, v) => { const q = through(n, u - 0.5, (v - 0.5) * 0.75); if (!q) return null; const a = q[0] + 0.5, b = q[1] / 0.75 + 0.5; return free || a >= 0 && b >= 0 && a < 1 && b < 1 ? { u: a, v: b } : null; };
};
// The cells that a shape drawn on one layer covers on the other one, which has w x h cells. toHeat: the other one is heat.
export function cellsOver(s, w, h, align, toHeat) {
  const there = bridge(align, toHeat, true), back = bridge(align, !toHeat, true), { a, b } = s;
  const cell = q => q && q.u >= 0 && q.v >= 0 && q.u < 1 && q.v < 1 ? Math.floor(q.v * h) * w + Math.floor(q.u * w) : -1;
  if (s.type === "point") return [cell(there(a.u, a.v))].filter(p => p >= 0);
  if (s.type === "line") {
    const p = there(a.u, a.v), q = there(b.u, b.v), n = p && q ? Math.max(1, Math.ceil(Math.hypot((q.u - p.u) * w, (q.v - p.v) * h))) : 100;
    return [...new Set(Array.from({ length: n + 1 }, (_, i) => cell(there(a.u + (b.u - a.u) * i / n, a.v + (b.v - a.v) * i / n))))].filter(x => x >= 0);
  }
  const u0 = Math.min(a.u, b.u), u1 = Math.max(a.u, b.u), v0 = Math.min(a.v, b.v), v1 = Math.max(a.v, b.v), mu = (u0 + u1) / 2, mv = (v0 + v1) / 2;
  const around = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(q => there(...q)).filter(Boolean), list = [];
  if (!around.length) return list;
  const us = around.map(q => q.u * w), vs = around.map(q => q.v * h);
  for (let y = Math.max(0, Math.floor(Math.min(...vs))); y < Math.min(h, Math.ceil(Math.max(...vs))); y++) for (let x = Math.max(0, Math.floor(Math.min(...us))); x < Math.min(w, Math.ceil(Math.max(...us))); x++) {
    const q = back((x + 0.5) / w, (y + 0.5) / h);
    if (q && q.u >= u0 && q.u <= u1 && q.v >= v0 && q.v <= v1 && (s.type === "box" || ((q.u - mu) / (u1 - mu || 1)) ** 2 + ((q.v - mv) / (v1 - mv || 1)) ** 2 <= 1)) list.push(y * w + x);
  }
  if (!list.length) { const p = cell(there(mu, mv)); if (p >= 0) list.push(p); } // smaller than one cell
  return list;
}
export const across = ({ u, v }, align, toHeat) => bridge(align, toHeat)(u, v);
export const moved = (s, d) => d ? { ...s, a: { u: s.a.u + d[0], v: s.a.v + d[1] }, b: { u: s.b.u + d[0], v: s.b.v + d[1] } } : s;

// Stretches of time where test(i) holds. Breaks under `join` seconds do not split one.
export function periods(n, time, test, join = 0.2) {
  const out = [];
  for (let i = 0; i < n; i++) if (test(i)) {
    const last = out.at(-1);
    if (last && time(i) - last[1] <= join) last[1] = time(i); else out.push([time(i), time(i)]);
  }
  return out;
}

// ---------- better picture ----------
// Averages up to `count` frames up to frame i, only where a pixel hardly changed, so moving things do not smear.
// Then raises edges by `sharp`. For the eye only: measurements use the recorded values.
export function enhance(frames, i, count, sharp, w, h, out, near = 14) {
  const f = frames[i], from = Math.max(0, i - count + 1);
  for (let p = 0; p < f.length; p++) {
    let sum = 0, n = 0;
    for (let k = from; k <= i; k++) { const v = frames[k][p]; if (Math.abs(v - f[p]) <= near) { sum += v; n++; } }
    out[p] = sum / n;
  }
  if (!sharp) return out;
  const row = new Float32Array(out.length), K = [1, 4, 6, 4, 1];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let k = -2; k <= 2; k++) s += K[k + 2] * out[y * w + clamp(x + k, 0, w - 1)]; row[y * w + x] = s / 16; }
  for (let x = 0; x < w; x++) {
    const col = new Float32Array(h);
    for (let y = 0; y < h; y++) { let s = 0; for (let k = -2; k <= 2; k++) s += K[k + 2] * row[clamp(y + k, 0, h - 1) * w + x]; col[y] = s / 16; }
    for (let y = 0; y < h; y++) { const p = y * w + x; out[p] += sharp * (out[p] - col[y]); }
  }
  return out;
}

// ---------- filters ----------
// 255 where a pixel may be seen, softened by one pixel. values: °C. only: { lo, hi } or null for no limit, still: °C of the
// scene at rest with the least change to count as moving, inside: cells to keep.
export function maskOf(values, w, h, out, { lo = null, hi = null, still = null, least = 1, inside = null } = {}) {
  const on = new Uint8Array(values.length);
  if (inside) for (const p of inside) on[p] = 1; else on.fill(1);
  for (let p = 0; p < on.length; p++) if (on[p] && ((lo !== null && values[p] < lo) || (hi !== null && values[p] > hi) || (still && Math.abs(values[p] - still[p]) < least))) on[p] = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let n = 0;
    for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) n += on[j * w + i];
    out[y * w + x] = n >= 8 ? 255 : n <= 3 ? 0 : (n - 3) * 51; // also drops lonely pixels
  }
  return out;
}
// The scene at rest: the middle value of every pixel over the whole recording, from at most 41 frames.
export function atRest(frames) {
  const step = Math.max(1, Math.floor(frames.length / 41)), some = frames.filter((_, i) => i % step === 0).slice(0, 41), out = new Float32Array(frames[0].length), v = new Uint16Array(some.length);
  for (let p = 0; p < out.length; p++) { for (let k = 0; k < v.length; k++) v[k] = some[k][p]; v.sort(); out[p] = v[v.length >> 1]; }
  return out;
}

// Nelder and Mead's search for the lowest cost, without slopes. From: the first guess, reach: size of the first steps.
export function downhill(cost, from, reach, most) {
  const n = from.length, all = [from, ...from.map((_, i) => from.map((x, k) => k === i ? x + reach : x))].map(v => ({ v, c: cost(v) })), at = (mid, v, k) => { const q = mid.map((x, i) => x + (v[i] - x) * k); return { v: q, c: cost(q) }; };
  for (let used = n + 1; used < most;) {
    all.sort((a, b) => a.c - b.c);
    if (all[n].c - all[0].c < 1e-5) break;
    const worst = all[n], mid = from.map((_, i) => all.slice(0, n).reduce((a, x) => a + x.v[i], 0) / n), back = at(mid, worst.v, -1); used++;
    if (back.c < all[0].c) { const far = at(mid, worst.v, -2); used++; all[n] = far.c < back.c ? far : back; }
    else if (back.c < all[n - 1].c) all[n] = back;
    else { const near = at(mid, back.c < worst.c ? back.v : worst.v, 0.5); used++; if (near.c < Math.min(back.c, worst.c)) all[n] = near; else { for (let i = 1; i <= n; i++) all[i] = at(all[0].v, all[i].v, 0.5); used += n; } }
  }
  return all.sort((a, b) => a.c - b.c)[0].v;
}

// ---------- heat on the camera picture ----------
// pairs: [{ heat, camera }] masks from 0 to 1, heat hw x hh and camera cw x ch, both 4:3. Finds the shift (parts of the
// width), size and angle with the best overlap. Overlap: 0 is none, 1 is perfect.
export function fitAlign(pairs, start, { hw, hh, cw, ch }) {
  const score = (p, skip, from = pairs) => {
    const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = turnedBack(placing(p));
    let total = 0, used = 0;
    for (const { heat, camera } of from) {
      let ab = 0, aa = 0, bb = 0;
      for (let y = 0; y < ch; y += skip) for (let x = 0; x < cw; x += skip) {
        const dx = (x + 0.5) / cw - 0.5, dy = ((y + 0.5) / ch - 0.5) * 0.75, w = m6 * dx + m7 * dy + m8, u = (m0 * dx + m1 * dy + m2) / w + 0.5, v = (m3 * dx + m4 * dy + m5) / w / 0.75 + 0.5;
        if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
        const a = heat[Math.floor(v * hh) * hw + Math.floor(u * hw)], b = camera[y * cw + x];
        ab += a * b; aa += a * a; bb += b * b;
      }
      if (bb * skip * skip < 20) continue;
      total += 2 * ab / (aa + bb); used++;
    }
    return used >= from.length / 2 ? total / used : 0;
  };
  let best = { x: start.x, y: start.y, size: start.size, angle: start.angle }, top = score(best, 3);
  for (const size of [0.5, 0.65, 0.8]) for (let x = -0.16; x < 0.17; x += 0.08) for (let y = -0.16; y < 0.17; y += 0.08) {
    const p = { x, y, size, angle: 0 }, v = score(p, 3);
    if (v > top) { top = v; best = p; }
  }
  for (const skip of [3, 1]) {
    const step = skip === 3 ? { x: 0.04, y: 0.04, size: 0.06, angle: 0.08 } : { x: 0.006, y: 0.006, size: 0.01, angle: 0.012 };
    top = score(best, skip);
    for (let round = 0; round < 60 && step.x > (skip === 3 ? 0.004 : 0.0008); round++) {
      let better = false;
      for (const k of Object.keys(step)) for (const d of [step[k], -step[k]]) {
        const p = { ...best, [k]: best[k] + d }, v = score(p, skip);
        if (v > top + 1e-6) { top = v; best = p; better = true; }
      }
      if (!better) for (const k of Object.keys(step)) step[k] /= 2;
    }
  }
  // A corner is only pulled if that also helps on pictures that were not used for it: every second one.
  const learn = pairs.filter((_, i) => i % 2 === 0), check = pairs.filter((_, i) => i % 2);
  if (top > 0.4 && learn.length >= 4 && check.length >= 4) {
    const cost = v => { const pull = CORNERS.map((_, i) => [v[2 * i], v[2 * i + 1]]); return v.some(x => Math.abs(x) > 0.25) || !holds(pull) ? 1 : -score({ ...best, pull }, 2, learn); };
    let v = new Array(8).fill(0);
    for (const reach of [0.06, 0.04, 0.02]) v = downhill(cost, v, reach, 500);
    const p = { ...best, pull: CORNERS.map((_, i) => [v[2 * i], v[2 * i + 1]]) };
    if (score(p, 1, check) > score(best, 1, check) + 0.01) { best = p; top = score(p, 1); }
  }
  return { ...best, overlap: top };
}

// ---------- files ----------
// MATLAB level 5 file. vars: [{ name, dims, data }], data Float32Array or Float64Array, first dimension fastest.
// Returns pieces for a Blob, so that big recordings are not copied twice.
export function matFile(vars) {
  const head = new Uint8Array(128).fill(32);
  head.set(new TextEncoder().encode("MATLAB 5.0 MAT-file, made by Termosonic"));
  head.fill(0, 116, 124); head.set([0, 1, 0x49, 0x4d], 124);
  const out = [head], pad = n => (8 - n % 8) % 8;
  for (const { name, dims, data } of vars) {
    const text = new TextEncoder().encode(name), single = data instanceof Float32Array, d = dims.length * 4;
    const size = 16 + 8 + d + pad(d) + 8 + text.length + pad(text.length) + 8 + data.byteLength + pad(data.byteLength);
    const b = new Uint8Array(8 + size - data.byteLength - pad(data.byteLength)), v = new DataView(b.buffer);
    let at = 0;
    const u = x => { v.setUint32(at, x, true); at += 4; };
    u(14); u(size); u(6); u(8); u(single ? 7 : 6); u(0); u(5); u(d); dims.forEach(u); at += pad(d);
    u(1); u(text.length); b.set(text, at); at += text.length + pad(text.length);
    u(single ? 7 : 9); u(data.byteLength);
    out.push(b, data, new Uint8Array(pad(data.byteLength)));
  }
  return out;
}
// Row by row to column by column, as MATLAB stores pictures.
export function turned(f, w, h, out, at, change) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[at + x * h + y] = change(f[y * w + x]);
}
export function gridCsv(f, w, h, change) {
  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => { const v = change(f[y * w + x]); return Number.isFinite(v) ? v.toFixed(2) : ""; }).join(",")).join("\n");
}

// What was kept with a recording, from any version or edited by hand. What cannot be used is left out, so that the rest still opens.
export function tidyPlace(p) {
  const num = Number.isFinite, a = { x: 0, y: 0, size: 1, angle: 0, ...p };
  return p && [a.x, a.y, a.size, a.angle].every(num) && a.size > 0 ? { x: a.x, y: a.y, size: a.size, angle: a.angle, pull: Array.isArray(a.pull) && a.pull.length === 4 && a.pull.every(p => Array.isArray(p) && p.length === 2 && p.every(num)) ? a.pull : null } : undefined;
}
export function tidy(s) {
  const num = Number.isFinite, list = x => Array.isArray(x) ? x.filter(y => y && typeof y === "object") : [], at = p => num(p?.u) && num(p?.v), three = p => Array.isArray(p) && p.length === 3 && p.every(num);
  if (!s || typeof s !== "object" || Array.isArray(s)) return {};
  const out = { ...s };
  out.align = tidyPlace(s.align);
  if (s.tracks) out.tracks = tidyTracks(s.tracks, tidyPlace);
  out.shapes = list(s.shapes).filter(x => ["point", "line", "box", "ellipse"].includes(x.type) && at(x.a) && (x.type === "point" || at(x.b))).map((x, i) => ({ ...x, b: at(x.b) ? x.b : { ...x.a }, name: String(x.name || `Shape ${i + 1}`) }));
  out.notes = list(s.notes).filter(n => num(n.t));
  if ("micAt" in s) out.micAt = at(s.micAt) && ["heat", "sound"].includes(s.micAt.layer) ? { u: s.micAt.u, v: s.micAt.v, layer: s.micAt.layer } : null;
  if (s.film) out.film = { ...s.film, format: ["16:9", "9:16", "1:1", "4:3"].includes(s.film.format) ? s.film.format : "16:9", captions: list(s.film.captions).filter(c => num(c.from) && num(c.to)),
    keys: list(s.film.keys).filter(k => num(k.v) && num(k.t) && k.look && three(k.pose?.look) && three(k.pose?.from)).sort((x, y) => x.v - y.v) };
  return out;
}

// The average of many frames, without those that only repeat the one before.
export function mean(frames, frozen = []) {
  const z = new Float64Array(frames[0]?.length || 0), used = frames.filter((_, i) => !frozen[i]), from = used.length ? used : frames;
  for (const f of from) for (let p = 0; p < z.length; p++) z[p] += f[p];
  return Float32Array.from(z, v => v / from.length);
}
// How far picture b has moved against picture a, in whole pixels, found from their edges: b at (x + dx, y + dy) shows what a
// has at (x, y). fit: 1 when the edges are the same, about 0 when they have nothing to do with each other.
export function movedBy(a, b, w, h, reach = 8) {
  const edges = f => { // smoothed first, so that noise is no edge
    const s = new Float32Array(w * h), e = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { let t = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) t += f[(y + j) * w + x + i]; s[y * w + x] = t / 9; }
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const p = y * w + x; e[p] = Math.hypot(s[p + 1] - s[p - 1], s[p + w] - s[p - w]); }
    return e;
  };
  const A = edges(a), B = edges(b), m = reach + 2;
  let best = { dx: 0, dy: 0, fit: -1 };
  for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
    let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
    for (let y = m; y < h - m; y++) for (let x = m; x < w - m; x++) { const u = A[y * w + x], v = B[(y + dy) * w + x + dx]; n++; sa += u; sb += v; aa += u * u; bb += v * v; ab += u * v; }
    const d = Math.sqrt((aa - sa * sa / n) * (bb - sb * sb / n)), fit = d > 0 ? (ab - sa * sb / n) / d : 0;
    if (fit > best.fit + 1e-6) best = { dx, dy, fit };
  }
  return best;
}
// Picture a moved by (dx, dy). At the border the nearest pixel is repeated.
export function shifted(a, w, h, dx, dy) {
  const at = (v, top) => Math.min(top, Math.max(0, v));
  return Float32Array.from(a, (_, p) => a[at(Math.floor(p / w) - dy, h - 1) * w + at(p % w - dx, w - 1)]);
}
