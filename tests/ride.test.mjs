// Offline tests of what rides on a platform, with made-up paths.
import test from "node:test";
import assert from "node:assert/strict";
import * as A from "../web/analysis.js";
import { Path, Ride, Ear, onWall, inPixels, mostlyIn, ONE, middle } from "../web/ride.js";

const near = (x, y, e = 1e-6) => assert.ok(Math.abs(x - y) <= e, `${x} is not ${y}`), W = 320, H = 240, flat = A.placing(A.ASIS), wall = onWall(W, H, flat);
const box = (u, v, r = 0.1, more = {}) => ({ type: "box", a: { u: u - r, v: v - r }, b: { u: u + r, v: v + r }, ...more }), mid = s => [(s.a.u + s.b.u) / 2, (s.a.v + s.b.v) / 2];
const path = (from, list, done = true) => { const p = new Path(from); list.forEach(([t, m, seen = true]) => p.add(t, m, seen)); p.done = done; return p; };
const steady = (from, to, perSecond) => path(from, Array.from({ length: Math.round((to - from) * 10) }, (_, i) => [from + (i + 1) / 10, [1, 0, perSecond * (i + 1) / 10, 0]]));

test("between two pictures it is filled in, in a gap it is not", () => {
  const p = path(0, [[0.1, [1, 0, 10, 0]], [0.2, [1, 0, 10, 0], false], [0.3, [1, 0, 30, 0]], [2, [1, 0, 40, 0]]]);
  near(p.at(0.05).m[2], 5); assert.deepEqual([p.at(0.05).seen, p.at(0.15).seen, p.at(0.25).seen, p.at(0.3).seen, p.at(1).seen], [true, false, false, true, false]);
  assert.deepEqual([p.at(2.1).seen, p.at(3).seen, p.at(3).known], [true, false, true]);
  const back = new Path(5, { way: -1 }); back.add(4.9, [1, 0, -4, 0], true); near(back.at(4.95).m[2], -2); assert.equal(back.at(4).known, false);
  const live = new Path(0, { hold: 0.6 }); live.add(0.1, [1, 0, 3, 0], true); assert.deepEqual([live.at(0.4).seen, live.at(0.4).known, live.at(1.5).seen, live.at(1.5).known], [true, false, false, true]);
});
test("two motors on one platform keep their distance, whatever it does", () => {
  const turn = i => { const a = Math.cos(i * 0.05), b = Math.sin(i * 0.05); return [a, b, 160 - a * 160 + b * 120 + i, 120 - b * 160 - a * 120]; };
  const r = new Ride([{ t: 0, shape: box(0.5, 0.5, 0.2), ahead: path(0, Array.from({ length: 50 }, (_, i) => [(i + 1) / 10, turn(i + 1)])), wall }], flat);
  const one = box(0.42, 0.5, 0.02), two = box(0.58, 0.5, 0.02), gap = t => { const [p, q] = [one, two].map(s => middle(r.carry(s, flat, 0, t), flat)); return Math.hypot(p[0] - q[0], p[1] - q[1]); };
  assert.ok(r.holds(one, flat, 0) && r.holds(two, flat, 0) && !r.holds(box(0.8, 0.5), flat, 0));
  for (const t of [0, 1, 2.35, 5]) near(gap(t), 0.16, 1e-3);
  near(r.carry(one, flat, 0, 4).turn, 2, 1e-6);
});
test("a place drawn later rides from there, also back in time, and on another layer", () => {
  const heat = A.placing({ x: 0.05, y: 0.02, size: 0.7, angle: 0, pull: null });
  const r = new Ride([{ t: 2, shape: box(0.5, 0.5, 0.2), ahead: steady(2, 5, 32), back: path(2, []), wall }], flat);
  r.parts[0].back = (() => { const p = new Path(2, { way: -1 }); for (let i = 1; i <= 20; i++) p.add(2 - i / 10, [1, 0, -3.2 * i, 0], true); p.done = true; return p; })();
  near(mid(r.shape(3))[0], 0.6); near(mid(r.shape(1))[0], 0.4);
  const s = box(0.4, 0.5, 0.02), at = t => middle(r.carry(s, heat, 3, t), heat)[0]; near(at(4) - at(3), 0.1, 1e-6); near(at(1) - at(3), -0.2, 1e-6);
});
test("put right by hand: from that moment on, and what is inside goes with it", () => {
  const lost = path(0, [...Array.from({ length: 10 }, (_, i) => [(i + 1) / 10, [1, 0, 3.2 * (i + 1), 0]]), ...Array.from({ length: 20 }, (_, i) => [1.1 + i / 10, [1, 0, 32, 0], false])]);
  const r = new Ride([{ t: 0, shape: box(0.3, 0.5), ahead: lost, wall }, { t: 2, shape: box(0.7, 0.5), jump: true, ahead: steady(2, 4, 32), wall }], flat), s = box(0.32, 0.52, 0.02);
  near(mid(r.carry(s, flat, 0, 1))[0], 0.42); assert.equal(r.carry(s, flat, 0, 1.5).seen, false);
  near(mid(r.carry(s, flat, 0, 2))[0], 0.72); near(mid(r.carry(s, flat, 0, 3))[0], 0.82); near(mid(r.shape(0.5))[0], 0.35);
});
test("only the frame was changed: what is inside stays on its spot", () => {
  const r = new Ride([{ t: 0, shape: box(0.3, 0.5), ahead: steady(0, 4, 32), wall }, { t: 2, shape: box(0.53, 0.5, 0.15), jump: false, ahead: steady(2, 4, 32), wall }], flat), s = box(0.32, 0.52, 0.02);
  near(mid(r.carry(s, flat, 0, 2))[0], 0.52); near(mid(r.carry(s, flat, 0, 3))[0], 0.62); near(mid(r.shape(3))[0], 0.63);
});
test("nothing is told while a path is still being worked out", () => {
  const r = new Ride([{ t: 0, shape: box(0.3, 0.5), ahead: path(0, [[0.1, [1, 0, 1, 0]]], false), wall }, { t: 2, shape: box(0.5, 0.5), ahead: steady(2, 3, 1), wall }], flat);
  assert.equal(r.carry(box(0.3, 0.5, 0.01), flat, 0, 2.5).known, false); assert.equal(r.shape(2.5).known, true); assert.equal(r.shape(1).known, false);
});
test("by sound: only one clear source is followed, and never noise", () => {
  const w = 32, h = 24, map = (...at) => { const f = new Float32Array(w * h).fill(1); for (const [x, y, v] of at) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) f[j * w + i] += v * Math.exp(-((i - x) ** 2 + (j - y) ** 2) / 3); return f; }, corners = [[8, 8], [12, 8], [12, 12], [8, 12]];
  const e = new Ear(w, h, corners); let o; for (let i = 0; i < 40; i++) o = e.step(map([10 + i * 0.3, 10, 100]), true);
  assert.ok(o.seen); near(o.m[2], 11.7, 0.5);
  assert.equal(e.step(map([21.7, 10, 100], [5, 18, 90]), true).seen, false); assert.equal(e.step(map([4, 20, 100]), true).seen, false);
  const n = new Ear(w, h, corners); for (let i = 0; i < 100; i++) { const r = n.step(Float32Array.from({ length: w * h }, (_, p) => 1 + Math.sin(p * 12.9898 + i * 78.233) * 0.4), false); assert.ok(!r.seen && !r.m[2] && !r.m[3]); }
});
test("a frame in the pixels of another picture", () => {
  const at = A.placing({ x: 0.1, y: 0, size: 0.5, angle: 0, pull: null }), q = inPixels([[0.1, 0], [0.35, 0], [0.35, 0.1875], [0.1, 0.1875]], W, H, at);
  near(q[0][0], 159.5); near(q[1][0], 319.5); near(q[2][1], 239.5); assert.ok(mostlyIn(q, W, H)); assert.equal(mostlyIn(q.map(([x, y]) => [x + 60, y]), W, H), false);
  onWall(W, H, at)([1, 0, 0, 0]).forEach((v, i, m) => near(v / m[8], ONE[i], 1e-9));
});
