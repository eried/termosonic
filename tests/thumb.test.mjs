// The small pictures in the list of recordings, from a piece out of the middle.
import test from "node:test";
import assert from "node:assert/strict";
import { CELLS, COLS, ROWS, TH, TW } from "../web/decode.js";
import { heatCells, soundCells, waveLines } from "../web/thumb.js";

test("heat: cold is dark, warm is bright, and noise alone stays calm", () => {
  const x = new Uint16Array(TW * TH).fill(5000); x.fill(6000, 0, 4000); const c = heatCells(new Uint8Array(x.buffer));
  assert.equal(c.at(10), 1); assert.equal(c.at(TW * TH - 1), 0);
  const flat = Uint16Array.from({ length: TW * TH }, (_, i) => 5000 + i % 3), f = heatCells(new Uint8Array(flat.buffer));
  assert.ok(f.at(2) < 0.05);
});

test("sound: the loudest place is the brightest, also when the piece starts in the middle of a packet", () => {
  const map = new Float32Array(CELLS).fill(1); map[20 * ROWS + 5] = 100; // column by column, as the device sends it
  const bytes = new Uint8Array(map.buffer), b = new Uint8Array(50 + 2 * 1543);
  for (let k = 0; k < 2; k++) { b.set([0x4b, 0x47, 0x15, 0, 0xa0, k, k], 50 + k * 1543); b.set(bytes.subarray(k * 1536, (k + 1) * 1536), 57 + k * 1543); }
  const c = soundCells(b);
  assert.equal(c.at(5 * COLS + 20), 1); assert.equal(c.at(0), 0);
  assert.equal(soundCells(new Uint8Array(500)), null);
});

test("a microphone: one line for each piece", () => {
  const x = new Int16Array(44 * 512); x[3 * 512 + 7] = -20000; x[9 * 512] = 2000;
  const l = waveLines(new Uint8Array(x.buffer));
  assert.equal(l.length, 44); assert.equal(l[3], 1); assert.ok(l[9] > 0.5 && l[9] < 0.7); assert.equal(l[0], 0);
});
