// The built-in example: a drawn workshop, computed and not measured. A pipe that loses air gets colder, a bearing that knocks
// gets warmer. It comes as the same bytes as a recording, so it goes through the same decoders. Only the camera part uses the DOM.
import { COLS, ROWS, CELLS, PAIRS, TW, TH, TFRAME, HEAT } from "./decode.js";

export const EXAMPLE = "example/Example", SECONDS = 12;
const FS = 200000, RATE = 25, SHOTS = 5, OFF = -168.7; // OFF: what the camera adds after raw counts per °C
const LEAK = { u: 0.7, v: 0.3 }, BEARING = { u: 0.53, v: 0.68 }, MOTOR = { u: 0.29, v: 0.68, w: 0.17, h: 0.14 };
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

const box = (u, v, at, w, h, soft = 0.006) => { const d = Math.max(Math.abs(u - at.u) - w, (Math.abs(v - at.v) - h) * 0.75); return 1 / (1 + Math.exp(d / soft * 2)); };
function heat() {
  const still = new Float32Array(TW * TH), cold = new Float32Array(TW * TH), warm = new Float32Array(TW * TH), r = noise(11), grain = Float32Array.from({ length: 65536 }, () => 0.06 * (r() + r()));
  for (let y = 0, p = 0; y < TH; y++) for (let x = 0; x < TW; x++, p++) {
    const u = (x + 0.5) / TW, v = (y + 0.5) / TH, to = (T, k) => { still[p] += (T - still[p]) * k; }, hub = 1 / (1 + Math.exp((Math.hypot(u - BEARING.u, (v - BEARING.v) * 0.75) - 0.05) / 0.003));
    still[p] = 22.4 - 1.2 * v + 0.3 * Math.sin(5 * u);
    to(17.8, box(u, v, { u: 0.5, v: 0.3 }, 0.6, 0.035)); to(17.4, box(u, v, LEAK, 0.026, 0.065)); // the pipe and its joint
    to(27, box(u, v, { u: 0.63, v: 0.68 }, 0.16, 0.016)); // the shaft
    to(36 + 0.8 * Math.sin(v * 190) - 14 * (u - MOTOR.u) ** 2 / 0.03, box(u, v, MOTOR, MOTOR.w, MOTOR.h)); to(30, hub);
    cold[p] = -8.5 * near(u, v, { u: LEAK.u, v: LEAK.v + 0.02 }, 0.035); warm[p] = 22 * hub + 4 * near(u, v, BEARING, 0.08);
  }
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

// The camera picture. Only the wheel turns, as a sign that time runs.
function draw(g, W, H, t) {
  const X = u => u * W, Y = v => v * H, shade = (y0, y1, ...c) => { const s = g.createLinearGradient(0, Y(y0), 0, Y(y1)); c.forEach((x, i) => s.addColorStop(i / (c.length - 1), x)); return s; };
  const slab = (u, v, w, h, fill, r = 4) => { g.fillStyle = fill; g.beginPath(); g.roundRect(X(u - w), Y(v - h), X(2 * w), Y(2 * h), r); g.fill(); }, disc = (u, v, r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(X(u), Y(v), r * W, 0, 7); g.fill(); };
  g.fillStyle = shade(0, 1, "#7d858a", "#656c70"); g.fillRect(0, 0, W, H);
  g.strokeStyle = "rgba(0,0,0,.12)"; g.lineWidth = 2; g.beginPath(); for (const u of [0.25, 0.5, 0.75]) { g.moveTo(X(u), 0); g.lineTo(X(u), Y(0.84)); } g.stroke();
  g.fillStyle = shade(0.84, 1, "#3e4447", "#4d5457"); g.fillRect(0, Y(0.84), W, H);
  slab(0.5, 0.3, 0.6, 0.035, shade(0.265, 0.335, "#5c86a6", "#a9cbe0", "#41647e"), 0); slab(LEAK.u, LEAK.v, 0.026, 0.065, shade(0.235, 0.365, "#6f7f89", "#c6d1d7", "#4d5a62"));
  for (const dv of [-0.048, 0.048]) for (const du of [-0.014, 0.014]) disc(LEAK.u + du, LEAK.v + dv, 0.005, "#333b40");
  slab(0.45, 0.835, 0.4, 0.016, "#33393c", 2); slab(0.63, 0.68, 0.16, 0.016, shade(0.664, 0.696, "#8b9296", "#e2e6e8", "#6c7276"), 0);
  slab(MOTOR.u, MOTOR.v, MOTOR.w, MOTOR.h, shade(0.54, 0.82, "#3f7a5c", "#5fa07c", "#2c5a43"), 10); g.fillStyle = "rgba(0,0,0,.22)"; for (let k = 0; k < 9; k++) g.fillRect(X(MOTOR.u - 0.14), Y(0.565 + k * 0.028), X(0.28), 3);
  slab(MOTOR.u, 0.825, 0.12, 0.014, "#2c5a43", 2); slab(BEARING.u, 0.77, 0.03, 0.06, "#565e62", 2); disc(BEARING.u, BEARING.v, 0.05, "#7c868b"); disc(BEARING.u, BEARING.v, 0.034, "#4a5256"); disc(BEARING.u, BEARING.v, 0.016, "#d5dadd");
  disc(0.8, 0.68, 0.085, "#2f3538"); disc(0.8, 0.68, 0.072, "#8a5a3c"); g.strokeStyle = "#2f3538"; g.lineWidth = 9; g.beginPath(); for (let k = 0; k < 5; k++) { const a = t * 5 + k * Math.PI * 0.4; g.moveTo(X(0.8), Y(0.68)); g.lineTo(X(0.8) + 0.075 * W * Math.cos(a), Y(0.68) + 0.075 * W * Math.sin(a)); } g.stroke(); disc(0.8, 0.68, 0.02, "#c9ced1");
  g.fillStyle = "rgba(255,255,255,.85)"; g.font = `600 ${W / 36}px system-ui, sans-serif`; g.textBaseline = "alphabetic"; g.fillText("Example: computed, not measured", X(0.025), Y(0.965));
}
async function camera() {
  const c = document.createElement("canvas"), g = c.getContext("2d"), parts = [];
  c.width = 640; c.height = 480;
  for (const t of INFO.camera_times) { draw(g, c.width, c.height, t); parts.push(await new Promise(r => c.toBlob(r, "image/jpeg", 0.85))); }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

export const example = async part => part === "info" ? new TextEncoder().encode(JSON.stringify(INFO)) : { sound, thermal: heat, video: camera }[part]();
