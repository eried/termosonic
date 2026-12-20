// The streams of a recording on its time line: cutting, moving and lining them up. No DOM use, so it runs in Node tests too.
//
// A track is one stream. Its parts say what of it is seen or heard, and when: { from, to, at } in seconds. `from` and `to`
// are places in the stream itself, `at` is the moment of the recording where `from` comes. The stream is never changed.
const num = Number.isFinite, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const SHORT = 0.1; // s, the shortest part
export const whole = (from, to, at = from) => [{ from, to, at }];
const end = p => p.at + p.to - p.from;

// The moment in the stream that belongs to moment t of the recording, or null.
export function inside(parts, t) {
  const p = parts.find(p => t >= p.at && t < end(p));
  return p ? p.from + t - p.at : null;
}
// Splits the part at moment t. Nothing happens close to its ends.
export function split(parts, t) {
  return parts.flatMap(p => t > p.at + SHORT && t < end(p) - SHORT ? [{ from: p.from, to: p.from + t - p.at, at: p.at }, { from: p.from + t - p.at, to: p.to, at: t }] : [p]);
}
const room = (parts, i) => [i ? end(parts[i - 1]) : -Infinity, i + 1 < parts.length ? parts[i + 1].at : Infinity]; // between its neighbours
// Moves part i in time, as far as its neighbours let it.
export function move(parts, i, d) {
  const p = parts[i], [a, b] = room(parts, i), at = clamp(p.at + d, a, b - (p.to - p.from));
  return parts.map((q, k) => k === i ? { ...q, at } : q);
}
// Moves one end of part i to moment t: 0 is its start, 1 its end. limits: where the stream itself begins and ends.
export function trim(parts, i, side, t, [first, last]) {
  const p = parts[i], [a, b] = room(parts, i);
  if (side) { const to = clamp(p.from + t - p.at, p.from + SHORT, Math.min(last, p.from + b - p.at)); return parts.map((q, k) => k === i ? { ...q, to } : q); }
  const at = clamp(t, Math.max(a, p.at - (p.from - first)), end(p) - SHORT);
  return parts.map((q, k) => k === i ? { ...q, from: p.from + at - p.at, at } : q);
}
// The sound of a track as it lies in the recording, silent where there is no part.
export function lay(x, fs, parts, seconds) {
  const out = new Float32Array(Math.round(seconds * fs));
  for (const p of parts) {
    let a = Math.round(p.from * fs), to = Math.round(p.at * fs), n = Math.round((p.to - p.from) * fs);
    if (a < 0) { to -= a; n += a; a = 0; }
    if (to < 0) { a -= to; n += to; to = 0; }
    n = Math.min(n, x.length - a, out.length - to);
    if (n > 0) out.set(x.subarray(a, a + n), to);
  }
  return out;
}
// What was saved, without anything broken. tracks: { id: { name, on, parts, place, pair } }
export function tidyTracks(all, tidyPlace) {
  const out = {};
  if (!all || typeof all !== "object" || Array.isArray(all)) return out;
  for (const [id, t] of Object.entries(all)) {
    if (!/^(sound|heat|video|[av][1-9]\d?)$/.test(id) || !t || typeof t !== "object") continue;
    const parts = Array.isArray(t.parts) ? t.parts.filter(p => p && num(p.from) && num(p.to) && num(p.at) && p.to > p.from).map(({ from, to, at }) => ({ from, to, at })).sort((a, b) => a.at - b.at) : null;
    out[id] = { ...(typeof t.name === "string" && t.name ? { name: t.name.slice(0, 80) } : {}), ...(t.on === false ? { on: false } : {}), ...(parts ? { parts } : {}), ...(tidyPlace(t.place) ? { place: tidyPlace(t.place) } : {}), ...(/^[av]\d+$/.test(t.pair) ? { pair: t.pair } : {}) };
  }
  return out;
}
export const tidyTrim = (t, seconds) => { if (!Array.isArray(t) || !t.every(num) || t.length !== 2) return null; const a = clamp(t[0], 0, seconds - SHORT), b = clamp(t[1], a + SHORT, seconds); return a < 0.005 && b > seconds - 0.005 ? null : [a, b]; };

// ---------- lining up by sound ----------
// How loud it is `rate` times a second, against the second around it, high sound first. One steady tone gives nothing to hold on to.
function beats(x, fs, rate) {
  const step = fs / rate, n = Math.floor(x.length / step), level = new Float32Array(n);
  for (let k = 0; k < n; k++) { let s = 0; const a = Math.floor(k * step) + 1, b = Math.floor((k + 1) * step); for (let i = a; i < b; i++) { const d = x[i] - x[i - 1]; s += d * d; } level[k] = Math.log10(s / Math.max(1, b - a) + 1e-9); }
  const out = new Float32Array(n), reach = Math.round(rate / 2); let sum = 0, have = 0;
  for (let k = -reach; k < n; k++) { if (k + reach < n) { sum += level[k + reach]; have++; } if (k - reach - 1 >= 0) { sum -= level[k - reach - 1]; have--; } if (k >= 0) out[k] = level[k] - sum / have; }
  return out;
}
const even = x => { let top = 0; for (let i = 0; i < x.length; i += 7) top = Math.max(top, Math.abs(x[i])); const k = top ? 1 / top : 0, out = new Float32Array(x.length); for (let i = 0; i < x.length; i++) out[i] = x[i] * k; return out; }; // whole numbers or parts of one
// Finds where sound b lies in sound a: the moment of a where b begins, and how well both fit there (0 to 1). Null if it is not clear.
export function matchSound(a, fsA, b, fsB) {
  a = even(a); b = even(b);
  const fit = (p, q, lag, most) => { // of p[k + lag] against q[k]
    const from = Math.max(0, -lag), to = Math.min(q.length, p.length - lag); let ab = 0, aa = 0, bb = 0;
    if (to - from < most) return 0;
    for (let k = from; k < to; k++) { const u = p[k + lag], v = q[k]; ab += u * v; aa += u * u; bb += v * v; }
    return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
  };
  const rate = 100, p = beats(a, fsA, rate), q = beats(b, fsB, rate), least = Math.max(1.5 * rate, Math.min(p.length, q.length) * 0.3), list = [];
  if (Math.min(p.length, q.length) < least) return null;
  for (let lag = -q.length + 1; lag < p.length; lag++) list.push(fit(p, q, lag, least));
  let best = 0; list.forEach((v, i) => { if (v > list[best]) best = i; });
  const next = list.reduce((m, v, i) => Math.abs(i - best) > 30 && v > m ? v : m, 0), first = best - q.length + 1;
  if (list[best] < 0.3 || list[best] < next * 1.25) return null;
  const fine = 2000, u = beats(a, fsA, fine), v = beats(b, fsB, fine); let top = -1, at = first / rate;
  for (let d = -30; d <= 30; d++) { const lag = Math.round(first / rate * fine) + d, f = fit(u, v, lag, 1); if (f > top) { top = f; at = lag / fine; } }
  return { at, fit: list[best] };
}

// ---------- lining up by what is seen ----------
// Edges of a grey picture: how the light changes across and down, without how strong the light is.
function edges(f, w, h) {
  const ex = new Float32Array(w * h), ey = new Float32Array(w * h);
  let mean = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const p = y * w + x, a = ex[p] = f[p + 1] - f[p - 1], b = ey[p] = f[p + w] - f[p - w]; mean += Math.hypot(a, b); }
  mean = mean / (w * h) + 1e-6;
  for (let p = 0; p < ex.length; p++) { const k = 1 / (Math.hypot(ex[p], ey[p]) + 2 * mean); ex[p] *= k; ey[p] *= k; }
  return { ex, ey, w, h };
}
const half = (f, w, h) => { const W = w >> 1, H = h >> 1, out = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = 2 * y * w + 2 * x; out[y * W + x] = (f[p] + f[p + 1] + f[p + w] + f[p + w + 1]) / 4; } return out; };
// Finds how picture b lies on picture a. pairs: [{ a, b }] grey pictures of the same moments, both 160 x 120 in the frame of the
// wall. maths: { placing, turnedBack, holds, downhill, CORNERS } of analysis.js. Returns a place and how well it fits (0 to 1).
export function matchPicture(pairs, { placing, turnedBack, holds, downhill, CORNERS }) {
  const levels = [4, 2, 1].map(k => pairs.map(({ a, b }) => { let w = 160, h = 120; for (let i = k; i > 1; i /= 2) { a = half(a, w, h); b = half(b, w, h); w >>= 1; h >>= 1; } return { a: edges(a, w, h), b: edges(b, w, h) }; }));
  const score = (place, level, from = levels[level]) => {
    const m = turnedBack(placing(place)), c = Math.cos(place.angle || 0), s = Math.sin(place.angle || 0); let total = 0;
    for (const { a, b } of from) {
      const { w, h } = a; let ab = 0, aa = 0, bb = 0, n = 0;
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const dx = (x + 0.5) / w - 0.5, dy = ((y + 0.5) / h - 0.5) * 0.75, k = m[6] * dx + m[7] * dy + m[8], u = ((m[0] * dx + m[1] * dy + m[2]) / k + 0.5) * w - 0.5, v = ((m[3] * dx + m[4] * dy + m[5]) / k / 0.75 + 0.5) * h - 0.5;
        if (!(u >= 1 && v >= 1 && u < w - 2 && v < h - 2)) continue;
        const i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j, p = j * w + i, q = y * w + x, g = e => (e[p] * (1 - fx) + e[p + 1] * fx) * (1 - fy) + (e[p + w] * (1 - fx) + e[p + w + 1] * fx) * fy, gx = g(b.ex), gy = g(b.ey), bx = c * gx - s * gy, by = s * gx + c * gy;
        ab += a.ex[q] * bx + a.ey[q] * by; aa += a.ex[q] ** 2 + a.ey[q] ** 2; bb += bx * bx + by * by; n++;
      }
      total += n > w * h * 0.12 && aa && bb ? ab / Math.sqrt(aa * bb) * Math.min(1, 0.7 + n / (w * h)) : 0; // a small piece fits easily by chance
    }
    return total / from.length;
  };
  let list = [];
  for (let size = 0.45; size < 2.4; size *= 1.12) for (const angle of [-0.12, 0, 0.12]) for (let x = -0.45; x <= 0.46; x += 0.05) for (let y = -0.35; y <= 0.36; y += 0.05) { const p = { x, y, size, angle }; list.push({ p, v: score(p, 0) }); }
  list = list.sort((a, b) => b.v - a.v).slice(0, 12);
  const climb = (p, level, step) => {
    let v = score(p, level);
    for (let i = 0; i < 80 && step.x > 0.0006 * 2 ** (2 - level); i++) {
      let better = false;
      for (const k of Object.keys(step)) for (const d of [step[k], -step[k]]) { const q = { ...p, [k]: p[k] + d }, f = score(q, level); if (f > v + 1e-6) { v = f; p = q; better = true; } }
      if (!better) for (const k of Object.keys(step)) step[k] /= 2;
    }
    return { p, v };
  };
  list = list.map(({ p }) => climb(p, 0, { x: 0.025, y: 0.025, size: 0.05, angle: 0.05 })).sort((a, b) => b.v - a.v).slice(0, 4);
  list = list.map(({ p }) => climb(p, 1, { x: 0.012, y: 0.012, size: 0.02, angle: 0.02 })).sort((a, b) => b.v - a.v);
  let { p, v } = climb(list[0].p, 2, { x: 0.005, y: 0.005, size: 0.01, angle: 0.01 });
  if (v > 0.2) {
    const cost = c => { const pull = CORNERS.map((_, i) => [c[2 * i], c[2 * i + 1]]); return c.some(x => Math.abs(x) > 0.25) || !holds(pull) ? 1 : -score({ ...p, pull }, 1); };
    let c = new Array(8).fill(0);
    for (const reach of [0.04, 0.02]) c = downhill(cost, c, reach, 300);
    const q = { ...p, pull: CORNERS.map((_, i) => [c[2 * i], c[2 * i + 1]]) }, f = score(q, 2);
    if (f > v + 0.03) { p = q; v = f; }
  }
  return { ...p, fit: v };
}
