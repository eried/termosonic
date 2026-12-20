// Places that stand out over a whole recording: heard, warm, cold, or both at once. It names places to look at, never causes.
import { COLS, ROWS, TW, TH, median, peaks } from "./decode.js";
import { across, atRest } from "./analysis.js";

export const LEAST = 2; // °C. Smaller differences say nothing with this camera
const indexAt = (times, t) => { let a = 0, b = times.length; while (a < b) { const m = (a + b) >> 1; if (times[m] <= t) a = m + 1; else b = m; } return a - 1; };
const middle = f => { const v = []; for (let p = 0; p < f.length; p += 37) v.push(f[p]); return median(v); };

// Where sound was heard for at least `least` frames: { u, v, frames, best (frame), loudest (share of frames where it was the loudest) }
export function places(maps, contrast, quiet, least = 10) {
  const all = [];
  maps.forEach((m, i) => { if (contrast[i] >= quiet) peaks(m, 3, 6).forEach((p, k) => all.push({ ...p, i, first: !k })); });
  const found = [];
  let rest = all;
  while (found.length < 6 && rest.length >= least) {
    const hits = new Uint32Array(COLS * ROWS);
    for (const p of rest) for (let y = Math.max(0, p.r - 2); y <= Math.min(ROWS - 1, p.r + 2); y++) for (let x = Math.max(0, p.c - 2); x <= Math.min(COLS - 1, p.c + 2); x++) hits[y * COLS + x]++;
    const top = hits.indexOf(hits.reduce((a, v) => Math.max(a, v), 0)), c = top % COLS, r = Math.floor(top / COLS), near = p => Math.abs(p.c - c) <= 2 && Math.abs(p.r - r) <= 2, own = rest.filter(near);
    if (own.length < least) break;
    const frames = [...new Set(own.map(p => p.i))], best = own.reduce((a, p) => p.v > a.v ? p : a);
    found.push({ u: own.reduce((a, p) => a + p.c + 0.5, 0) / own.length / COLS, v: own.reduce((a, p) => a + p.r + 0.5, 0) / own.length / ROWS, frames, best: best.i, level: 10 * Math.log10(best.v / median(maps[best.i].filter(v => v === v))), loudest: own.filter(p => p.first).length / own.length });
    rest = rest.filter(p => !(Math.abs(p.c - c) <= 3 && Math.abs(p.r - r) <= 3)); // the rim of a place is not a second one
  }
  return found;
}

// Spots that stay warmer or colder than most of the picture: { u, v, diff, value, area (share of the picture), on (mask) }
// base: what they are compared with. most: the largest share of the picture that still counts as a spot.
export function spots(still, w, h, { least = LEAST, base = middle(still), most = 0.25 } = {}) {
  const found = [];
  for (const way of [1, -1]) {
    const free = new Uint8Array(still.length).fill(1), over = p => (still[p] - base) * way;
    for (let n = 0; n < 8 && found.length < 8; n++) {
      let top = -1;
      for (let p = 0; p < still.length; p++) if (free[p] && (top < 0 || over(p) > over(top))) top = p;
      if (top < 0 || over(top) < least) break;
      const edge = over(top) / 2, on = new Set([top]), go = [top];
      while (go.length) { const p = go.pop(), x = p % w; for (const q of [x && p - 1, x < w - 1 && p + 1, p - w, p + w]) if (q !== false && q !== 0 && q >= 0 && q < still.length && !on.has(q) && over(q) >= edge) { on.add(q); go.push(q); } }
      const fresh = free[top] && [...on].every(p => free[p]);
      let su = 0, sv = 0;
      for (const p of on) { su += p % w + 0.5; sv += Math.floor(p / w) + 0.5; free[p] = 0; }
      for (let p = 0; p < free.length; p++) if (free[p] && over(p) >= edge) { const x = p % w; if ((x && !free[p - 1]) || (p >= w && !free[p - w])) free[p] = 0; }
      if (fresh && on.size >= 6 && on.size <= still.length * most) found.push({ u: su / on.size / w, v: sv / on.size / h, diff: over(top) * way, value: still[top], area: on.size / still.length, on }); // larger ones are surfaces
    }
  }
  return found;
}

// How much warmer a place is than the middle of the picture while it was heard. Sound is coarse, so it looks around a little
// and takes the most unusual value that at least nine pixels reach. One pixel alone says nothing.
function heatAt(heat, at, times) {
  const real = x => x * heat.slope + heat.offset, diffs = [], values = [], seen = new Set();
  let stood = 0;
  for (const t of times) {
    const i = indexAt(heat.times, t);
    if (i < 0 || seen.has(i)) continue;
    seen.add(i);
    if (heat.frozen[i]) { stood++; continue; }
    const f = heat.frames[i], base = middle(f), r = 7, cx = Math.floor(at.u * TW), cy = Math.floor(at.v * TH);
    const near = [];
    for (let y = Math.max(0, cy - r); y <= Math.min(TH - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(TW - 1, cx + r); x++) near.push(f[y * TW + x]);
    if (!near.length) continue;
    near.sort((a, b) => Math.abs(b - base) - Math.abs(a - base));
    const way = Math.sign(near[0] - base), same = near.filter(v => Math.sign(v - base) === way), best = same[Math.min(8, same.length - 1)];
    diffs.push(real(best) - real(base)); values.push(real(best));
  }
  return { diff: diffs.length ? median(diffs) : null, value: values.length ? median(values) : null, stood: stood / Math.max(1, seen.size) };
}

// Which places began to warm first after moment t0: 1 °C over that moment, and it stays so for half a second.
export function warmedFirst(heat, t0, { over = 1, hold = 13 } = {}) {
  const from = Math.max(0, indexAt(heat.times, t0)), n = TW * TH, base = new Float32Array(n), first = new Float32Array(n).fill(Infinity), run = new Uint16Array(n), peak = new Float32Array(n), last = new Float32Array(n), count = Math.min(5, from + 1);
  for (let i = from - count + 1; i <= from; i++) { const f = heat.frames[i]; for (let p = 0; p < n; p++) base[p] += f[p] / count; }
  const need = over / heat.slope, end = heat.frames.length;
  for (let i = from + 1; i < end; i++) {
    if (heat.frozen[i]) continue;
    const f = heat.frames[i];
    for (let p = 0; p < n; p++) {
      const d = f[p] - base[p];
      if (d > peak[p]) peak[p] = d;
      last[p] += (d - last[p]) * 0.2;
      if (first[p] < Infinity) continue;
      if (d >= need) { if (++run[p] === 1) last[p] = d; if (run[p] >= hold) first[p] = heat.times[Math.max(from, i - hold + 1)]; } else run[p] = 0;
    }
  }
  const rise = peak.map((v, p) => first[p] < Infinity ? v * heat.slope : 0);
  const warmer = o => spots(rise, TW, TH, o).filter(s => s.diff > 0), small = warmer();
  return (small.length ? small : warmer({ base: 0, most: 1 })).map(s => {
    const own = [...s.on].filter(p => first[p] < Infinity), times = own.map(p => first[p]).sort((a, b) => a - b), t = times[Math.floor(times.length * 0.1)], now = median(own.map(p => last[p] * heat.slope));
    return { layer: "heat", kind: "warm", u: s.u, v: s.v, t, after: t - heat.times[from], rise: s.value, area: s.area, passed: now < s.value * 0.35 };
  }).sort((a, b) => a.t - b.t);
}

// Where it warmed (way 1) or cooled (way -1) fastest after t0: the largest change within about a second, each end the mean of
// three pictures. Where the camera sent no new picture, or the whole picture jumps, nothing is compared.
export function fastest(heat, t0, way = 1, { gap = 1, least = 1 } = {}) {
  const n = TW * TH, { frames, times, frozen, slope, offset } = heat, from = Math.max(0, indexAt(times, t0)), last = frames.length - 3, best = new Float32Array(n), at = new Int32Array(n), stride = Math.max(1, Math.ceil((last - from) / 250));
  const still = [0]; frames.forEach((_, i) => still.push(still[i] + (frozen[i] ? 1 : 0)));
  const mean = (i, p) => (frames[i][p] + frames[i + 1][p] + frames[i + 2][p]) / 3;
  for (let i = from; i <= last; i += stride) {
    const j = indexAt(times, times[i] + gap + 1e-3);
    if (j > last || times[j] - times[i] < gap * 0.8) continue;
    if (still[j + 3] - still[i]) continue;
    const some = []; for (let p = 0; p < n; p += 97) some.push(mean(j, p) - mean(i, p));
    if (Math.abs(median(some)) * slope > 0.5) continue;
    const [a, b, c, d, e, f] = [i, i + 1, i + 2, j, j + 1, j + 2].map(k => frames[k]);
    for (let p = 0; p < n; p++) { const v = (d[p] + e[p] + f[p] - a[p] - b[p] - c[p]) * way / 3; if (v > best[p]) { best[p] = v; at[p] = i; } }
  }
  const rate = best.map(v => v * slope), find = o => spots(rate, TW, TH, { least, base: 0, ...o }).filter(s => s.diff > 0), end = Math.max(0, frames.length - 13), real = v => v * slope + offset;
  // The fastest place is always listed, however large it is. Beside it the smaller ones.
  const peak = rate.reduce((a, v) => Math.max(a, v), 0), main = find({ least: Math.max(least, peak / 2), most: 1 }), rest = find().filter(s => !main.some(m => [...s.on].some(p => m.on.has(p))));
  return [...main, ...rest].slice(0, 8).map(s => {
    const p = [...s.on].reduce((a, b) => rate[b] > rate[a] ? b : a), i = at[p], j = indexAt(times, times[i] + gap + 1e-3), was = real(mean(i, p)), is = real(mean(j, p));
    const later = real(median(frames.slice(end).map(f => f[p]))), before = real(median(frames.slice(from, from + 13).map(f => f[p]))); // did it only go back to where it came from, or go back later?
    return { layer: "heat", kind: way > 0 ? "warm" : "cold", u: s.u, v: s.v, t: times[i], rate: s.value, was, is, area: s.area, passed: way > 0 ? later - was < (is - was) * 0.35 : before - is < (was - is) * 0.35 };
  }).sort((a, b) => b.rate - a.rate);
}

// Everything that stands out, strongest first. kind: "sound", "warm", "cold", "sound warm" or "sound cold".
export function findAll({ sound, heat, align, quiet = 8 }) {
  const out = [];
  if (sound) for (const p of places(sound.maps, sound.contrast, quiet)) {
    const at = heat?.frames.length ? across(p, align, true) : null, h = at && heatAt(heat, at, p.frames.map(i => sound.mapTime[i]));
    out.push({ layer: "sound", u: p.u, v: p.v, t: sound.mapTime[p.best], contrast: p.level, seconds: p.frames.length / 25, loudest: p.loudest, heat: h, seen: !!at,
      kind: h?.diff >= LEAST ? "sound warm" : h?.diff <= -LEAST ? "sound cold" : "sound", at });
  }
  if (heat?.frames.length) {
    const still = atRest(heat.frames).map(x => x * heat.slope + heat.offset);
    for (const s of spots(still, TW, TH)) {
      const twin = out.find(f => f.at && (s.on.has(Math.floor(f.at.v * TH) * TW + Math.floor(f.at.u * TW)) || Math.hypot(f.at.u - s.u, f.at.v - s.v) < 0.06));
      if (twin) continue; // already there with its sound
      const near = heat.frames.reduce((a, f, i) => { const p = Math.floor(s.v * TH) * TW + Math.floor(s.u * TW), d = f[p] * (s.diff > 0 ? 1 : -1); return d > a[0] ? [d, i] : a; }, [-Infinity, 0])[1];
      out.push({ layer: "heat", u: s.u, v: s.v, t: heat.times[near], heat: { diff: s.diff, value: s.value, stood: 0 }, seen: true, kind: s.diff > 0 ? "warm" : "cold" });
    }
  }
  return out;
}
