// Offline tests of following a platform, with made-up pictures.
import test from "node:test";
import assert from "node:assert/strict";
import { Follower, go } from "../web/platform.js";

const W = 320, H = 240, box = [[60, 80], [140, 80], [140, 130], [60, 130]];
const random = seed => () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
function pattern(seed, w, h, cell) { // plates of different brightness
  const r = random(seed), W = Math.ceil(w / cell) + 1, v = Float32Array.from({ length: W * (Math.ceil(h / cell) + 1) }, () => 40 + 170 * r());
  return (x, y) => x < 0 || y < 0 || x >= w || y >= h ? null : v[Math.floor(y / cell) * W + Math.floor(x / cell)];
}
const ground = pattern(77, W, H, 23), plate = pattern(5, 80, 50, 9);
// The platform lies at 60, 80 at first. m: how it has moved since. cover: a hand from x to x.
function picture(m, { grain = 6, seed = 1, cover = null, light = 1, back = ground, thing = plate } = {}) {
  const r = random(seed * 7919 + 3), f = new Float32Array(W * H), d = m[0] ** 2 + m[1] ** 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0;
    for (const [i, j] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) {
      const X = x + i - m[2], Y = y + j - m[3], u = (m[0] * X + m[1] * Y) / d, v = (-m[1] * X + m[0] * Y) / d;
      s += (cover && x > cover[0] && x < cover[1] ? 120 : thing?.(u - 60, v - 80) ?? back(x, y)) / 4;
    }
    f[y * W + x] = s * light + grain * (r() + r() - 1);
  }
  return f;
}
const moveOf = (dx, dy, turn = 0, size = 1) => { const a = size * Math.cos(turn), b = size * Math.sin(turn), [x, y] = [100, 105]; return [a, b, x + dx - a * x + b * y, y + dy - b * x - a * y]; }; // about its middle
const off = (m, n) => Math.max(...[...box, [100, 105]].map(p => { const a = go(m, p), b = go(n, p); return Math.hypot(a[0] - b[0], a[1] - b[1]); }));
function run(moves, how = () => ({})) {
  const f = new Follower(picture(moves[0], { seed: 1, ...how(0) }), W, H, box);
  return moves.slice(1).map((m, i) => ({ ...f.step(picture(m, { seed: i + 2, ...how(i + 1) })), truth: m }));
}

test("a platform that slides is followed to a pixel", () => {
  const out = run(Array.from({ length: 40 }, (_, i) => moveOf(4 * i, 25 * Math.sin(i / 6))));
  for (const [i, o] of out.entries()) { assert.ok(o.seen, `seen at ${i + 1}`); assert.ok(off(o.m, o.truth) < 1, `${i + 1}: ${off(o.m, o.truth).toFixed(2)}`); }
});
test("so is one that turns and comes closer", () => {
  const out = run(Array.from({ length: 40 }, (_, i) => moveOf(2 * i, i / 2, i * 0.03, 1 + i * 0.015)));
  for (const [i, o] of out.entries()) { assert.ok(o.seen, `seen at ${i + 1}`); assert.ok(off(o.m, o.truth) < 1.5, `${i + 1}: ${off(o.m, o.truth).toFixed(2)}`); }
});
test("a fast start and stop", () => {
  const xs = [0, 0, 0, 22, 44, 66, 66, 66, 40, 14], out = run(xs.map(x => moveOf(x, 0)));
  for (const o of out) assert.ok(o.seen && off(o.m, o.truth) < 1);
});
test("covered: lost, stays where it was, and is found again somewhere else", () => {
  const xs = Array.from({ length: 30 }, (_, i) => i < 10 ? 2 * i : i < 18 ? 20 : 70), out = run(xs.map(x => moveOf(x, 0)), i => i >= 10 && i < 18 ? { thing: null } : {});
  for (let i = 10; i < 17; i++) { assert.equal(out[i].seen, false, `lost at ${i + 1}`); assert.ok(off(out[i].m, moveOf(18, 0)) < 1); }
  for (let i = 18; i < 29; i++) assert.ok(out[i].seen && off(out[i].m, out[i].truth) < 1, `back at ${i + 1}`);
});
test("a hand over a third of it does not matter", () => {
  const out = run(Array.from({ length: 20 }, (_, i) => moveOf(3 * i, 0)), i => i > 5 && i < 12 ? { cover: [60 + 3 * i, 88 + 3 * i] } : {});
  for (const o of out) assert.ok(o.seen && off(o.m, o.truth) < 1.2);
});
test("only noise: it never moves", () => {
  for (const seed of [1, 2, 3]) {
    const flat = () => 100, out = run(Array.from({ length: 40 }, () => moveOf(0, 0)), i => ({ thing: null, back: flat, grain: 20, seed: seed * 1000 + i }));
    for (const o of out) assert.ok(!o.seen && off(o.m, moveOf(0, 0)) < 1e-9);
  }
});
test("nothing at all: lost at once", () => {
  const f = new Follower(new Float32Array(W * H).fill(7), W, H, box);
  assert.equal(f.step(new Float32Array(W * H).fill(7)).seen, false);
});
test("ground inside the box does not hold it back", () => {
  const wide = [[45, 68], [155, 68], [155, 142], [45, 142]], f = new Follower(picture(moveOf(0, 0)), W, H, wide); // half of the box is ground
  for (let i = 1; i < 30; i++) { const m = moveOf(3 * i, i), o = f.step(picture(m, { seed: i })); assert.ok(o.seen && off(o.m, m) < 1.5, `${i}: ${off(o.m, m).toFixed(2)}`); }
});
test("half ground, then covered: it is still found again", () => {
  const wide = [[45, 68], [155, 68], [155, 142], [45, 142]], f = new Follower(picture(moveOf(0, 0)), W, H, wide), x = i => i < 14 ? 4 * i : 90, gone = i => i >= 14 && i < 20;
  for (let i = 1; i < 30; i++) { const m = moveOf(x(i), i < 14 ? i : 40), o = f.step(picture(m, { seed: i, ...(gone(i) ? { thing: null } : {}) })); if (gone(i)) assert.equal(o.seen, false, `lost at ${i}`); else assert.ok(o.seen && off(o.m, m) < 1.5, `${i}: ${o.seen} ${off(o.m, m).toFixed(2)}`); }
});
test("loud ground around a quiet platform: it goes with the platform", () => {
  const rough = pattern(31, W, H, 7), calm = (x, y) => { const v = plate(x, y); return v === null ? null : 120 + (v - 125) * 0.45; }, how = { back: rough, thing: calm };
  for (const wide of [[[52, 74], [148, 74], [148, 136], [52, 136]], [[44, 70], [156, 70], [156, 140], [44, 140]]]) {
    const f = new Follower(picture(moveOf(0, 0), how), W, H, wide);
    for (let i = 1; i < 30; i++) { const m = moveOf(3 * i, 10 * Math.sin(i / 5), i * 0.01), o = f.step(picture(m, { ...how, seed: i })); assert.ok(o.seen && off(o.m, m) < 1.5, `${i}: ${o.seen} ${off(o.m, m).toFixed(2)}`); }
  }
});
test("a frame that sticks out of the picture", () => {
  const f = new Follower(picture(moveOf(150, 0)), W, H, [[208, 78], [330, 78], [330, 132], [208, 132]]);
  for (let i = 1; i < 15; i++) { const m = moveOf(150 - 4 * i, 0), o = f.step(picture(m, { seed: i })), a = go(o.m, [250, 105]); assert.ok(o.seen && Math.abs(a[0] - 250 + 4 * i) < 1.5, `${i}: ${o.seen} ${a}`); }
});
test("light that changes does not matter", () => {
  const out = run(Array.from({ length: 30 }, (_, i) => moveOf(3 * i, 0)), i => ({ light: 1 - i * 0.02 }));
  for (const o of out) assert.ok(o.seen && off(o.m, o.truth) < 1);
});
test("a plain warm spot in a heat picture: its shift", () => {
  const spot = (x, y, seed) => { const r = random(seed + 9), f = new Float32Array(256 * 192); for (let j = 0; j < 192; j++) for (let i = 0; i < 256; i++) f[j * 256 + i] = 2000 + 400 * Math.exp(-((i - x) ** 2 + (j - y) ** 2) / 200) + 6 * r(); return f; };
  const f = new Follower(spot(80, 90, 1), 256, 192, [[55, 65], [105, 65], [105, 115], [55, 115]]);
  for (let i = 1; i < 40; i++) { const o = f.step(spot(80 + 2 * i, 90 + i / 2, i + 1)), [x, y] = go(o.m, [80, 90]); assert.ok(o.seen && Math.hypot(x - 80 - 2 * i, y - 90 - i / 2) < 2, `${i}: ${x.toFixed(1)}, ${y.toFixed(1)} ${o.seen}`); }
});
test("the same pictures give the same path", () => {
  const moves = Array.from({ length: 15 }, (_, i) => moveOf(3 * i, i, i * 0.02));
  assert.deepEqual(run(moves), run(moves));
});
test("two that look alike: it stays with its own", () => {
  const two = (x, y) => plate(x, y) ?? plate(x - 100, y), out = run(Array.from({ length: 25 }, (_, i) => moveOf(2 * i, 0)), () => ({ thing: two }));
  for (const o of out) assert.ok(o.seen && off(o.m, o.truth) < 1);
});
