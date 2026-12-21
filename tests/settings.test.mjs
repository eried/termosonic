// Putting the settings back: what goes, what stays, and that it can be undone.
import test from "node:test";
import assert from "node:assert/strict";
import { KEYS, put } from "../web/settings.js";

const box = start => { const m = new Map(Object.entries(start)); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: k => { m.delete(k); }, all: () => Object.fromEntries(m) }; };

test("a reset takes the settings, never what was made", () => {
  const made = { looks: "[1]", align: "{}", met: "true", named: "true", "session:mine.raw": "{}", "notes:old": "[]" }, chosen = { look: "{}", example: "hidden", sources: "{}" }, b = box({ ...made, ...chosen });
  const was = put(b, {});
  assert.deepEqual(b.all(), made);
  assert.deepEqual(was, chosen);
  b.setItem("tone", "{}"); // changed since
  put(b, was);
  assert.deepEqual(b.all(), { ...made, ...chosen });
});

test("only known settings are ever written", () => {
  const b = box({});
  put(b, { look: "{}", other: "x", tone: 5 });
  assert.deepEqual(b.all(), { look: "{}" });
  assert.ok(!KEYS.includes("looks") && !KEYS.includes("align"));
});

test("the device chosen last comes first, new ones go last, and an order can be changed by hand", async () => {
  const { firstOf, meet, prefer, raise, forget, pickFirst } = await import("../web/settings.js");
  globalThis.localStorage = box({});
  meet("camera", ["Back camera", "Front camera"]); meet("camera", ["Front camera", "Camera on USB"]);
  assert.deepEqual(firstOf("camera"), ["Back camera", "Front camera", "Camera on USB"]);
  prefer("camera", ["Camera on USB"]); assert.equal(firstOf("camera")[0], "Camera on USB");
  assert.equal(pickFirst("camera", [{ id: "1", name: "Front camera" }, { id: "2", name: "Back camera" }]).id, "2"); // the one on USB is not there
  raise("camera", "Front camera"); assert.deepEqual(firstOf("camera"), ["Camera on USB", "Front camera", "Back camera"]);
  forget("camera", "Camera on USB"); forget("camera", "Front camera"); forget("camera", "Back camera");
  assert.deepEqual(firstOf("camera"), []); assert.equal(pickFirst("camera", [{ id: "1", name: "Front camera" }]), null);
});
