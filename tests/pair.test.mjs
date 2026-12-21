import assert from "node:assert/strict";
import test from "node:test";
import { against, cover, difference, exchange, texts, together } from "../web/pair.js";

const a = { heat: [9.2, 52.5], sound: 4, shown: 3, alone: false }, b = { heat: [20.8, 36.9], sound: 8, shown: 2, alone: false };

test("one colour scale holds both recordings", () => {
  const s = together(a, b, 12);
  assert.deepEqual([s.lo, s.hi, s.sound, s.shown, s.range], [9, 53, 8, 3, 12]);
  assert.equal(together({ ...a, sound: 0 }, b, 12).sound, null);
  assert.equal(together(a, { ...b, alone: true }, 12).sound, null, "a single microphone is not comparable to the array");
  assert.equal(together({ ...a, sound: 0 }, { ...b, heat: null }, 12), null, "nothing in common");
});

test("the difference is told as second minus first", () => {
  assert.equal(difference(a, b), "Hottest −15.6 °C, loudest +3.0 dB");
  assert.equal(difference({ ...a, heat: null }, b), "Loudest +3.0 dB");
  assert.equal(against(43.8, 34.5, "°C"), "43.8 and 34.5 °C (−9.3)");
  assert.equal(against(NaN, 34.5, "°C"), null);
});

test("a change goes to the other side once, and the first one wins", () => {
  const was = texts({ at: 0, range: 12, tool: null });
  assert.deepEqual(exchange(texts({ at: 1, range: 12, tool: null }), was, was, was), { there: ["at"], back: [] });
  assert.deepEqual(exchange(was, texts({ at: 0, range: 6, tool: null }), was, was), { there: [], back: ["range"] });
  assert.deepEqual(exchange(texts({ at: 1, range: 12, tool: null }), texts({ at: 0.5, range: 12, tool: null }), was, was), { there: ["at"], back: [] });
  assert.deepEqual(texts({ x: 0.1 + 0.2 }), texts({ x: 0.3 }), "rounding is no change");
});

test("the slider ends at one recording alone, however both are shown", () => {
  for (const how of ["fade", "line", "apart"]) {
    assert.deepEqual(cover(how, 0), { seen: 0, from: 0 });
    assert.deepEqual(cover(how, 1), { seen: 1, from: 0 });
  }
  assert.deepEqual(cover("fade", 0.3), { seen: 0.3, from: 0 });
  assert.deepEqual(cover("line", 0.25), { seen: 1, from: 0.75 }); // the second one comes in from the right
});
