// Offline tests of measuring, colours, alignment, export and the video maker, with made-up data.
import test from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as a from "../web/analysis.js";
import * as x from "../web/mix.js";
import * as p from "../web/palettes.js";
import * as D from "../web/decode.js";
import { mp4 } from "../web/mp4.js";
import { stateAt, mixPose, filmLength, seenFrom } from "../web/film.js";
import { FOV, middle, needs } from "../web/fit.js";

const near = (x, y, e = 1e-6) => assert.ok(Math.abs(x - y) <= e, `${x} is not ${y}`);

test("shapes cover the right cells, and their numbers are right", () => {
  const f = Float32Array.from({ length: 100 }, (_, i) => i), get = i => f[i];
  const box = a.cells({ type: "box", a: { u: 0.45, v: 0.35 }, b: { u: 0.25, v: 0.15 } }, 10, 10); // drawn from the other corner
  assert.deepEqual(box, [12, 13, 14, 22, 23, 24, 32, 33, 34]);
  const s = a.stats(box, get);
  assert.deepEqual([s.min, s.max, s.avg, s.atMin, s.atMax], [12, 34, 23, 12, 34]);
  assert.deepEqual(a.cells({ type: "point", a: { u: 0.99, v: 1 } }, 10, 10), [99]);
  assert.deepEqual(a.cells({ type: "line", a: { u: 0.05, v: 0.05 }, b: { u: 0.35, v: 0.05 } }, 10, 10), [0, 1, 2, 3]);
  assert.equal(a.cells({ type: "ellipse", a: { u: 0, v: 0 }, b: { u: 0.29, v: 0.29 } }, 10, 10).length, 9);
  assert.equal(a.cells({ type: "ellipse", a: { u: 0, v: 0 }, b: { u: 0.99, v: 0.99 } }, 10, 10).includes(0), false);
  assert.ok(Number.isNaN(a.stats([1], () => NaN).max));
});

test("a shape that is carried along turns, grows and leaves the picture", () => {
  const box = { type: "box", a: { u: 0.4, v: 0.45 }, b: { u: 0.6, v: 0.55 } }, W = 80, H = 60, at = a.placing({ x: 0.1, y: 0.05, size: 0.8, angle: 0.2, pull: null }), still = a.carried(box, a.placing(a.ASIS), at);
  near(still.a.u, 0.4); near(still.b.v, 0.55); near(still.turn, 0);
  assert.deepEqual(a.cells({ ...still, turn: 0 }, W, H), a.cells({ ...box, free: true }, W, H));
  const quarter = a.carried(box, a.placing({ ...a.ASIS, angle: Math.PI / 2 }), a.placing(a.ASIS)), list = a.cells(quarter, W, H), xs = list.map(p => p % W), ys = list.map(p => Math.floor(p / W)); // about the middle of the picture
  near(quarter.turn, Math.PI / 2);
  assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 6) <= 1 && Math.abs(Math.max(...ys) - Math.min(...ys) - 16) <= 1, "stands upright");
  const other = a.cellsOver(quarter, W, H, a.ASIS, false), both = other.filter(p => list.includes(p)); assert.ok(both.length === other.length && list.length < other.length * 1.5);
  const line = a.outline(quarter); near(line[0].u, 0.5 + 0.0375, 1e-6); assert.equal(line.length, 52);
  const big = a.carried(box, a.placing({ ...a.ASIS, size: 2 }), a.placing(a.ASIS)); near(big.b.u - big.a.u, 0.4);
  const gone = a.placing({ ...a.ASIS, x: 2 }); for (const type of ["box", "ellipse", "point", "line"]) assert.deepEqual(a.cells(a.carried({ ...box, type }, gone, a.placing(a.ASIS)), W, H), [], type);
  const [o, q] = a.pulled({ u: 0.3, v: 0.3 }, { u: 0.5, v: 0.6 }, 0.4), rim = a.outline({ type: "box", a: o, b: q, turn: 0.4 }); near(rim[0].u, 0.3); near(rim[0].v, 0.3); near(rim[26].u, 0.5); near(rim[26].v, 0.6);
});

test("filters hide what is asked and drop lonely pixels", () => {
  const v = Float32Array.from({ length: 100 }, (_, i) => i % 10 < 5 ? 20 : 30), out = new Uint8Array(100);
  v[12] = 30;
  a.maskOf(v, 10, 10, out, { lo: 25 });
  assert.deepEqual([out[12], out[42], out[47]], [0, 0, 255]);
  a.maskOf(v, 10, 10, out, { still: new Float32Array(100).fill(20) }); assert.deepEqual([out[42], out[47]], [0, 255]);
  a.maskOf(v, 10, 10, out, { inside: [...v.keys()].filter(i => i < 50) }); assert.deepEqual([out[22], out[72]], [255, 0]);
  assert.deepEqual([...a.atRest([[1, 5], [1, 6], [9, 7]].map(x => Uint16Array.from(x)))], [1, 6]);
});

test("a place keeps its meaning between the layers", () => {
  const align = { x: -0.06, y: 0.07, size: 0.55, angle: 0.1 }, p = { u: 0.3, v: 0.8 }, q = a.across(p, align, false), back = a.across(q, align, true);
  near(back.u, p.u, 1e-9); near(back.v, p.v, 1e-9);
  const mid = a.across({ u: 0.5, v: 0.5 }, align, false); near(mid.u, 0.44, 1e-9); near(mid.v, 0.5 + 0.07 / 0.75, 1e-9);
  assert.equal(a.across({ u: 0.99, v: 0.02 }, align, true), null);
});

test("alarm periods join short breaks", () => {
  const on = [0, 1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1];
  assert.deepEqual(a.periods(on.length, i => i / 10, i => on[i]), [[0.1, 0.4], [1.2, 1.2]]);
});

test("enhancing lowers noise, keeps the level and does not smear a moving thing", () => {
  let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5, w = 40, h = 30;
  const frames = Array.from({ length: 10 }, (_, k) => Uint16Array.from({ length: w * h }, (_, i) => (i % w === k + 5 ? 3000 : 1000) + Math.round(rnd() * 10))), out = new Float32Array(w * h);
  a.enhance(frames, 9, 10, 0, w, h, out);
  const list = [...out.keys()].filter(i => i % w > 20), sd = f => { const m = list.reduce((s, i) => s + f[i], 0) / list.length; return [m, Math.sqrt(list.reduce((s, i) => s + (f[i] - m) ** 2, 0) / list.length)]; };
  const [m0, s0] = sd(frames[9]), [m1, s1] = sd(out);
  near(m0, m1, 1); assert.ok(s1 < s0 * 0.45, `${s1} against ${s0}`);
  assert.ok(out[14] > 2990 && out[13] < 1010);
});

test("the alignment is found again", () => {
  const size = { hw: 256, hh: 192, cw: 160, ch: 120 }, want = { x: -0.06, y: 0.07, size: 0.56, angle: 0.1 }, pairs = [];
  for (let n = 0; n < 8; n++) {
    const heat = new Float32Array(256 * 192), camera = new Float32Array(160 * 120), blob = (u, v) => Math.hypot((u - 0.2 - 0.08 * n) * 1.3, (v - 0.3 - 0.05 * n) * 0.8) < 0.12 || (Math.abs(u - 0.5) < 0.05 + 0.02 * n && Math.abs(v - 0.8) < 0.07);
    for (let y = 0; y < 192; y++) for (let x = 0; x < 256; x++) heat[y * 256 + x] = blob((x + 0.5) / 256, (y + 0.5) / 192) ? 1 : 0;
    for (let y = 0; y < 120; y++) for (let x = 0; x < 160; x++) {
      const dx = (x + 0.5) / 160 - 0.5 - want.x, dy = ((y + 0.5) / 120 - 0.5) * 0.75 - want.y, c = Math.cos(want.angle) / want.size, s = Math.sin(want.angle) / want.size;
      camera[y * 160 + x] = blob(c * dx + s * dy + 0.5, (c * dy - s * dx) / 0.75 + 0.5) ? 1 : 0;
    }
    pairs.push({ heat, camera });
  }
  const r = a.fitAlign(pairs, { x: 0, y: 0, size: 0.76, angle: 0 }, size);
  assert.ok(r.overlap > 0.93, `overlap ${r.overlap}`);
  near(r.x, want.x, 0.01); near(r.y, want.y, 0.01); near(r.size, want.size, 0.015); near(r.angle, want.angle, 0.03);
});

test("a pulled corner lands where it was put, and the way back is exact", () => {
  const pull = [[0, 0], [0.1, -0.04], [0, 0], [-0.05, 0.06]], align = { x: 0.02, y: -0.03, size: 0.7, angle: 0.2, pull }, m = a.placing(align), plain = a.placing({ ...align, pull: null });
  a.CORNERS.forEach(([x, y], i) => { const got = a.through(m, x, y), want = a.through(plain, x + pull[i][0], y + pull[i][1]); near(got[0], want[0], 1e-9); near(got[1], want[1], 1e-9); });
  for (const p of [{ u: 0.3, v: 0.6 }, { u: 0.9, v: 0.1 }]) { const q = a.across(a.across(p, align, false), align, true); near(q.u, p.u, 1e-9); near(q.v, p.v, 1e-9); }
  assert.ok(a.holds(pull)); assert.ok(!a.holds([[0, 0], [-0.9, 0.5], [0, 0], [0, 0]]));
});

test("a tilted picture is found with its corners, and a straight one keeps them", () => {
  const size = { hw: 256, hh: 192, cw: 160, ch: 120 }, make = want => { const way = a.bridge(want, true), pairs = [];
    for (let n = 0; n < 12; n++) {
      const heat = new Float32Array(256 * 192), camera = new Float32Array(160 * 120), blob = (u, v) => Math.hypot(u - 0.15 - 0.06 * n, (v - 0.2 - 0.05 * ((n * 5) % 12)) * 0.75) < 0.1 || (Math.abs(u - 0.85 + 0.05 * n) < 0.06 && Math.abs(v - 0.85) < 0.09);
      for (let y = 0; y < 192; y++) for (let x = 0; x < 256; x++) heat[y * 256 + x] = +blob((x + 0.5) / 256, (y + 0.5) / 192);
      for (let y = 0; y < 120; y++) for (let x = 0; x < 160; x++) { const q = way((x + 0.5) / 160, (y + 0.5) / 120); camera[y * 160 + x] = +!!(q && blob(q.u, q.v)); }
      pairs.push({ heat, camera });
    } return pairs; };
  const straight = { x: 0.03, y: -0.02, size: 0.7, angle: 0.05 }, tilted = { ...straight, pull: [[0.1, 0.1], [0, 0], [0, 0], [0.1, -0.1]] }, start = { x: 0, y: 0, size: 0.6, angle: 0 };
  const off = (f, w) => Math.max(...a.CORNERS.map(([x, y]) => { const p = a.through(a.placing(f), x, y), q = a.through(a.placing(w), x, y); return Math.hypot(p[0] - q[0], p[1] - q[1]); }));
  const one = a.fitAlign(make(straight), start, size), two = a.fitAlign(make(tilted), start, size);
  assert.ok(off(one, straight) < 0.015, `straight ${off(one, straight)}`); assert.ok(!one.pull, "straight stays straight");
  assert.ok(two.pull && off(two, tilted) < 0.012, `tilted ${off(two, tilted)}`); // parts of the width, at the worst corner
});

test("mixing: formulas, typed ones too, and looking up the other layer", () => {
  near(x.FORMULAS.and.f(0.25, 1), 0.5, 1e-9); near(x.FORMULAS.heat.f(0.8, 0.5), 0.4, 1e-9); assert.deepEqual(x.weights(0.5), [1, 1]); assert.deepEqual(x.weights(1), [0, 1]);
  for (const [t, v] of [["h*s", 0.1], ["h + s * 2", 1.2], ["-h^2 + 1", 0.96], ["max(h, s) - .1", 0.4], ["√(h×s)", Math.sqrt(0.1)], ["1 - 0.2 - 0.3", 0.5], ["(h+s)/2", 0.35], ["pow(s, 2)", 0.25]]) near(x.formula(t)(0.2, 0.5), v, 1e-9);
  for (const t of ["", "h s", "h*(s", "alert(1)", "constructor", "h +", "min(h)", "x"]) assert.throws(() => x.formula(t), t);
  assert.throws(() => x.formula("(h>0.5)*s"), /">" does not fit/); assert.throws(() => x.formula("h*(s"), /"\)" is missing/);
  const at = x.lookup(4, 3, 32, 24, (u, v) => u < 0.5 ? { u, v } : null), v = Float32Array.from({ length: 768 }, (_, i) => i % 32);
  near(x.sample(v, 32, 24, at[0], at[1]), 3.5, 1e-5); assert.equal(at[6], -1);
});

test("palettes: enough of them, steps, two palettes and reversing", () => {
  assert.ok(Object.keys(p.PALETTES).length >= 50);
  const bw = p.PALETTES.White, at = (t, i) => t[i * 4];
  const plain = p.table(bw), steps = p.table(bw, { steps: 3 }), two = p.table(bw, { split: 0.5, second: p.fromHex(["#ff0000", "#ff0000"]) });
  assert.deepEqual([at(plain, 0), at(plain, p.SIZE - 1)], [0, 255]);
  assert.equal(new Set(Array.from({ length: p.SIZE }, (_, i) => at(steps, i))).size, 3);
  assert.deepEqual([...two.slice(-4)], [255, 0, 0, 255]); assert.equal(two[(p.SIZE / 2 - 2) * 4 + 1] > 250, true);
  assert.equal(at(p.table(p.PALETTES["White, reversed"]), 0), 255);
  assert.ok(at(p.table(bw, { bend: 0.5 }), 512) > at(plain, 512));
});

const key = (v, t, extra = {}) => ({ v, t, move: "smooth", kind: "sound", height: 1, look: { heat: 0, spread: 0 }, pose: { look: [0, 0, 0], from: [0, 0, 4] }, ...extra });
test("keyframes: speed, still, cut and camera on an arc", () => {
  const keys = [key(0, 2), key(4, 4, { look: { heat: 1, spread: 1 }, pose: { look: [1, 0, 0], from: [4, 0, 0] }, kind: "heat" }), key(6, 4, { kind: "heat" }), key(8, 20, { move: "cut" })];
  near(stateAt(keys, 1).t, 2.5); near(stateAt(keys, 5).t, 4); near(stateAt(keys, 7).t, 5); near(stateAt(keys, 8).t, 20); near(stateAt(keys, 99).t, 20);
  const mid = stateAt(keys, 2);
  near(mid.look.heat, 0.5); near(mid.pose.look[0], 0.5); near(Math.hypot(...mid.pose.from), 4); near(mid.pose.from[0], mid.pose.from[2], 1e-9);
  assert.deepEqual([stateAt(keys, 1).kind, stateAt(keys, 3).kind, stateAt([], 1)], ["sound", "heat", null]);
  const round = mixPose({ look: [0, 0, 0], from: [0.1, 0, -4] }, { look: [0, 0, 0], from: [-0.1, 0, -4] }, 0.5); // the short way round
  assert.ok(round.from[2] < -3.9);
  assert.equal(filmLength({ keys, captions: [{ to: 9 }] }), 9);
});

const probe = (cmd, args) => spawnSync(cmd, args, { encoding: "utf8" });
test("video file: structure and sizes", () => {
  const samples = Array.from({ length: 5 }, (_, i) => ({ data: new Uint8Array(10 + i).fill(i), key: i === 0, ticks: 1 }));
  const parts = mp4([{ kind: "video", codec: "vp09.00.51.08", width: 64, height: 48, scale: 30, samples }]), b = Buffer.concat(parts);
  const head = b.readUInt32BE(0), moov = b.readUInt32BE(head);
  assert.deepEqual([b.toString("latin1", 4, 8), b.toString("latin1", head + 4, head + 8), b.toString("latin1", head + moov + 4, head + moov + 8)], ["ftyp", "moov", "mdat"]);
  const first = b.readUInt32BE(b.indexOf("stco") + 12);
  assert.deepEqual([first, b.readUInt32BE(head + moov)], [head + moov + 8, 8 + 60]);
  assert.equal(b.length, head + moov + 68);
});

test("MATLAB file opens in SciPy with the same numbers", t => {
  if (probe("python", ["-c", "import scipy"]).status !== 0) return t.skip("SciPy is not installed");
  const f = Float32Array.from({ length: 6 }, (_, i) => i), all = new Float32Array(12);
  a.turned(f, 3, 2, all, 0, v => v); a.turned(f, 3, 2, all, 6, v => v * 10);
  const file = join(mkdtempSync(join(tmpdir(), "mat-")), "x.mat");
  writeFileSync(file, Buffer.concat(a.matFile([{ name: "heat", dims: [2, 3, 2], data: all }, { name: "time", dims: [3, 1], data: Float64Array.of(1, 2, 3.5) }]).map(x => Buffer.from(x.buffer, x.byteOffset, x.byteLength))));
  const r = probe("python", ["-c", "import sys,scipy.io as s; m=s.loadmat(sys.argv[1]); print(m['heat'][:,:,1].tolist(), m['heat'].dtype, m['time'].ravel().tolist())", file]);
  assert.equal(r.stdout.trim(), "[[0.0, 10.0, 20.0], [30.0, 40.0, 50.0]] float32 [1.0, 2.0, 3.5]", r.stderr);
  assert.equal(a.gridCsv(f, 3, 2, v => v), "0.00,1.00,2.00\n3.00,4.00,5.00");
});

test("two recordings: where the other picture lies, and whether it is the same place", () => {
  const w = 64, h = 48, box = (x0, y0) => Float32Array.from({ length: w * h }, (_, p) => { const x = p % w - x0, y = Math.floor(p / w) - y0; return (x > 15 && x < 35 && y > 12 && y < 25 ? 30 : 20) + (x > 40 && x < 46 && y > 20 && y < 34 ? 6 : 0); });
  const old = box(0, 0), found = a.movedBy(old, box(3, -2), w, h);
  assert.deepEqual([found.dx, found.dy, found.fit > 0.99], [3, -2, true]);
  assert.deepEqual([...a.shifted(old, w, h, 3, -2)], [...box(3, -2)]);
  const other = Float32Array.from({ length: w * h }, (_, p) => 20 + 8 * Math.sin(p % w / 3) * Math.cos(Math.floor(p / w) / 2));
  assert.ok(a.movedBy(old, other, w, h).fit < 0.5);
  assert.equal(a.movedBy(old, new Float32Array(w * h), w, h).fit, 0); // an even picture says nothing
  assert.deepEqual([...a.mean([[1, 2], [9, 9], [3, 4]], [false, true, false])], [2, 3]);
});

test("a swinging view keeps its height and distance and ends where it began", () => {
  const p = { look: [0, 1, 0], from: [3, 2, 4] }, l = seenFrom(p, -0.65), r = seenFrom(p, 0.65), far = x => Math.hypot(...x.from);
  assert.ok(Math.abs(far(l) - far(p)) < 1e-9 && l.from[1] === 2 && l.from[0] < 0 && r.from[0] > 0 && Math.abs(l.from[0] + r.from[0]) < 1e-9);
  const middle = mixPose(l, r, 0.5).from;
  assert.ok(Math.abs(middle[0]) < 1e-9 && Math.abs(middle[2] - 5) < 1e-9); // through the front, not around the back
});

test("the slider from sound to heat rests at three stops and never jumps", () => {
  let last = 0; const seen = [];
  for (let i = 0; i <= 1000; i++) { const at = x.magnet(i / 1000); assert.ok(at >= last && at - last < 0.003); last = at; seen.push(at); }
  for (const stop of [0, 0.5, 1]) assert.ok(seen.filter(x => x === stop).length > 60);
  for (const at of [0, 0.1, 0.37, 0.5, 0.62, 0.95, 1]) assert.ok(Math.abs(x.magnet(x.rough(at)) - at) < 1e-9); // taking hold of it moves nothing
  const old = (kind, heat, sound) => x.placed({ kind, look: { heat, sound } });
  assert.deepEqual([old("mix", 0.7, 0.85), old("sound", 0.7, 0.85), old("sound", 0, 0.85), old("heat", 0.7, 0)].map(k => k.at), [0.5, 0.49, 0, 1]);
  assert.equal(old("sound", 0, 0.85).look.heat, 0.7); // its strength comes back with the slider
  assert.equal(x.placed({ at: 0.3, look: {} }).at, 0.3);
});

test("the whole scene fits: the camera stands far enough, in every shape and all along a swing", () => {
  const t = Math.tan(FOV * Math.PI / 360), corners = [[-2, 0, 0], [2, 3, 0], [2, 0, 4.25], [-2, 0.6, 4.25]], at = middle(3);
  for (const aspect of [16 / 9, 4 / 3, 1, 9 / 16]) for (let turn = -0.65; turn <= 0.651; turn += 0.13) {
    const { from } = seenFrom({ look: at, from: [0.55, 0.4, 1] }, turn), size = Math.hypot(...from), n = from.map(v => v / size), d = needs({ look: at, from }, aspect), flat = Math.hypot(n[0], n[2]);
    for (const p of corners) {
      const q = p.map((v, i) => v - at[i]), deep = d - (q[0] * n[0] + q[1] * n[1] + q[2] * n[2]), x = (q[0] * n[2] - q[2] * n[0]) / flat, y = q[1] * flat - n[1] * (q[0] * n[0] + q[2] * n[2]) / flat;
      assert.ok(deep > 0 && Math.abs(x) <= deep * t * aspect + 1e-9 && Math.abs(y) <= deep * t + 1e-9, `${aspect} ${turn} ${p}`);
    }
  }
  assert.ok(needs({ look: at, from: [0, 0, 1] }, 9 / 16) > needs({ look: at, from: [0, 0, 1] }, 16 / 9));
});

test("with only a microphone a sound stands out against the seconds before it", () => {
  const fs = 48000, x = Float32Array.from({ length: 6 * fs }, (_, i) => Math.sin(i * 0.3) * (i >= 4 * fs && i < 4.5 * fs ? 0.5 : 0.05)), s = D.micSound(x, fs), at = t => s.over[Math.round(t * 25)];
  assert.ok(Math.abs(at(3)) < 0.5, `steady: ${at(3)}`);
  assert.ok(Math.abs(at(4.2) - 20) < 0.5, `ten times louder is 20 dB: ${at(4.2)}`);
  assert.equal(s.over[3], 0, "too early to know what is usual");
  assert.ok(D.micSound(new Float32Array(fs * 2), fs).over.every(v => v === 0), "silence is no alarm");
});
