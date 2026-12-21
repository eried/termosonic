import test from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { fastest, findAll, places, spots, warmedFirst } from "../web/finds.js";
import * as A from "../web/analysis.js";
import { CODE, crc32, pick, png16, unzip, zip } from "../web/model.js";

const W = 32, H = 24, TW = 256, TH = 192, near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not near ${b}`);
const map = (list, floor = 1) => { const m = new Float32Array(W * H).fill(floor); for (const [c, r, v] of list) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (r + y >= 0 && r + y < H && c + x >= 0 && c + x < W) m[(r + y) * W + c + x] += v * Math.exp(-(x * x + y * y) / 2); return m; };
const still = f => { const v = new Float32Array(TW * TH).fill(22); f(v); return v; }, disc = (v, cx, cy, r, t) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) v[(cy + y) * TW + cx + x] = t; };
const heatOf = v => { const f = Uint16Array.from(v, t => Math.round((t + 100) * 100)), frames = Array.from({ length: 100 }, () => f); return { frames, frozen: frames.map(() => false), times: frames.map((_, i) => i / 25), slope: 0.01, offset: -100 }; };
const soundOf = maps => ({ maps, contrast: maps.map(m => m.some(v => v > 5) ? 12 : 2), mapTime: maps.map((_, i) => i / 25) });

test("two sounds in turn are two places, a click of one frame is none", () => {
  const maps = Array.from({ length: 100 }, (_, i) => map(i === 50 ? [[16, 20, 99]] : i < 40 ? [[8, 6, 30]] : i > 60 ? [[24, 12, 30]] : []));
  const s = soundOf(maps), p = places(s.maps, s.contrast, 8);
  assert.equal(p.length, 2);
  const a = p.find(x => x.u < 0.5), b = p.find(x => x.u > 0.5);
  near(a.u, 8.5 / W, 0.01); near(a.v, 6.5 / H, 0.01); near(b.u, 24.5 / W, 0.01); assert.equal(a.frames.length, 40); assert.equal(a.loudest, 1);
});

test("spots: small warm and cold ones count, weak ones and large surfaces do not", () => {
  const s = spots(still(v => { disc(v, 60, 50, 8, 40); disc(v, 180, 120, 8, 15); disc(v, 120, 150, 8, 23); }), TW, TH);
  assert.equal(s.length, 2);
  near(s[0].u, 60.5 / TW, 0.01); near(s[0].diff, 18, 0.01); near(s[1].diff, -7, 0.01);
  assert.equal(spots(still(v => { for (let p = 0; p < v.length * 0.4; p++) v[p] = 35; }), TW, TH).length, 0);
  assert.equal(spots(still(() => {}), TW, TH).length, 0);
  assert.equal(spots(still(v => { for (let p = 0; p < v.length * 0.4; p++) v[p] = 35; }), TW, TH, { most: 1 }).length > 0, true);
});

test("sound on a warm place is one find, and stays alone where nothing is warm", () => {
  const align = { x: 0, y: 0, size: 1, angle: 0 }, sound = soundOf(Array.from({ length: 100 }, () => map([[8, 6, 30]])));
  const spot = [Math.round(8.5 * 8), Math.round(6.5 * 8)], warm = findAll({ sound, heat: heatOf(still(v => disc(v, ...spot, 8, 40))), align });
  assert.deepEqual(warm.map(f => f.kind), ["sound warm"]); near(warm[0].heat.diff, 18, 0.02);
  assert.deepEqual(findAll({ sound, heat: heatOf(still(v => disc(v, ...spot, 8, 12))), align }).map(f => f.kind), ["sound cold"]);
  assert.deepEqual(findAll({ sound, heat: heatOf(still(v => disc(v, 200, 150, 8, 40))), align }).map(f => f.kind), ["sound", "warm"]);
  const away = findAll({ sound, heat: heatOf(still(() => {})), align: { ...align, x: 0.4, size: 0.3 } }); assert.deepEqual([away[0].kind, away[0].seen], ["sound", false]);
  assert.deepEqual(findAll({ sound, heat: null, align }).map(f => f.kind), ["sound"]);
});

test("what warmed first: in order of time, a bump and a passing hand are told apart", () => {
  const n = 250, base = still(() => {}), frames = Array.from({ length: n }, (_, i) => { const v = base.slice(), up = (at, top) => i < at ? 0 : Math.min(top, (i - at) * 0.1); disc(v, 60, 50, 8, 22 + up(100, 9)); disc(v, 180, 60, 8, 22 + up(50, 5)); disc(v, 120, 150, 8, i >= 120 && i < 170 ? 33 : 22); if (i === 30) disc(v, 30, 150, 8, 40); return Uint16Array.from(v, t => Math.round((t + 100) * 100)); });
  const heat = { frames, frozen: frames.map(() => false), times: frames.map((_, i) => i / 25), slope: 0.01, offset: -100 }, w = warmedFirst(heat, 0);
  assert.equal(w.length, 3);
  near(w[0].u, 180.5 / TW, 0.01); near(w[0].after, 2.4, 0.1); near(w[0].rise, 5, 0.02); near(w[1].after, 4.4, 0.1); near(w[2].after, 4.8, 0.1);
  assert.deepEqual(w.map(x => x.passed), [false, false, true]);
  near(warmedFirst(heat, 3)[0].after, 0.4, 0.1); // from a later moment: what it still rises from there
  const all = frames.map((_, i) => { const v = base.slice(); if (i >= 50) for (let p = 0; p < v.length * 0.6; p++) v[p] = 30; return Uint16Array.from(v, t => Math.round((t + 100) * 100)); }), [one, ...more] = warmedFirst({ ...heat, frames: all }, 0);
  near(one.area, 0.6, 0.01); near(one.rise, 8, 0.05); assert.equal(more.length, 0); // a large surface is not "nothing"
});

test("a heat picture as 16-bit PNG keeps every value", async () => {
  const v = [0, 1, 256, 65535, 12300, 70000], b = await png16(v, 3, 2), view = new DataView(b.buffer);
  assert.deepEqual([...b.subarray(1, 4)], [80, 78, 71]); assert.deepEqual([view.getUint32(16), view.getUint32(20), b[24], b[25]], [3, 2, 16, 0]);
  const long = view.getUint32(33), rows = inflateSync(b.subarray(41, 41 + long));
  assert.deepEqual([...rows], [0, 0, 0, 0, 1, 1, 0, 0, 255, 255, 48, 12, 255, 255]);
  assert.equal(view.getUint32(41 + long), crc32(b.subarray(37, 41 + long)));
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  near(CODE.zero + CODE.step * 12300, 23, 1e-9);
});

test("zip lists its files, and the choice leaves out frames that stood still", () => {
  const parts = zip([{ name: "a/b.txt", data: Uint8Array.of(1, 2, 3) }]), all = new Uint8Array(parts.flatMap(x => [...x])), v = new DataView(all.buffer);
  assert.equal(v.getUint32(0, true), 0x04034b50); assert.deepEqual([...all.subarray(37, 40)], [1, 2, 3]);
  assert.equal(v.getUint32(v.getUint32(all.length - 6, true), true), 0x02014b50);
  const heat = heatOf(still(v => disc(v, 60, 50, 8, 40))); heat.frozen = heat.frames.map((_, i) => i >= 20 && i < 40);
  const c = pick(heat, 10); assert.equal(c.length, 10); assert.ok(c.every(i => i < 20 || i >= 45));
  assert.ok(pick(heat, 10, 5, t => t > 2).every(i => i > 50)); // only where there is a camera picture
});

test("a .zip is read again, stored or packed, and a broken one says so", async () => {
  const data = Uint8Array.of(1, 2, 3), files = await unzip(new Blob(zip([{ name: "a/b.txt", data }, { name: "c", data: new Uint8Array(0) }])));
  assert.deepEqual([...files.keys()], ["a/b.txt", "c"]);
  assert.deepEqual(await files.get("a/b.txt")(), data);
  assert.equal((await files.get("c")()).length, 0);
  // Written by Python's zipfile as the PC program does it: packed, with the sizes after the data
  const b64 = "UEsDBBQACAAIAFAIlF0AAAAAAAAAAAAAAAAQAAAAZGF5L3Jhdy9vbmUuanNvbquoIA4AAFBLBwjwcRrEBgAAACgAAABQSwECFAAUAAgACABQCJRd8HEaxAYAAAAoAAAAEAAAAAAAAAAAAAAAgAEAAAAAZGF5L3Jhdy9vbmUuanNvblBLBQYAAAAAAQABAD4AAABEAAAAAAA=", packed = await unzip(new Blob([Buffer.from(b64, "base64")]));
  assert.equal(new TextDecoder().decode(await packed.get("day/raw/one.json")()), "x".repeat(40));
  await assert.rejects(unzip(new Blob(["not a zip"])));
});

test("fastest: the quickest change first, warming and cooling apart, a visitor is told apart", () => {
  const n = 250, frames = Array.from({ length: n }, (_, i) => { const v = still(() => {}); disc(v, 60, 50, 8, 22 + Math.min(9, Math.max(0, i - 100) * 0.1)); disc(v, 180, 120, 8, 22 + Math.min(9, Math.max(0, i - 150) * 0.2)); disc(v, 120, 150, 8, 40 - Math.min(12, Math.max(0, i - 80) * 0.16)); disc(v, 220, 40, 8, i >= 60 && i < 140 ? 32 : 22); return Uint16Array.from(v, t => Math.round((t + 100) * 100)); });
  const heat = { frames, frozen: frames.map(() => false), times: frames.map((_, i) => i / 25), slope: 0.01, offset: -100 }, up = fastest(heat, 0, 1), down = fastest(heat, 0, -1);
  assert.deepEqual(up.map(x => x.passed), [true, false, false]);
  near(up[0].rate, 10, 0.05); near(up[1].u, 180.5 / TW, 0.01); near(up[1].rate, 5, 0.1); near(up[2].rate, 2.5, 0.1);
  assert.deepEqual(down.map(x => [x.kind, x.passed]), [["cold", true], ["cold", false]]); near(down[1].rate, 4, 0.1); near(down[1].was - down[1].is, 4, 0.1);
  assert.equal(fastest(heat, 8, 1).length, 0);
  assert.equal(fastest({ ...heat, frames: frames.map((f, i) => i < 120 ? frames[0] : f.map(() => 12900)) }, 0, 1).length, 0); // the whole picture jumps: the camera, not the things
});

test("fastest: a large change is listed first, also beside a small one", () => {
  const frames = Array.from({ length: 250 }, (_, i) => { const v = still(() => {}); for (let y = 20; y < 170; y++) for (let x = 20; x < 150; x++) v[y * TW + x] = i < 150 ? 34 : 22; disc(v, 210, 120, 8, i < 80 ? 29 : 22); return Uint16Array.from(v, t => Math.round((t + 100) * 100)); });
  const down = fastest({ frames, frozen: frames.map(() => false), times: frames.map((_, i) => i / 25), slope: 0.01, offset: -100 }, 0, -1);
  assert.equal(down.length, 2);
  near(down[0].was - down[0].is, 12, 0.2); assert.ok(down[0].u < 0.6); near(down[1].u, 210.5 / TW, 0.02);
});

test("a shape drawn on one layer covers the same place on the other", () => {
  const align = { x: 0.05, y: -0.04, size: 0.5, angle: 0.1 }, box = { type: "box", a: { u: 0.3, v: 0.3 }, b: { u: 0.5, v: 0.6 } };
  const heat = new Set(A.cells(box, TW, TH)), sound = A.cellsOver(box, W, H, align, false), to = A.bridge(align, true);
  assert.ok(sound.length > 5);
  for (const p of sound) { const q = to((p % W + 0.5) / W, (Math.floor(p / W) + 0.5) / H); assert.ok(heat.has(Math.floor(q.v * TH) * TW + Math.floor(q.u * TW))); }
  const at = A.across({ u: 0.4, v: 0.4 }, align, false); // a place on heat, seen on sound, and the way back
  assert.deepEqual(A.cellsOver({ type: "point", a: at, b: at }, TW, TH, align, true), A.cells({ type: "point", a: { u: 0.4, v: 0.4 } }, TW, TH));
  assert.deepEqual(A.cellsOver({ type: "point", a: { u: 0.02, v: 0.02 } }, TW, TH, align, true), []); // beside the heat picture
  assert.equal(A.cellsOver({ type: "ellipse", a: { u: 0.4, v: 0.4 }, b: { u: 0.401, v: 0.401 } }, W, H, align, false).length, 1);
  assert.ok(A.cellsOver({ type: "line", a: { u: 0.1, v: 0.5 }, b: { u: 0.9, v: 0.5 } }, W, H, align, false).length > 10);
});

test("what was kept with a recording: good things stay, broken ones are left out", () => {
  const key = { v: 0, t: 1, kind: "heat", height: 1, look: { heat: 1 }, pose: { look: [0, 0, 0], from: [0, 0, 5] } }, box = { type: "box", a: { u: 0.1, v: 0.1 }, b: { u: 0.2, v: 0.2 }, layer: "heat", name: "Box 1", slot: 1 };
  const good = { align: { x: 0.1, y: 0, size: 0.5, angle: 0.1, pull: null }, shapes: [box], made: 1, notes: [{ t: 1, text: "a" }], alarm: { hi: 30 }, film: { keys: [key], captions: [{ text: "b", from: 0, to: 1 }], format: "1:1", show: { graph: false } } };
  assert.deepEqual(A.tidy(good), good);
  const t = A.tidy({ align: { x: 0.1, size: 0.5 }, shapes: [box, null, { type: "box", a: { u: 0.1 } }, { type: "star", a: box.a, b: box.b }, { type: "point", a: box.a, layer: "heat" }], notes: "x", film: { keys: [{ v: 1 }, key], format: "2:1" } });
  assert.deepEqual(t.align, { x: 0.1, y: 0, size: 0.5, angle: 0, pull: null });
  assert.deepEqual(t.shapes.map(s => s.type), ["box", "point"]); assert.deepEqual(t.shapes[1].b, box.a);
  assert.deepEqual([t.notes, t.film.keys.length, t.film.captions, t.film.format], [[], 1, [], "16:9"]);
  assert.equal(A.tidy({ align: { x: NaN } }).align, undefined);
  assert.deepEqual(A.tidy({ micAt: { u: 0.3, v: 0.4, layer: "heat", x: 1 } }).micAt, { u: 0.3, v: 0.4, layer: "heat" }); // where the microphone stood
  for (const micAt of [{ u: 0.3, layer: "heat" }, { u: 0.3, v: 0.4, layer: "floor" }, "x"]) assert.equal(A.tidy({ micAt }).micAt, null);
  for (const bad of [null, 5, [], "x"]) assert.deepEqual(A.tidy(bad), {});
});
