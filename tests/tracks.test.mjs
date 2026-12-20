// Offline tests of the tracks and of reading files, with made-up data. Run: node --test tests/*.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as T from "../web/tracks.js";
import * as M from "../web/media.js";
import * as A from "../web/analysis.js";
import { mp4 } from "../web/mp4.js";

const close = (a, b, d, text) => assert.ok(Math.abs(a - b) <= d, `${text || ""} ${a} is not ${b} ± ${d}`);
let seed = 7;
const chance = () => (seed = seed * 16807 % 2147483647) / 2147483647;

test("parts: split, move and trim never change the stream", () => {
  let p = T.split(T.whole(0, 10, 2), 5);
  assert.deepEqual(p, [{ from: 0, to: 3, at: 2 }, { from: 3, to: 10, at: 5 }]);
  assert.equal(T.split(p, 5.05).length, 2); // too close to an end
  assert.deepEqual([T.inside(p, 1.9), T.inside(p, 2), T.inside(p, 6), T.inside(p, 12)], [null, 0, 4, null]);
  p = T.move(p, 1, 4);
  assert.equal(p[1].at, 9); assert.equal(T.inside(p, 7), null);
  assert.equal(T.move(p, 1, -99)[1].at, 5); // stops at its neighbour
  assert.equal(T.move(p, 0, 99)[0].at, 6);
  const q = T.trim(p, 1, 0, 11, [0, 10]);
  assert.deepEqual(q[1], { from: 5, to: 10, at: 11 });
  assert.deepEqual(T.trim(q, 1, 0, -50, [0, 10])[1], { from: 0, to: 10, at: 6 }); // gives back what was cut, up to the start of the stream
  assert.deepEqual(T.trim(q, 1, 1, 99, [0, 10])[1], q[1]);
  assert.deepEqual(T.trim(q, 0, 1, 99, [0, 10])[0], { from: 0, to: 9, at: 2 });
  assert.deepEqual(T.trim([{ from: 1, to: 2, at: 5 }], 0, 1, 0, [0, 10])[0].to, 1 + T.SHORT);
});

test("sound of a track lies where its parts are", () => {
  const x = Float32Array.from({ length: 10 }, (_, i) => i + 1);
  assert.deepEqual([...T.lay(x, 1, [{ from: 2, to: 4, at: 0 }, { from: 8, to: 12, at: 5 }], 8)], [3, 4, 0, 0, 0, 9, 10, 0]);
  assert.deepEqual([...T.lay(x, 1, T.whole(0, 10, -3), 4)], [4, 5, 6, 7]);
});

test("saved tracks without anything broken", () => {
  const place = p => p ? A.tidyPlace(p) : undefined, all = { v1: { name: "a.mp4", on: false, parts: [{ from: 0, to: 2, at: 1 }, { from: 3, to: 1, at: 0 }, null], place: { x: 1, y: "no" } }, heat: { parts: "x" }, "../x": {}, a1: 5 };
  assert.deepEqual(T.tidyTracks(all, place), { v1: { name: "a.mp4", on: false, parts: [{ from: 0, to: 2, at: 1 }] }, heat: {} });
  assert.deepEqual(T.tidyTracks([1], place), {});
  assert.deepEqual([T.tidyTrim([1, 5], 10), T.tidyTrim([-1, 99], 10), T.tidyTrim([9, 2], 10), T.tidyTrim([1], 10), T.tidyTrim(null, 10)], [[1, 5], null, [9, 9.1], null, null]);
});

test("lined up by sound, at another sample rate and with other noise", () => {
  const seconds = 20, bangs = Array.from({ length: 30 }, () => [chance() * seconds, 0.2 + chance()]), hear = (fs, from, long, noise) => {
    const x = new Float32Array(long * fs);
    for (let i = 0; i < x.length; i++) x[i] = noise * (chance() - 0.5);
    for (const [t, v] of bangs) for (let i = Math.max(0, Math.round((t - from) * fs)), n = 0; n < 0.05 * fs && i < x.length; i++, n++) if (t > from) x[i] += v * Math.exp(-n / fs * 60) * (chance() - 0.5);
    return x;
  };
  const a = hear(96000, 0, seconds, 0.05).map(v => v * 100000);
  for (const [from, long] of [[4.321, 9], [-3.5, 30]]) { const m = T.matchSound(a, 96000, hear(48000, from, long, 0.1), 48000); close(m.at, from, 0.004, "found at"); assert.ok(m.fit > 0.4); }
  assert.equal(T.matchSound(a, 96000, Float32Array.from({ length: 480000 }, () => chance() - 0.5), 48000), null); // something else
  assert.equal(T.matchSound(a, 96000, new Float32Array(100), 48000), null);
});

test("lined up by what is seen, with other light and distorted", () => {
  const things = Array.from({ length: 26 }, () => [chance() * 1.6 - 0.8, (chance() * 1.6 - 0.8) * 0.75, 0.03 + chance() * 0.16, 0.03 + chance() * 0.12, 20 + chance() * 220]);
  const scene = (x, y) => { let v = 90 + 30 * x; for (const [a, b, w, h, c] of things) if (Math.abs(x - a) < w && Math.abs(y - b) < h) v = c; return v; };
  const look = (m, gain, off) => Float32Array.from({ length: 160 * 120 }, (_, p) => { const q = A.through(m, (p % 160 + 0.5) / 160 - 0.5, ((Math.floor(p / 160) + 0.5) / 120 - 0.5) * 0.75); return scene(...q) * gain + off + 6 * (chance() - 0.5); });
  const same = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (const want of [{ x: 0.08, y: -0.05, size: 0.8, angle: 0.06 }, { x: -0.1, y: 0.03, size: 1.35, angle: -0.04, pull: [[0.02, 0.01], [-0.02, 0], [0.01, -0.02], [0, 0.02]] }]) {
    const a = look(same, 1, 0), b = look(A.placing(want), 0.6, 40), got = T.matchPicture([{ a, b }], A);
    assert.ok(got.fit > 0.35, `fit ${got.fit}`);
    for (const c of A.CORNERS) { const u = A.through(A.placing(want), ...c), v = A.through(A.placing(got), ...c); close(Math.hypot(u[0] - v[0], u[1] - v[1]), 0, 0.02, "corner"); }
  }
  const other = Float32Array.from({ length: 160 * 120 }, (_, p) => 128 + 100 * Math.sin(p % 160 / 9) * Math.cos(p / 1700));
  assert.ok(T.matchPicture([{ a: look(same, 1, 0), b: other }], A).fit < 0.3);
});

test("wav there and back", () => {
  const { x, fs } = M.readWav(M.writeWav(Float32Array.from([0, 0.5, -1, 2])));
  assert.equal(fs, 48000); assert.deepEqual([...x], [0, 16383, -32767, 32767]);
  assert.throws(() => M.readWav(new Uint8Array(60)), /not a .wav/);
});

test("a JPEG picture keeps its time and is still a JPEG", () => {
  const plain = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc0, 0, 11, 8, 0x02, 0xd0, 0x05, 0x00, 1, 1, 0x11, 0, 0xff, 0xda, 0, 2, 9, 0xff, 0xd9]), b = M.stamp(plain, 12.34567);
  assert.equal(M.timeOf(b), 12.3457); assert.equal(M.timeOf(plain), null);
  assert.deepEqual(M.sizeOf(b), { w: 1280, h: 720 });
  assert.deepEqual([...b.subarray(b.length - 26)], [...plain.subarray(2)]);
});

test("mp4: every picture with its place and time", () => {
  const data = [5, 3, 9, 4].map((n, i) => new Uint8Array(n).fill(i + 1)), film = { kind: "video", codec: "avc1.42E01F", description: Uint8Array.from([1, 0x42, 0xe0, 0x1f, 255]), width: 640, height: 360, scale: 600, samples: data.map((d, i) => ({ data: d, key: i % 2 === 0, ticks: 20 + 10 * i })) };
  const b = Buffer.concat(mp4([film])), m = M.readMp4(b);
  assert.deepEqual([m.codec, m.w, m.h, m.turn, m.seconds], ["avc1.42E01F", 640, 360, 0, 0.23333333333333334].map((x, i) => i === 4 ? 140 / 600 : x));
  m.samples.forEach((s, i) => { assert.deepEqual([...b.subarray(s.at, s.at + s.size)], [...data[i]]); assert.equal(s.key, i % 2 === 0); });
  assert.deepEqual(m.samples.map(s => Math.round(s.t * 600)), [0, 20, 50, 90]);
  assert.equal(M.readMp4(new Uint8Array(40)), null);
});
