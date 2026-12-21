// The built-in example: a pump room, computed and not measured. A pipe joint that loses air gets colder, a bearing that knocks
// gets warmer. It comes as the same bytes as a recording, so it goes through the same decoders. tools/example makes its pictures.
import { COLS, ROWS, CELLS, PAIRS, TW, TH, TFRAME, HEAT } from "./decode.js";

export const EXAMPLE = "example/Example", SECONDS = 12;
const FS = 200000, RATE = 25, SHOTS = 25, OFF = -168.7; // OFF: what the camera adds after raw counts per °C
const LEAK = { u: 0.7, v: 0.3 }, BEARING = { u: 0.53, v: 0.68 };
export const INFO = { example: true, sample_rate: FS, map_rate: RATE, new_audio: false, band: [10000, 45000], heat_times: Array.from({ length: SECONDS * RATE }, (_, i) => i / RATE), camera_times: Array.from({ length: SECONDS * SHOTS }, (_, i) => i / SHOTS) };
// What lies on it the first time. After that your own changes are kept.
export const SESSION = () => ({
  version: 1, align: { x: 0, y: 0, size: 1, angle: 0, pull: null }, made: 2,
  shapes: [{ type: "ellipse", a: { u: 0.63, v: 0.21 }, b: { u: 0.77, v: 0.39 }, layer: "heat", name: "Pipe joint", slot: 1, from: 0, show: "min", follow: false }, { type: "box", a: { u: 0.46, v: 0.59 }, b: { u: 0.6, v: 0.77 }, layer: "heat", name: "Bearing", slot: 2, from: 0, show: "max", follow: false }],
  notes: [{ t: 2, text: "The pipe joint starts to hiss and gets colder" }, { t: 4, text: "The bearing starts to knock and gets warmer" }, { t: 8.5, text: "The hiss stops" }],
});

function noise(seed) { let x = seed; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return x / 2147483648; }; } // -1 to 1, the same every time
const hiss = t => t < 2 || t > 8.5 ? 0 : Math.min(1, (t - 2) / 0.2, (8.5 - t) / 0.2), knock = t => t < 4 ? 0 : Math.exp(-9 * (t * 2 % 1)); // twice per second
const near = (u, v, at, r) => Math.exp(-((u - at.u) ** 2 + ((v - at.v) * 0.75) ** 2) / (2 * r * r));

function sound() {
  const maps = SECONDS * RATE, frames = FS / RATE / PAIRS, out = new Uint8Array(maps * (frames * 1604 + 2 * 1543)), view = new DataView(out.buffer), r = noise(7), map = new Float32Array(CELLS), bytes = new Uint8Array(map.buffer);
  let at = 0, seq = 0, n = 0, a1 = 0, a2 = 0, b1 = 0, b2 = 0;
  for (let m = 0; m < maps; m++) {
    for (let f = 0; f < frames; f++) {
      view.setUint32(at, 0x4b471100 | seq++ % 256); at += 4;
      for (let i = 0; i < PAIRS; i++, n++, at += 8) {
        const t = n / FS, w = r(), a = 1.02 * a1 - 0.81 * a2 + w * hiss(t), beat = t * 2 % 1, b = 1.75 * b1 - 0.94 * b2 + (t >= 4 && beat < 0.004 ? w : 0); // a broad hiss around 31 kHz, a knock around 14 kHz
        a2 = a1; a1 = a; b2 = b1; b1 = b;
        const hum = 90 * Math.sin(628.3 * t) + 40 * Math.sin(1884.9 * t), v = 60 * r() + hum + 700 * a + 900 * b + (t >= 4 ? 900 * Math.exp(-60 * beat) * Math.sin(2200 * beat) : 0);
        view.setInt32(at, Math.max(-131000, Math.min(131000, v)), true); view.setInt32(at + 4, 4 * v, true);
      }
    }
    const t = (m + 1) / RATE;
    for (let c = 0; c < COLS; c++) for (let y = 0; y < ROWS; y++) { const u = (c + 0.5) / COLS, v = (y + 0.5) / ROWS; map[c * ROWS + y] = 1 + 0.4 * r() + 400 * hiss(t) * (0.9 + 0.1 * r()) * near(u, v, LEAK, 0.045) + 300 * knock(t) * near(u, v, BEARING, 0.055); }
    for (let k = 0; k < 2; k++) { out.set([0x4b, 0x47, 0x15, 0, 0xa0, (2 * m + k) % 256, k], at); out.set(bytes.subarray(k * 1536, (k + 1) * 1536), at + 7); at += 1543; }
  }
  return out;
}

const file = async name => { const r = await fetch(new URL(`./example/${name}`, import.meta.url)); if (!r.ok) throw new Error(`${name} is missing`); return r.arrayBuffer(); };
async function heat() {
  const r = noise(11), grain = Float32Array.from({ length: 65536 }, () => 0.06 * (r() + r())); // like the grain of a real heat camera
  const all3 = Float32Array.from(new Int16Array(await file("heat.bin")), x => x / 100), [still, warm, cold] = [0, 1, 2].map(i => all3.subarray(i * TW * TH, (i + 1) * TW * TH)); // as it is, what the bearing adds, what the leak takes
  const all = SECONDS * RATE, out = new Uint8Array(all * TFRAME), view = new DataView(out.buffer);
  for (let i = 0, at = 0; i < all; i++, at += TFRAME) {
    const t = i / RATE, k = t < 2 ? 0 : t < 8.5 ? 1 - Math.exp((2 - t) / 1.6) : (1 - Math.exp(-6.5 / 1.6)) * Math.exp((8.5 - t) / 3), w = t < 4 ? 0 : 1 - Math.exp((4 - t) / 4), f = new Uint16Array(out.buffer, at, TW * TH);
    let lo = 65535, hi = 0, g = i * 7919;
    for (let p = 0; p < f.length; p++) { const c = f[p] = (still[p] + k * cold[p] + w * warm[p] + grain[g++ & 65535] - OFF) * HEAT.counts; if (c < lo) lo = c; if (c > hi) hi = c; }
    const code = c => Math.round((c / HEAT.counts + OFF + 50) * 64), put = (o, x) => view.setUint16(at + 0x2a800 + 2 * o, x, true);
    lo = Math.floor(lo); hi = Math.floor(hi); put(0, 0xffff); put(1, 0xeeee); put(5, code(lo)); put(2, code(hi)); // the camera's own cold and hot readings
  }
  return out;
}

// The camera picture: the film holds one sixth of a turn of the wheel, which has six spokes, so it can go on and on.
async function camera() {
  const turn = new Uint8Array(await file("film.mjpeg")), starts = [], parts = [];
  for (let i = 0; i + 2 < turn.length; i++) if (turn[i] === 0xff && turn[i + 1] === 0xd8 && turn[i + 2] === 0xff) starts.push(i);
  for (let i = 0; i < INFO.camera_times.length; i++) { const k = i % starts.length; parts.push(turn.subarray(starts[k], starts[k + 1])); }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export const example = async part => part === "info" ? new TextEncoder().encode(JSON.stringify(INFO)) : { sound, thermal: heat, video: camera }[part]();
