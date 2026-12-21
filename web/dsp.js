// Sound maths. No DOM use.
const plans = new Map();
function plan(n) {
  if (!plans.has(n)) {
    const rev = new Uint32Array(n), bits = Math.log2(n), cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), win = new Float64Array(n);
    for (let i = 0; i < n; i++) { rev[i] = (rev[i >> 1] >> 1) | ((i & 1) << (bits - 1)); win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)); }
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = -Math.sin(2 * Math.PI * i / n); }
    plans.set(n, { rev, cos, sin, win, re: new Float64Array(n), im: new Float64Array(n) });
  }
  return plans.get(n);
}

// Add the power spectrum of x[at .. at+n], Hann window, mean removed, to out (n/2+1 values).
export function addPower(x, at, n, out) {
  const { rev, cos, sin, win, re, im } = plan(n);
  let mean = 0;
  for (let i = 0; i < n; i++) mean += x[at + i];
  mean /= n;
  for (let i = 0; i < n; i++) { re[rev[i]] = (x[at + i] - mean) * win[i]; im[i] = 0; }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1, step = n / len;
    for (let s = 0; s < n; s += len) for (let k = 0, j = s; k < h; k++, j++) {
      const c = cos[k * step], d = sin[k * step], a = re[j + h] * c - im[j + h] * d, e = re[j + h] * d + im[j + h] * c;
      re[j + h] = re[j] - a; im[j + h] = im[j] - e; re[j] += a; im[j] += e;
    }
  }
  for (let i = 0; i <= n / 2; i++) out[i] += re[i] * re[i] + im[i] * im[i];
}

export function spectrum(x, from, to, n = 2048) {
  const out = new Float64Array(n / 2 + 1);
  let parts = 0;
  for (let at = Math.max(0, from); at + n <= Math.min(to, x.length); at += n) { addPower(x, at, n, out); parts++; }
  return parts ? out.map(v => 10 * Math.log10(v / parts + 1)) : null;
}

// Spectrum over time, one column every 1/RATE s, 256 levels of 8 bits each from 0 Hz to half the sample rate.
export class Gram {
  constructor(fs, seconds, rate = 40, low = 35, high = 115) {
    Object.assign(this, { bins: 256, rate, low, high, step: fs / rate, done: 0, cols: Math.max(1, Math.floor(seconds * rate)) });
    this.data = new Uint8Array(this.cols * this.bins);
    this.acc = new Float64Array(513);
  }
  // Add the columns for which all samples x[0 .. n] have arrived. Returns true if there were any.
  update(x, n) {
    const from = this.done;
    while (this.done < this.cols && (this.done + 1) * this.step <= n) {
      const at = Math.floor(this.done * this.step), parts = Math.max(1, Math.min(3, Math.floor(this.step / 1024)));
      this.acc.fill(0);
      for (let p = 0; p < parts; p++) addPower(x, at + p * Math.floor((this.step - 1024) / Math.max(1, parts - 1)), 1024, this.acc);
      for (let k = 0; k < 256; k++) {
        const v = 10 * Math.log10(Math.max(this.acc[2 * k], this.acc[2 * k + 1]) / parts + 1);
        this.data[this.done * 256 + k] = Math.max(0, Math.min(255, (v - this.low) / (this.high - this.low) * 255));
      }
      this.done++;
    }
    return this.done > from;
  }
  drop(seconds) { // forgets the first ones
    const c = Math.min(this.done, Math.round(seconds * this.rate));
    this.data.copyWithin(0, c * 256); this.done -= c; this.data.fill(0, this.done * 256);
  }
}

// Move a band [low, high] Hz down so that it starts at 300 Hz. One that can be heard as it is stays where it is. Returns
// samples at fs/4, or at fs when that is low already.
export function shiftDown(x, fs, low, high, gain = 0.9) {
  const step = fs > 100000 ? 4 : 1, taps = 161, mid = (taps - 1) / 2, half = (high - low) / 2, centre = (low + high) / 2, target = high <= 16000 ? centre : 300 + half;
  const h = new Float64Array(taps), n = Math.floor((x.length - taps) / step), out = new Float32Array(Math.max(n, 0));
  for (let i = 0; i < taps; i++) {
    const t = i - mid, a = 2 * half / fs;
    h[i] = (t ? Math.sin(Math.PI * a * t) / (Math.PI * t) : a) * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (taps - 1)));
  }
  // Same as mixing to 0 Hz, low-pass, mixing up: one band-pass per output, with phase that depends on the output time.
  const hc = h.map((v, i) => v * Math.cos(2 * Math.PI * centre * (i - mid) / fs)), hs = h.map((v, i) => v * Math.sin(2 * Math.PI * centre * (i - mid) / fs));
  let peak = 0;
  for (let k = 0; k < n; k++) {
    const at = k * step;
    let re = 0, im = 0;
    for (let i = 0; i < taps; i++) { const v = x[at + i]; re += v * hc[i]; im -= v * hs[i]; }
    const turn = ((centre - target) * (at + mid) / fs) % 1, c = Math.cos(2 * Math.PI * turn), s = Math.sin(2 * Math.PI * turn);
    out[k] = 2 * (re * c + im * s);
    if (k > n / 20) peak = Math.max(peak, Math.abs(out[k]));
  }
  if (peak) for (let k = 0; k < n; k++) out[k] = Math.max(-1, Math.min(1, out[k] / peak * gain));
  return { samples: out, rate: fs / step };
}

// Does the level of a band go up and down at a steady rate? Returns { rate (times a second), depth (0 to 1) } or null.
// x: about 2 s of one microphone. Not the aimed sound: the device turns that beam some 10 to 25 times a second. The line must stand far over its surroundings in the whole piece and in both halves of it.
export function rhythm(x, fs, low, high) {
  const n = 256, hop = fs / 2000, from = Math.ceil(low / fs * n), to = Math.floor(high / fs * n), level = new Float64Array(Math.max(0, Math.floor((x.length - n) / hop)));
  if (level.length < 2048) return null;
  for (let k = 0; k < level.length; k++) { const p = new Float64Array(n / 2 + 1); addPower(x, Math.round(k * hop), n, p); let s = 0; for (let i = from; i <= to; i++) s += p[i]; level[k] = Math.sqrt(s); }
  const size = level.length >= 4096 ? 4096 : 2048, start = (level.length - size) >> 1, mean = level.subarray(start, start + size).reduce((a, v) => a + v, 0) / size;
  const over = (at, m) => { // each line against the middle of its surroundings
    const p = new Float64Array(m / 2 + 1), step = 2000 / m, out = new Float64Array(p.length);
    addPower(level, at, m, p);
    for (let i = Math.ceil(4 / step); i < 800 / step; i++) { const near = []; for (let k = Math.max(3, i - 40); k <= i + 40 && k < p.length; k++) if (Math.abs(k - i) > 2) near.push(p[k]); near.sort((a, b) => a - b); out[i] = p[i] / (near[near.length >> 1] || Infinity); }
    return { p, out, step };
  };
  const all = over(start, size), halves = [over(start, size / 2), over(start + size / 2, size / 2)];
  const clear = i => all.out[i] > 30 && all.p[i] >= all.p[i - 1] && all.p[i] >= all.p[i + 1] && halves.every(h => { const k = Math.round(i / 2); return Math.max(h.out[k - 1], h.out[k], h.out[k + 1]) > 10; });
  let best = 0;
  for (let i = 1; i < all.out.length - 1; i++) if (clear(i) && (!best || all.p[i] > all.p[best])) best = i;
  if (!best) return null;
  for (const part of [5, 4, 3, 2]) { const i = Math.round(best / part), k = [i, i - 1, i + 1].find(q => q * all.step >= 4 && clear(q)); if (k) { best = k; break; } } // the strongest can be an overtone
  const [a, b, c] = [best - 1, best, best + 1].map(i => Math.sqrt(all.p[i])), rate = (best + (c - a) / (2 * (2 * b - a - c) || 1)) * all.step, depth = Math.min(1, 4 * b / size / mean); // Hann window halves a line
  return depth >= 0.2 ? { rate, depth } : null; // quiet recordings show 5 to 15 % by themselves
}
