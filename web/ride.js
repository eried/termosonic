// Where a platform is at each moment, and with it every place inside. platform.js finds it in one picture after the other,
// follow-worker.js does so away from the page. No DOM use, so it runs in Node tests too.
import { placing, turnedBack, times, through, carried, ASIS } from "./analysis.js";
import { STILL } from "./platform.js";

export const EVERY = 0.1; // seconds between two pictures that are compared
const LONG = 1; // seconds without a picture that are filled in, between two where it was seen
export const ONE = placing(ASIS); // nothing moved

// What was found at each moment, in one direction from the start. hold: seconds the last one still counts while more come (Live).
export class Path {
  constructor(t, { way = 1, hold = 0 } = {}) { Object.assign(this, { way, hold, done: false, t: [t], m: [STILL], seen: [true] }); }
  add(t, m, seen) { if ((t - this.t.at(-1)) * this.way <= 0) return; this.t.push(t); this.m.push(m); this.seen.push(seen); }
  // m: the move, seen: whether that is certain, known: false while it is still being worked out.
  at(t) {
    const { way, t: T, m, seen } = this; let a = 0, b = T.length;
    while (a < b) { const k = (a + b) >> 1; if ((T[k] - t) * way <= 1e-6) a = k + 1; else b = k; }
    const i = Math.max(0, a - 1), gone = (t - T[i]) * way, next = i + 1 < T.length;
    if (!next) return this.done || gone <= 1e-6 ? { m: m[i], seen: seen[i] && gone <= 2.5 * EVERY, known: true } : { m: m[i], seen: seen[i] && gone < this.hold, known: this.hold > 0 && gone > LONG };
    const long = (T[i + 1] - T[i]) * way;
    if (gone <= 1e-6) return { m: m[i], seen: seen[i], known: true };
    if (!seen[i] || !seen[i + 1] || long > LONG) return { m: m[i], seen: false, known: true };
    const k = gone / long; return { m: m[i].map((v, n) => v + (m[i + 1][n] - v) * k), seen: true, known: true };
  }
}

// How a shape's middle lies on the wall. layer: how its layer lies there.
export const middle = (s, layer) => through(layer, (s.a.u + s.b.u) / 2 - 0.5, ((s.a.v + s.b.v) / 2 - 0.5) * 0.75);
const slide = (x, y) => [1, 0, x, 0, 1, y, 0, 0, 1];

// A platform from its first moment on. Each stretch starts where it was drawn or put right by hand:
// { t, shape, jump, ahead, back, wall }. ahead, back: its paths. wall(m): such a move as a matrix of the wall.
// jump: it was put on another place, so what is inside goes with it. Else only the frame around the same thing was changed.
export class Ride {
  constructor(parts, layer) { this.parts = parts; this.layer = layer; this.from = []; }
  part(t) { let k = 0; while (k + 1 < this.parts.length && this.parts[k + 1].t <= t + 1e-6) k++; return k; }
  move(k, t) { const p = this.parts[k], r = (t >= p.t || !p.back ? p.ahead : p.back).at(Math.max(t, p.back ? -Infinity : p.t)); return { ...r, w: p.wall(r.m) }; }
  // What stretch k adds to the ones before it. Null while that is still being worked out.
  base(k) {
    if (!k) return ONE;
    if (this.from[k]) return this.from[k];
    const p = this.parts[k], b = this.base(k - 1), r = this.move(k - 1, p.t); if (!b || !r.known) return null;
    let m = times(r.w, b);
    if (p.jump) { const o = middle(this.parts[k - 1].shape, this.layer), was = o && through(r.w, ...o), is = middle(p.shape, this.layer); if (was && is) m = times(slide(is[0] - was[0], is[1] - was[1]), m); }
    return this.from[k] = m;
  }
  // The frame itself at moment t.
  shape(t) { const k = this.part(t), r = this.move(k, t); return { ...carried(this.parts[k].shape, r.w, this.layer), seen: r.seen, known: r.known }; }
  // How the wall moved under the platform since the first moment.
  since(t) { const k = this.part(t), r = this.move(k, t), b = this.base(k); return { w: b && times(r.w, b), seen: r.seen && !!b, known: r.known && !!b }; }
  // A place that was drawn at moment `from`, at moment t.
  carry(s, layer, from, t) {
    const a = this.since(from), b = this.since(t);
    return a.w && b.w ? { ...carried(s, times(b.w, turnedBack(a.w)), layer), seen: b.seen, known: a.known && b.known } : { ...s, seen: false, known: false };
  }
  // Was the middle of s inside the frame then?
  holds(s, layer, t) {
    const r = this.shape(t), p = middle(s, layer), q = p && through(turnedBack(this.layer), ...p); if (!q) return false;
    const du = q[0] + 0.5 - (r.a.u + r.b.u) / 2, dv = q[1] / 0.75 + 0.5 - (r.a.v + r.b.v) / 2, c = Math.cos(-(r.turn || 0)), n = Math.sin(-(r.turn || 0)), x = du * c - dv * 0.75 * n, y = du * n / 0.75 + dv * c, hu = Math.abs(r.a.u - r.b.u) / 2, hv = Math.abs(r.a.v - r.b.v) / 2;
    return r.type === "box" ? Math.abs(x) <= hu && Math.abs(y) <= hv : (x / hu) ** 2 + (y / hv) ** 2 <= 1;
  }
}

// Only a sound picture: goes to the one place that is clearly the loudest, near where it was. Else it waits.
export class Ear {
  constructor(w, h, corners) {
    const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]), mx = Math.max(1.5, (Math.max(...xs) - Math.min(...xs)) * 0.25), my = Math.max(1.5, (Math.max(...ys) - Math.min(...ys)) * 0.25);
    Object.assign(this, { w, h, room: [Math.min(...xs) - mx, Math.max(...xs) + mx, Math.min(...ys) - my, Math.max(...ys) + my], home: null, x: 0, y: 0 });
  }
  step(f, clear) {
    const { w, h } = this, no = { m: [1, 0, this.x, this.y], seen: false }; if (!clear) return no;
    let b = 0; for (let p = 1; p < f.length; p++) if (f[p] > f[b]) b = p;
    const bx = b % w, by = Math.floor(b / w);
    for (let p = 0; p < f.length; p++) if (f[p] > 0.6 * f[b] && Math.hypot(p % w - bx, Math.floor(p / w) - by) > 4) return no; // two that are nearly as loud
    let s = 0, x = 0, y = 0; for (let j = Math.max(0, by - 2); j <= Math.min(h - 1, by + 2); j++) for (let i = Math.max(0, bx - 2); i <= Math.min(w - 1, bx + 2); i++) { const g = f[j * w + i] - 0.5 * f[b]; if (g > 0) { s += g; x += g * i; y += g * j; } }
    x /= s; y /= s;
    if (!this.home) { const [x0, x1, y0, y1] = this.room; if (x < x0 || x > x1 || y < y0 || y > y1) return no; this.home = [x, y]; }
    const dx = x - this.home[0] - this.x, dy = y - this.home[1] - this.y;
    if (Math.hypot(dx, dy) > w * 0.16) return no; // too far to have gone there
    this.x += dx * 0.6; this.y += dy * 0.6;
    return { m: [1, 0, this.x, this.y], seen: true };
  }
}
// From a move in pixels of a picture, w x h, to one of the wall. layer: how that picture lies there.
export const onWall = (w, h, layer) => {
  const n = [1 / w, 0, 0.5 / w - 0.5, 0, 0.75 / h, 0.375 / h - 0.375, 0, 0, 1], a = times(layer, n), b = turnedBack(a);
  return ([c, s, x, y]) => times(a, times([c, -s, x, s, c, y, 0, 0, 1], b));
};
// The corners of a frame in pixels of such a picture.
export const inPixels = (corners, w, h, layer) => { const back = turnedBack(layer); return corners.map(([x, y]) => { const q = through(back, x, y); return q ? [(q[0] + 0.5) * w - 0.5, (q[1] / 0.75 + 0.5) * h - 0.5] : [-9999, -9999]; }); };
export const mostlyIn = (q, w, h) => { let n = 0; for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) { const a = (i + 0.5) / 10, b = (j + 0.5) / 10, [x, y] = [0, 1].map(k => (q[0][k] * (1 - a) + q[1][k] * a) * (1 - b) + (q[3][k] * (1 - a) + q[2][k] * a) * b); if (x >= 0 && y >= 0 && x <= w - 1 && y <= h - 1) n++; } return n >= 85; };
