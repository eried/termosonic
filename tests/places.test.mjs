// Places: what is shown of each, and its own alarm. Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import * as P from "../web/places.js";

const box = x => ({ type: "box", a: { u: 0, v: 0 }, b: { u: 1, v: 1 }, layer: "heat", name: "Bearing", ...x });
const none = { hi: null, lo: null, clear: null };

test("an older place keeps what it showed", () => {
  const marks = x => P.upgrade([box(x)], {}).shapes[0].marks;
  assert.deepEqual(marks({ show: "max" }), { hot: true, cold: false, avg: false, loud: true });
  assert.deepEqual(marks({ show: "min" }), { hot: false, cold: true, avg: false, loud: true });
  assert.deepEqual(marks({ show: "avg" }), { hot: false, cold: false, avg: true, loud: true });
  assert.deepEqual(marks({ layer: "sound", show: "min" }), { hot: true, cold: false, avg: false, loud: true }, "that was the quietest, not the coldest");
  assert.deepEqual(marks({ marks: { hot: false, cold: true, loud: 1 } }), { hot: false, cold: true, avg: false, loud: false }, "only true is on");
});

test("an older alarm goes to the place it was set on", () => {
  const old = { hi: 40, lo: null, clear: 12, beep: true, record: false, where: "Bearing" };
  const r = P.upgrade([box(), box({ name: "Other" })], old);
  assert.deepEqual(r.shapes[0].alarm, { hi: 40, lo: null, clear: null });
  assert.deepEqual(r.shapes[1].alarm, none);
  assert.deepEqual(r.alarm, { hi: null, lo: null, clear: 12, beep: true, record: false });
  assert.deepEqual(P.upgrade([box()], { ...old, where: "gone" }).alarm.hi, 40, "without the place it watched the whole picture");
  assert.equal(old.where, "Bearing", "what was given is not changed");
  const again = P.upgrade(r.shapes, r.alarm);
  assert.deepEqual(again, r, "a second time changes nothing");
  assert.deepEqual(P.upgrade([box({ alarm: { hi: "x", lo: 5 } })], undefined).shapes[0].alarm, { hi: null, lo: 5, clear: null });
});

test("the words on the picture", () => {
  const v = { hot: "42.2 °C", cold: "21.4 °C", avg: "30.8 °C", loud: "-1.3 dB" }, say = (m, x = v, o) => P.told({ hot: false, cold: false, avg: false, loud: false, ...m }, x, o);
  assert.equal(say({ hot: true, loud: true }), "hottest 42.2 °C, -1.3 dB");
  assert.equal(say({ cold: true }), "coldest 21.4 °C");
  assert.equal(say({ hot: true, cold: true }), "21.4 to 42.2 °C");
  assert.equal(say({ hot: true, cold: true, avg: true, loud: true }), "21.4 to 42.2 °C, average 30.8 °C, -1.3 dB");
  assert.equal(say({ loud: true }), "loudest -1.3 dB");
  assert.equal(say({}), "");
  assert.equal(say({ hot: true, loud: true }, { loud: "-1.3 dB" }), "loudest -1.3 dB", "no heat there");
  assert.equal(say({ hot: true, cold: true, loud: true }, v, { point: true }), "42.2 °C, -1.3 dB");
});

test("the limits in words", () => {
  assert.equal(P.limits({ hi: 41, lo: null, clear: null }), "Hotter than 41 °C");
  assert.equal(P.limits({ hi: 41.5, lo: 5, clear: 10 }), "Hotter than 41.5 °C, colder than 5 °C, 10 dB louder than the rest");
  assert.equal(P.limits({ hi: null, lo: null, clear: 10 }, "usual"), "10 dB louder than usual");
  assert.equal(P.limits(none), "");
});

test("one value for graphs", () => {
  assert.equal(P.main({ hot: true, cold: true }), "max");
  assert.equal(P.main({ cold: true, avg: true }), "min");
  assert.equal(P.main({ avg: true }), "avg");
  assert.equal(P.main({}), "max");
});
