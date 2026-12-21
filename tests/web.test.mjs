// Offline tests of the web decoder with made-up data. Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import * as d from "../web/decode.js";
import * as s from "../web/dsp.js";

const sound = (seq, a = 0, b = 0) => {
  const p = Buffer.alloc(1605); p.set([0x4b, 0x47, 0x11, seq]);
  for (let i = 0; i < 200; i++) { p.writeUInt32LE(a, 4 + 8 * i); p.writeUInt32LE(b, 8 + 8 * i); }
  return p;
};
const part = (seq, n, f) => {
  const p = Buffer.alloc(1544); p.set([0x4b, 0x47, 0x15, 0, 0xa0, seq, n]);
  for (let i = 0; i < 384; i++) p.writeFloatLE(f(i + 384 * n), 7 + 4 * i);
  return p;
};
const info = { sample_rate: 200000, new_audio: false };

test("sound: signs, map order, gap and unpaired part", () => {
  const b = new Uint8Array(Buffer.concat([Buffer.from("xK"), sound(255, 0x3ffff, 0x3ffffff), part(7, 0, i => i + 1), sound(0, 1, 2), part(8, 1, i => i + 1),
    sound(2), part(9, 0, i => 1), part(11, 1, i => 1)]));
  const r = d.decodeSound(b, info);
  assert.deepEqual([r.mic[0], r.aimed[0], r.mic[200], r.aimed[200]], [-1, -1, 1, 2]);
  assert.deepEqual([r.maps.length, r.gaps, r.bad], [1, 1, 1]);
  assert.deepEqual([r.maps[0][0], r.maps[0][32], r.maps[0][1]], [1, 2, 25]);
  assert.equal(r.mapTime[0], 400 / 200000);
});

test("any split of the stream gives the same result", () => {
  const b = new Uint8Array(Buffer.concat([sound(0, 5, 6), part(0, 0, () => 1), sound(1), part(1, 1, () => 2), sound(2)]));
  for (let cut = 0; cut <= b.length; cut += 97) {
    const r = new d.SoundStream(info, 1000);
    r.feed(b.subarray(0, cut)); r.feed(b.subarray(cut));
    assert.deepEqual([r.n, r.maps.length, r.gaps, r.bad, r.mic[199], r.aimed[0], r.mapTime[0]], [600, 1, 0, 0, 5, 6, 400 / 200000], `cut ${cut}`);
  }
});

test("spectrum over time, piece by piece", () => {
  const fs = 200000, x = Float32Array.from({ length: fs }, (_, i) => 3000 * Math.sin(2 * Math.PI * 30000 * i / fs)), g = new s.Gram(fs, 1);
  g.update(x, 70000); assert.equal(g.done, 14);
  g.update(x, fs); assert.equal(g.done, 40);
  const col = [...g.data.subarray(39 * 256)]; assert.ok(Math.abs(col.indexOf(Math.max(...col)) * fs / 512 - 30000) < 400);
});

test("impossible map values become NaN", () => {
  const bad = { 3: -1, 9: 1e32, 20: NaN };
  const b = new Uint8Array(Buffer.concat([part(0, 0, i => bad[i] ?? (i in bad ? NaN : 0.04)), part(1, 1, () => 0.04)]));
  assert.equal(d.decodeSound(b, info).maps[0].filter(v => v !== v).length, 3);
});

test("two separate peaks", () => {
  const m = new Float32Array(768).fill(0.01); m[5 * 32 + 4] = 4; m[18 * 32 + 25] = 2;
  assert.deepEqual(d.peaks(m, 3, 12).map(p => [p.c, p.r]), [[4, 5], [25, 18]]);
  assert.equal(d.peaks(m, 3, 2).length, 1);
});

test("events: above the background, short pauses joined", () => {
  const peak = new Float32Array(100).fill(1), time = peak.map((_, i) => i);
  for (const i of [20, 24, 40, 60, 61]) peak[i] = 10;
  assert.deepEqual(d.findEvents(peak, time), [[20, 24], [40, 40], [60, 61]]);
  assert.deepEqual(d.findEvents(new Float32Array(50).fill(1), time), []);
});

test("bands in use", () => {
  assert.deepEqual(d.bands({}, 9), []);
  assert.deepEqual(d.bands({ band: [10, 45], band_changes: [[3, 2, 10]] }, 9), [{ from: 0, to: 3, low: 10, high: 45 }, { from: 3, to: 9, low: 2, high: 10 }]);
});

test("JPEG split", () => {
  const j = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 0xff, 0xd9];
  assert.equal(d.splitJpegs(new Uint8Array([...j, ...j, ...j])).length, 3);
  assert.deepEqual(d.splitJpegs(new Uint8Array([0x1a, 0x45, 9, ...j, 0xa3, 0x80, ...j, 1])), [Uint8Array.from(j), Uint8Array.from(j)]); // a film file
});

test("spectrum finds a tone, and shiftDown moves it to the right place", () => {
  const fs = 200000, x = Float32Array.from({ length: fs }, (_, i) => 1000 * Math.sin(2 * Math.PI * 30000 * i / fs));
  const top = a => a.indexOf(Math.max(...a));
  assert.ok(Math.abs(top(s.spectrum(x, 0, 40000)) * fs / 2048 - 30000) < 100);
  const low = s.shiftDown(x, fs, 25000, 35000);
  assert.ok(Math.abs(top(s.spectrum(low.samples, 8000, 40000)) * low.rate / 2048 - 5300) < 50);
  const outside = s.shiftDown(Float32Array.from({ length: fs }, (_, i) => Math.sin(2 * Math.PI * 30000 * i / fs) + 1000 * Math.sin(2 * Math.PI * 60000 * i / fs)), fs, 25000, 35000);
  assert.ok(Math.abs(top(s.spectrum(outside.samples, 8000, 40000)) * low.rate / 2048 - 5300) < 50);
});

test("thermal: scale from the camera's own hot and cold readings, and frozen frames", () => {
  const b = Buffer.alloc(3 * d.TFRAME);
  for (let f = 0; f < 3; f++) {
    for (let p = 0; p < d.TW * d.TH; p++) b.writeUInt16LE(7000 + (f === 2 ? 26 : 0), f * d.TFRAME + 2 * p);
    b.writeUInt16LE(7260, f * d.TFRAME + 200);
    const t = raw => Math.round((20 + (raw - 7000) / 26 + 50) * 64), lo = 7000 + (f === 2 ? 26 : 0);
    [0xffff, 0xeeee, t(7260), 0, 0, t(lo), 0, 0].forEach((v, i) => b.writeUInt16LE(v, f * d.TFRAME + 0x2a800 + 2 * i));
  }
  const r = d.decodeHeat(new Uint8Array(b));
  assert.deepEqual(r.frozen, [false, true, false]);
  assert.deepEqual(r.times, [0, 0.04, 0.08]);
  assert.deepEqual(d.decodeHeat(new Uint8Array(b), [5, 6, 7]).times, [5, 6, 7]);
  assert.ok(Math.abs(r.frames[0][0] / 100 - 100 - 20) < 0.1);
});

test("thermal: a drifting sensor still gives the same temperatures, replayed and live", () => {
  const n = 200, b = Buffer.alloc(n * d.TFRAME), code = t => Math.round((t + 50) * 64), raw = (t, f) => Math.round((t + 169) * d.HEAT.counts - f * 0.3); // 60 counts of drift, over 2 °C
  for (let f = 0; f < n; f++) {
    const at = f * d.TFRAME, cool = raw(21, f);
    for (let p = 0; p < d.TW * d.TH; p++) b.writeUInt16LE(cool, at + 2 * p);
    b.writeUInt16LE(raw(30, f), at + 200);
    const lag = f < 60 ? 30 : 30 + 5 * ((f >> 3) % 2); // now and then the camera's hot reading is off
    [0xffff, 0xeeee, code(lag), 0, 0, code(21), 0, 0].forEach((v, i) => b.writeUInt16LE(v, at + 0x2a800 + 2 * i));
  }
  const r = d.decodeHeat(new Uint8Array(b)), c = (h, i, p) => h.frames[i][p] * h.slope + h.offset, live = new d.HeatStream(), view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let f = 0; f < n; f++) live.push(view, f * d.TFRAME, f * d.TFRAME + 0x2a800, f / 25);
  for (const i of [0, 50, 100, 150, 199]) { assert.ok(Math.abs(c(r, i, 0) - 21) < 0.6, `${i}: ${c(r, i, 0)}`); assert.ok(Math.abs(c(r, i, 100) - 30) < 0.6); assert.ok(Math.abs(c(live, i, 0) - 21) < 0.6); }
  assert.equal(r.range[100][0], r.frames[100][0]);
});

test("rhythm: finds 100 pulses a second in noise, and nothing in noise, a steady tone or one knock", () => {
  const fs = 200000, n = 2.1 * fs, noise = () => { let a = 7; return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2147483648 - 1; }; };
  const make = f => { const r = noise(); return Float32Array.from({ length: n }, (_, i) => f(i / fs, r())); }, rate = x => s.rhythm(x, fs, 20000, 45000);
  const hum = rate(make((t, r) => r * (t * 100 % 1 < 0.1 ? 900 : 100))); assert.ok(hum && Math.abs(hum.rate - 100) < 0.3, JSON.stringify(hum)); assert.ok(hum.depth > 0.3);
  const soft = rate(make((t, r) => r * (300 + 90 * Math.sin(2 * Math.PI * 37.3 * t)))); assert.ok(soft && Math.abs(soft.rate - 37.3) < 0.3, JSON.stringify(soft)); assert.ok(Math.abs(soft.depth - 0.3) < 0.06, soft.depth);
  assert.equal(rate(make((t, r) => r * (300 + 30 * Math.sin(2 * Math.PI * 37.3 * t)))), null); // weak: the devices themselves do this
  assert.equal(rate(make((t, r) => r * 300)), null);
  assert.equal(rate(make((t, r) => r * 30 + 500 * Math.sin(2 * Math.PI * 30000 * t))), null);
  assert.equal(rate(make((t, r) => r * (Math.abs(t - 1) < 0.01 ? 3000 : 100))), null);
});

test("a live picture can go on for ever: the first seconds are forgotten everywhere at once", async () => {
  const D = await import("../web/decode.js"), { Gram } = await import("../web/dsp.js"), fs = 48000;
  const wave = Float32Array.from({ length: 5 * fs }, (_, i) => 1000 * Math.sin(i * i / 9e5)), s = new D.MicStream(fs, 6 * fs), late = D.micSound(wave.slice(2 * fs), fs);
  const g = new Gram(fs, 6), only = new Gram(fs, 6);
  s.add(wave); g.update(s.mic, s.n); s.drop(2); g.drop(2); only.update(late.mic, late.n);
  assert.equal(s.n, 3 * fs); assert.deepEqual(s.mic.slice(0, s.n), late.mic); assert.equal(s.maps.length, 75);
  s.mapTime.forEach((t, i) => assert.ok(Math.abs(t - (i + 1) / 25) < 1e-9));
  assert.equal(g.done, only.done); assert.deepEqual(g.data, only.data);
  s.add(wave.slice(0, fs)); assert.equal(s.maps.length, 100); // and it goes on
  const h = new D.HeatStream(), view = new DataView(new ArrayBuffer(2 * D.TW * D.TH + 16));
  for (let i = 0; i < 50; i++) h.push(view, 0, 2 * D.TW * D.TH, i / 25);
  h.drop(1); assert.equal(h.frames.length, 25); assert.equal(h.marks.length, 25); assert.ok(Math.abs(h.times[0]) < 1e-9);
  const none = D.noSound(fs, 2).until(1.5); assert.ok(none.none && none.alone); assert.equal(none.time, 1.5);
});
