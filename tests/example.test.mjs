// The built-in example must read like a real recording and show what its notes say.
import test from "node:test";
import assert from "node:assert/strict";
import * as D from "../web/decode.js";
import { tidy } from "../web/analysis.js";
import { readFile } from "node:fs/promises";
import { INFO, SECONDS, SESSION, example } from "../web/example.js";

globalThis.fetch = async url => new Response(await readFile(url)); // the app gets its files from its own server
test("the example: camera", async () => {
  const film = await example("video"), n = film.reduce((k, x, i) => k + (x === 0xff && film[i + 1] === 0xd8 && film[i + 2] === 0xff), 0);
  assert.equal(n, INFO.camera_times.length); assert.ok(film.length < 30e6);
});

test("the example: sound", async () => {
  const info = JSON.parse(new TextDecoder().decode(await example("info"))), s = D.decodeSound(await example("sound"), info);
  assert.equal(info.example, true);
  assert.equal(s.gaps, 0); assert.equal(s.bad, 0); assert.equal(s.time, SECONDS); assert.equal(s.maps.length, SECONDS * 25);
  const spot = t => { const p = D.peaks(s.maps[Math.round(t * 25)], 1, 6)[0]; return [(p.c + 0.5) / D.COLS, (p.r + 0.5) / D.ROWS]; };
  const [u, v] = spot(3), [x, y] = spot(10); // the joint hisses, later only the bearing knocks
  assert.ok(Math.abs(u - 0.7) < 0.03 && Math.abs(v - 0.3) < 0.04, `${u} ${v}`); assert.ok(Math.abs(x - 0.53) < 0.03 && Math.abs(y - 0.68) < 0.04, `${x} ${y}`);
  assert.ok(s.contrast[25] < 8 && s.contrast[75] > 15);
});
test("the example: heat", async () => {
  const h = D.decodeHeat(await example("thermal"), INFO.heat_times), at = (t, u, v) => h.frames[Math.round(t * 25)][Math.floor(v * D.TH) * D.TW + Math.floor(u * D.TW)] * h.slope + h.offset;
  assert.equal(h.frames.length, SECONDS * 25); assert.ok(!h.guessed && !h.frozen.some(Boolean));
  assert.ok(Math.abs(at(1, 0.05, 0.1) - 22.4) < 0.4, String(at(1, 0.05, 0.1)));
  assert.ok(at(1, 0.7, 0.32) - at(8, 0.7, 0.32) > 6); assert.ok(at(11.9, 0.53, 0.68) - at(3, 0.53, 0.68) > 12);
  const s = tidy(SESSION()); assert.equal(s.shapes.length, 2); assert.equal(s.notes.length, 3); assert.ok(s.align);
});
