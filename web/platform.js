// Finds a thing again in every picture, with how far it has moved, turned and grown. No DOM use, so it runs in Node tests too.
// It looks at up to 24 small patches with corners in them. Where most of them agree the thing is found, else it is lost.
// A move is [a, b, x, y]: from the first picture to this one, in pixels: x' = a x - b y + x0, y' = b x + a y + y0.
const MOST = 24, ALIKE = 0.7, NEAR = 1.3; // patches, how alike one must be, and how many pixels it may lie beside the others
export const STILL = [1, 0, 0, 0];
export const go = ([a, b, x, y], [u, v]) => [a * u - b * v + x, b * u + a * v + y];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

function smooth(f, w, h) { // 3 x 3, so that noise is no corner
  const t = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) t[p] = (f[x ? p - 1 : p] + 2 * f[p] + f[x < w - 1 ? p + 1 : p]) / 4;
  for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) out[p] = (t[y ? p - w : p] + 2 * t[p] + t[y < h - 1 ? p + w : p]) / 4;
  return out;
}
function shrink(f, w, h, k) { // the average of every k x k
  if (k === 1) return { f, w, h };
  const W = Math.floor(w / k), H = Math.floor(h / k), out = new Float32Array(W * H);
  for (let y = 0; y < H * k; y++) for (let x = 0; x < W * k; x++) out[Math.floor(y / k) * W + Math.floor(x / k)] += f[y * w + x] / (k * k);
  return { f: out, w: W, h: H };
}
const inside = q => { // four corners, in either direction
  const way = Math.sign(q.reduce((s, p, i) => { const n = q[(i + 1) % 4]; return s + p[0] * n[1] - n[0] * p[1]; }, 0)) || 1;
  return (x, y) => q.every((p, i) => { const n = q[(i + 1) % 4]; return way * ((n[0] - p[0]) * (y - p[1]) - (n[1] - p[1]) * (x - p[0])) >= 0; });
};
// Values at places, without their average and with length 1. Null where a place is outside or all are the same.
function look(f, w, h, xs, ys, out) {
  const n = xs.length; let m = 0, s = 0;
  for (let i = 0; i < n; i++) {
    const x = xs[i], y = ys[i], c = Math.floor(x), r = Math.floor(y);
    if (c < 0 || r < 0 || c > w - 2 || r > h - 2) return null;
    const p = r * w + c, u = x - c, v = y - r;
    m += out[i] = (f[p] * (1 - u) + f[p + 1] * u) * (1 - v) + (f[p + w] * (1 - u) + f[p + w + 1] * u) * v;
  }
  m /= n;
  for (let i = 0; i < n; i++) { out[i] -= m; s += out[i] * out[i]; }
  if (!(s > 1e-9 * n * (1 + m * m))) return null;
  s = Math.sqrt(s); for (let i = 0; i < n; i++) out[i] /= s;
  return out;
}
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
// The move that brings the places `from` to `to`, each as heavy as it says.
function fit(from, to, heavy) {
  let n = 0, x = 0, y = 0, u = 0, v = 0;
  from.forEach((p, i) => { const k = heavy[i]; n += k; x += k * p[0]; y += k * p[1]; u += k * to[i][0]; v += k * to[i][1]; });
  x /= n; y /= n; u /= n; v /= n;
  let d = 0, a = 0, b = 0;
  from.forEach((p, i) => { const k = heavy[i], px = p[0] - x, py = p[1] - y, qx = to[i][0] - u, qy = to[i][1] - v; d += k * (px * px + py * py); a += k * (px * qx + py * qy); b += k * (px * qy - py * qx); });
  a /= d || 1; b /= d || 1;
  return [a, b, u - a * x + b * y, v - b * x - a * y];
}

export class Follower {
  constructor(picture, w, h, corners) {
    const f = smooth(picture, w, h), within = inside(corners), xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
    const x0 = Math.max(0, Math.ceil(Math.min(...xs))), x1 = Math.min(w - 1, Math.floor(Math.max(...xs))), y0 = Math.max(0, Math.ceil(Math.min(...ys))), y1 = Math.min(h - 1, Math.floor(Math.max(...ys)));
    this.w = w; this.h = h; this.at = STILL; this.was = [0, 0]; this.seen = true;
    this.mid = [xs.reduce((a, b) => a + b) / 4, ys.reduce((a, b) => a + b) / 4];
    const wide = Math.max(1, x1 - x0), high = Math.max(1, y1 - y0), area = wide * high, R = this.R = Math.min(wide, high) < 22 ? 3 : 4;
    // Corners: places where the picture changes in both directions. What is in the middle of the frame counts most, as there
    // is often some ground at its sides, and that does not go along.
    const [px, py] = [corners[1], corners[3]].map(q => [q[0] - corners[0][0], q[1] - corners[0][1]]), det = px[0] * py[1] - px[1] * py[0] || 1;
    const heavy = (x, y) => { const u = x - this.mid[0], v = y - this.mid[1], d = 2 * Math.max(Math.abs(u * py[1] - v * py[0]), Math.abs(px[0] * v - px[1] * u)) / Math.abs(det); return clamp(1.8 - 1.7 * d, 0.1, 1); }; // d: 0 in the middle, 1 at the side
    const strong = [];
    for (let y = Math.max(R + 1, y0); y <= Math.min(h - R - 3, y1); y += 2) for (let x = Math.max(R + 1, x0); x <= Math.min(w - R - 3, x1); x += 2) {
      if (!within(x, y)) continue;
      let xx = 0, yy = 0, xy = 0;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const p = (y + j) * w + x + i, dx = f[p + 1] - f[p - 1], dy = f[p + w] - f[p - w]; xx += dx * dx; yy += dy * dy; xy += dx * dy; }
      strong.push([((xx + yy) / 2 - Math.hypot((xx - yy) / 2, xy)) * heavy(x, y), x, y]);
    }
    strong.sort((a, b) => b[0] - a[0] || a[2] - b[2] || a[1] - b[1]);
    const apart = Math.max(R, Math.sqrt(area / MOST) * 0.7); this.patches = [];
    const oi = [], oj = []; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { oi.push(i); oj.push(j); } this.oi = oi; this.oj = oj;
    for (const [s, x, y] of strong) {
      if (this.patches.length === MOST || !(s > strong[0][0] * 0.01)) break;
      if (this.patches.some(p => Math.hypot(p.x - x, p.y - y) < apart)) continue;
      const first = look(f, w, h, oi.map(i => x + i), oj.map(j => y + j), new Float32Array(oi.length));
      if (first) this.patches.push({ x, y, first, late: null, heavy: heavy(x, y), trust: 1 });
    }
    // The whole of it, coarse: tells where to look for the patches.
    this.k = clamp(Math.floor(Math.sqrt(area / 120)), 1, 4);
    const c = shrink(f, w, h, this.k), spots = [], K = this.k;
    for (let y = 0; y < c.h - 1; y++) for (let x = 0; x < c.w - 1; x++) if (within((x + 0.5) * K - 0.5, (y + 0.5) * K - 0.5)) spots.push([(x + 0.5) * K - 0.5, (y + 0.5) * K - 0.5]);
    const skip = Math.max(1, Math.ceil(spots.length / 260)); this.spots = spots.filter((_, i) => i % skip === 0);
    this.first = c; this.whole = this.wholeAt(c, STILL, 0, 0)?.slice() || null;
    this.rough = !(this.patches.length >= 4); // too plain for patches: only its shift is followed
    this.empty = !this.whole;
  }
  wholeAt(c, m, dx, dy) { return this.wholeAround(c, m)(dx, dy); }
  wholeAround(c, m) { // the same for many shifts
    const K = this.k, n = this.spots.length, X = new Float64Array(n), Y = new Float64Array(n), xs = new Float64Array(n), ys = new Float64Array(n), out = new Float32Array(n); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) { const [x, y] = go(m, this.spots[i]); X[i] = (x + 0.5) / K - 0.5; Y[i] = (y + 0.5) / K - 0.5; x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); y0 = Math.min(y0, Y[i]); y1 = Math.max(y1, Y[i]); }
    return (dx, dy) => {
      dx /= K; dy /= K;
      if (n < 9 || x0 + dx < 0 || y0 + dy < 0 || x1 + dx >= c.w - 1 || y1 + dy >= c.h - 1) return null;
      for (let i = 0; i < n; i++) { xs[i] = X[i] + dx; ys[i] = Y[i] + dy; }
      return look(c.f, c.w, c.h, xs, ys, out);
    };
  }
  // The best places for the whole look around move m, not further than `reach` cells. The best first.
  search(c, m, reach, many) {
    const K = this.k, all = [], at = this.wholeAround(c, m);
    for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
      const now = at(i * K, j * K); if (!now) continue;
      all.push([dot(now, this.whole) - 0.08 * Math.hypot(i, j) / (reach || 1), i, j]);
    }
    all.sort((a, b) => b[0] - a[0] || Math.hypot(a[1], a[2]) - Math.hypot(b[1], b[2]) || a[1] - b[1] || a[2] - b[2]);
    const out = [];
    for (const [s, i, j] of all) { if (out.length === many || s < 0.3) break; if (out.every(o => Math.max(Math.abs(o.i - i), Math.abs(o.j - j)) > 2)) out.push({ s, i, j, m: [m[0], m[1], m[2] + i * K, m[3] + j * K] }); }
    return out;
  }
  // Every patch near where move m puts it, up to r pixels away: where it is now, or null. First every second pixel, then all
  // of them around the best place.
  match(f, m, r) {
    const { w, h, oi, oj } = this, n = oi.length, tx = oi.map((i, k) => m[0] * i - m[1] * oj[k]), ty = oi.map((i, k) => m[1] * i + m[0] * oj[k]), xs = new Float64Array(n), ys = new Float64Array(n), now = new Float32Array(n);
    const part = (l, c, n) => { const d = l - 2 * c + n; return l > -1 && n > -1 && d < 0 ? clamp((l - n) / (2 * d), -0.5, 0.5) : 0; };
    return this.patches.map(p => {
      const [x, y] = go(m, [p.x, p.y]);
      const best = like => {
        const known = new Map(), at = (i, j) => {
          const key = i * 1000 + j; let s = known.get(key); if (s !== undefined) return s;
          for (let q = 0; q < n; q++) { xs[q] = x + tx[q] + i; ys[q] = y + ty[q] + j; }
          s = look(f, w, h, xs, ys, now) ? dot(now, like) : -1; known.set(key, s); return s;
        };
        const top = (list) => list.reduce((b, [i, j]) => { const s = at(i, j); return s > b[0] ? [s, i, j] : b; }, [-1, 0, 0]);
        const grid = []; for (let j = -r; j <= r; j += 2) for (let i = -r; i <= r; i += 2) grid.push([i, j]);
        let b = top(grid);
        for (let turn = 0; turn < 2; turn++) { const [, i, j] = b; b = top([[i, j], [i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1], [i - 1, j - 1], [i + 1, j - 1], [i - 1, j + 1], [i + 1, j + 1]].filter(q => Math.abs(q[0]) <= r + 1 && Math.abs(q[1]) <= r + 1)); }
        return b[0] < ALIKE ? null : [x + b[1] + part(at(b[1] - 1, b[2]), b[0], at(b[1] + 1, b[2])), y + b[2] + part(at(b[1], b[2] - 1), b[0], at(b[1], b[2] + 1))];
      };
      return best(p.first) || p.late && best(p.late);
    });
  }
  // The move that most of them agree on. like: the move before, which it may not differ from too much.
  agree(found, like, wild = false) {
    const P = this.patches, n = P.length, size = Math.hypot(like[0], like[1]), turn = Math.atan2(like[1], like[0]); let best = null;
    const heavy = P.map(p => p.heavy * p.trust);
    for (let i = 0; i < n; i++) if (found[i]) for (let j = i + 1; j < n; j++) if (found[j] && Math.hypot(P[i].x - P[j].x, P[i].y - P[j].y) > 2 * this.R) {
      const m = fit([[P[i].x, P[i].y], [P[j].x, P[j].y]], [found[i], found[j]], [1, 1]), grown = Math.hypot(m[0], m[1]) / size, d = Math.atan2(m[1], m[0]) - turn, t = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
      if (grown < 0.8 || grown > 1.25 || t > (wild ? 0.5 : 0.3)) continue;
      let sum = 0; const who = [];
      for (let k = 0; k < n; k++) if (found[k]) { const q = go(m, [P[k].x, P[k].y]); if (Math.hypot(q[0] - found[k][0], q[1] - found[k][1]) < NEAR * 1.5) { sum += heavy[k]; who.push(k); } }
      if (!best || sum > best.sum + 1e-9) best = { sum, who, m };
    }
    if (!best) return null;
    for (let turn = 0; turn < 2; turn++) {
      const m = fit(best.who.map(k => [P[k].x, P[k].y]), best.who.map(k => found[k]), best.who.map(k => heavy[k])), who = [];
      for (let k = 0; k < n; k++) if (found[k]) { const q = go(m, [P[k].x, P[k].y]); if (Math.hypot(q[0] - found[k][0], q[1] - found[k][1]) < NEAR) who.push(k); }
      if (who.length < 3) break;
      best = { m, who, sum: who.reduce((s, k) => s + heavy[k], 0) };
    }
    return best;
  }
  // Before it is searched for everywhere: what did not go along, such as the ground beside it, is no part of it.
  onlyItself() {
    const P = this.patches, near = ([x, y]) => P.reduce((b, p) => Math.hypot(p.x - x, p.y - y) < Math.hypot(b.x - x, b.y - y) ? p : b);
    if (this.rough || P.every(p => p.trust > 0.4)) return;
    const all = this.spots, own = all.filter(q => near(q).trust > 0.4); if (own.length < 25) return;
    this.spots = own; const w = this.wholeAt(this.first, STILL, 0, 0); if (w) this.whole = w.slice(); else this.spots = all;
  }
  *starts(c, goesOn) { // where to look, the most likely first. The search is only done when it is needed
    if (this.seen) { yield this.at; if (Math.hypot(...this.was) > 1) yield goesOn; }
    for (const x of this.seen ? this.search(c, goesOn, Math.ceil(Math.max(12, this.w * 0.09) / this.k), 2) : this.search(c, this.at, Math.ceil(Math.max(this.w, this.h) / this.k), 4)) yield x.m;
  }
  step(picture) {
    const { w, h } = this;
    if (this.empty) return { m: this.at, seen: this.seen = false };
    const f = smooth(picture, w, h), c = shrink(f, w, h, this.k), was = this.seen, all = Math.ceil(Math.max(w, h) / this.k);
    const goesOn = [this.at[0], this.at[1], this.at[2] + this.was[0], this.at[3] + this.was[1]];
    let best = null;
    if (this.rough) {
      // Its shift only. To count as found it must stand out from every other place around.
      const list = was ? this.search(c, goesOn, Math.ceil(Math.max(12, w * 0.09) / this.k), 2) : this.search(c, this.at, all, 2);
      const need = was ? 0.72 : 0.85; if (list[0]?.s > need && !(list[1]?.s > list[0].s - 0.05)) best = { m: this.fine(c, list[0].m) };
    } else {
      const least = this.patches.reduce((n, p) => n + p.heavy * p.trust, 0) * (was ? 0.3 : 0.45);
      for (const m of this.starts(c, goesOn)) {
        const a = this.agree(this.match(f, m, this.k + 2 & ~1), m, !was); if (!a || best && a.sum <= best.sum + 1e-9) continue;
        if (a.who.length >= 3) best = a;
        if (best && best.who.length >= this.patches.length * 0.7) break; // no better one to be had
      }
      if (best) { const again = this.agree(this.match(f, best.m, 2), best.m); if (again && again.sum >= best.sum * 0.9) best = again; }
      if (best && (best.who.length < (was ? 4 : 5) || best.sum < least)) best = null;
    }
    if (!best) { if (was) this.onlyItself(); this.was = [0, 0]; return { m: this.at, seen: this.seen = false }; }
    if (best.who) {
      const { oi, oj } = this, m = best.m, on = new Set(best.who);
      this.patches.forEach((p, k) => {
        p.trust = clamp(p.trust * 0.85 + (on.has(k) ? 0.15 : 0), 0.05, 1); // what does not go along, such as the ground beside it, counts less and less
        if (!on.has(k)) return;
        const [x, y] = go(m, [p.x, p.y]), now = look(f, w, h, oi.map((i, q) => x + m[0] * i - m[1] * oj[q]), oi.map((i, q) => y + m[1] * i + m[0] * oj[q]), new Float32Array(oi.length));
        if (now) p.late = now; // it may change slowly, for example get warmer
      });
    }
    const a = go(this.at, this.mid), b = go(best.m, this.mid);
    this.was = was ? [b[0] - a[0], b[1] - a[1]] : [0, 0]; this.at = best.m;
    return { m: best.m, seen: this.seen = true };
  }
  fine(c, m) { // between the coarse cells
    const s = (x, y) => { const v = this.wholeAt(c, m, x, y); return v ? dot(v, this.whole) : -1; }, K = this.k, o = s(0, 0), part = (l, n) => { const d = l - 2 * o + n; return d < 0 && l > -1 && n > -1 ? clamp((l - n) / (2 * d), -0.5, 0.5) * K : 0; };
    return [m[0], m[1], m[2] + part(s(-K, 0), s(K, 0)), m[3] + part(s(0, -K), s(0, K))];
  }
}
