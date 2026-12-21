import { CELLS, COLS, ROWS, SoundStream, TH, TW } from "./decode.js";
import { colour } from "./palettes.js";
// The small pictures in the list of recordings. One with a camera shows its picture. For the others the server, or the app on a
// phone, gives a piece from the middle, and it is drawn here: a heat picture, where it sounded, or the line of a microphone.
const W = 176, H = 132, clamp = x => Math.min(1, Math.max(0, x));

// Each gives { w, h, at(i) }: how strong every cell is, 0 to 1.
export function heatCells(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = TW * TH, x = Uint16Array.from({ length: n }, (_, i) => v.getUint16(2 * i, true)), by = x.slice().sort(), lo = by[Math.floor(n * 0.01)], hi = Math.max(by[Math.floor(n * 0.995)], lo + 80); // at least 3 °C, so that noise stays calm
  return { w: TW, h: TH, at: i => clamp((x[i] - lo) / (hi - lo)) };
}
export function soundCells(b) {
  const s = new SoundStream({ sample_rate: 200000 }, Math.ceil(b.length / 1604) * 200); s.feed(b);
  const k = s.contrast.indexOf(Math.max(...s.contrast)), m = s.maps[k];
  if (!m) return null;
  const down = v => 10 * Math.log10(v / s.peak[k]), usual = down(Float32Array.from(m).filter(v => v > 0).sort()[Math.floor(CELLS * 0.4)] ?? 1), range = Math.min(12, Math.max(2, -usual)); // a low sound is loud nearly everywhere
  return { w: COLS, h: ROWS, at: i => m[i] > 0 ? clamp(1 + down(m[i]) / range) : 0 };
}
// 16 bit numbers in as many even pieces as there are lines. Gives how far each line goes, 0 to 1.
export function waveLines(b, count = 44) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), each = Math.floor(b.length / 2 / count), top = Array.from({ length: count }, (_, k) => { let t = 0; for (let i = 0; i < each; i++) t = Math.max(t, Math.abs(v.getInt16(2 * (k * each + i), true))); return t; }), all = Math.max(300, ...top);
  return top.map(t => t ? clamp(1 + 20 * Math.log10(t / all) / 48) : 0); // as the ear does: quiet is still something
}

// kind: the type the piece came with. stops: { heat, sound }, the chosen colours.
export function draw(kind, b, stops) {
  const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = W; c.height = H;
  g.fillStyle = "#0b0e12"; g.fillRect(0, 0, W, H);
  if (kind.includes("wave")) {
    const l = waveLines(b), step = (W - 20) / l.length; g.fillStyle = `rgb(${colour(stops.sound, 0.75).map(Math.round)})`;
    l.forEach((x, i) => { const h = Math.max(2, x * (H - 36)); g.fillRect(10 + i * step, (H - h) / 2, step * 0.6, h); });
    return c;
  }
  const heat = kind.includes("heat"), p = heat ? heatCells(b) : soundCells(b);
  if (!p) return null;
  const small = document.createElement("canvas"), k = small.getContext("2d"); small.width = p.w; small.height = p.h;
  const px = k.createImageData(p.w, p.h);
  for (let i = 0; i < p.w * p.h; i++) { const x = p.at(i), q = colour(stops[heat ? "heat" : "sound"], x); px.data.set([q[0], q[1], q[2], heat ? 255 : 255 * Math.min(1, x * 3)], 4 * i); }
  k.putImageData(px, 0, 0); g.imageSmoothingQuality = "high"; g.drawImage(small, 0, 0, W, H);
  return c;
}
