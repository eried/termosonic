// Fotric TD2 Geek sound stream and HIKMICRO Mini2 V2 frames. Written from our own notes on
// their data. No DOM use, so it runs in the browser and in Node tests.
export const COLS = 32, ROWS = 24, CELLS = COLS * ROWS, PAIRS = 200;

// Decodes the sound stream piece by piece. `max` is the most sample pairs it can hold.
export class SoundStream {
  constructor(info, max) {
    this.fs = info.sample_rate; this.wide = info.new_audio;
    this.mic = new Float32Array(max); this.aimed = new Float32Array(max);
    this.n = 0; this.maps = []; this.peak = []; this.contrast = []; this.mapTime = [];
    this.gaps = 0; this.bad = 0; this.seq = -1; this.first = null; this.tail = new Uint8Array(0);
  }

  feed(piece) {
    let b = piece;
    if (this.tail.length) { b = new Uint8Array(this.tail.length + piece.length); b.set(this.tail); b.set(piece, this.tail.length); }
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength), end = b.length;
    let pos = 0;
    while (pos + 7 <= end) {
      if (b[pos] !== 0x4b || b[pos + 1] !== 0x47) { pos++; continue; }
      const kind = b[pos + 2];
      let size;
      if (kind === 0x11) size = 1604;
      else if (kind === 0x15) size = b[pos + 4] === 0xa0 ? 1543 : 7 + b[pos + 5] + 256 * b[pos + 6];
      else if (kind === 1 || kind === 2) size = 5;
      else { pos++; continue; }
      if (pos + size > end) break;
      if (kind === 0x11) this.audio(view, pos + 4, b[pos + 3]);
      else if (kind === 0x15 && b[pos + 4] === 0xa0) this.part(b.slice(pos + 7, pos + size), b[pos + 5], b[pos + 6]);
      pos += size;
      if (b[pos] === 0) pos++;
    }
    this.tail = b.slice(pos);
  }

  audio(view, at, seq) {
    if (this.seq >= 0 && seq !== (this.seq + 1) % 256) this.gaps++;
    this.seq = seq;
    for (let i = 0; i < PAIRS && this.n < this.mic.length; i++, this.n++) {
      this.mic[this.n] = (view.getInt32(at + 8 * i, true) << 14) >> 14;
      const w = view.getInt32(at + 8 * i + 4, true);
      this.aimed[this.n] = this.wide ? w : (w << 6) >> 6;
    }
  }

  part(bytes, n, which) {
    const first = this.first;
    this.first = null;
    if (which === 0) { if (first) this.bad++; this.first = { bytes, n }; return; }
    if (which !== 1 || !first || n !== (first.n + 1) % 256) { this.bad++; return; }
    const m = readMap(first.bytes, bytes);
    let top = 0;
    for (const v of m) if (v > top) top = v;
    this.maps.push(m); this.peak.push(top); this.contrast.push(top > 0 ? 10 * Math.log10(top / median(m)) : 0); this.mapTime.push(this.n / this.fs);
  }

  get time() { return this.n / this.fs; }
  drop(seconds) { shorten(this, seconds); }
}
// Forgets the first seconds, so that a live picture can go on for ever.
function shorten(s, seconds) {
  const k = Math.round(seconds * s.fs), m = s.mapTime.filter(t => t <= seconds + 1e-6).length;
  for (const x of new Set([s.mic, s.aimed])) x.copyWithin(0, k, s.n);
  s.n -= k;
  for (const l of [s.maps, s.peak, s.contrast, s.mapTime, s.over || []]) l.splice(0, m);
  s.mapTime.forEach((t, i) => { s.mapTime[i] = t - seconds; });
}

// A microphone alone, in the form of a sound camera that never finds a place: its maps are empty. x: -32768 to 32767.
const EMPTY = new Float32Array(CELLS);
export class MicStream {
  constructor(fs, max) { Object.assign(this, { fs, alone: true, mic: new Float32Array(max), n: 0, maps: [], peak: [], contrast: [], over: [], mapTime: [], gaps: 0, bad: 0, odd: null }); this.aimed = this.mic; }
  add(x) {
    const step = Math.round(this.fs / 25), m = Math.min(x.length, this.mic.length - this.n);
    this.mic.set(x.subarray(0, m), this.n); this.n += m;
    while ((this.maps.length + 1) * step <= this.n) {
      let s = 0; for (let i = this.maps.length * step + 1; i < (this.maps.length + 1) * step; i++) { const d = this.mic[i] - this.mic[i - 1]; s += d * d; } // high sound counts more, as with a sound camera
      const usual = this.peak.length < 25 ? 0 : median(this.peak.slice(-250)); // of the last 10 s: without places, a sound can only stand out in time
      this.maps.push(EMPTY); this.peak.push(s / step); this.contrast.push(0); this.over.push(s > 0 && usual > 0 ? 10 * Math.log10(s / step / usual) : 0); this.mapTime.push(this.maps.length * step / this.fs);
    }
  }
  feed(b) { const v = new DataView(b.buffer, b.byteOffset, b.byteLength), x = new Float32Array(b.length >> 1); for (let i = 0; i < x.length; i++) x[i] = v.getInt16(2 * i, true); this.add(x); }
  get time() { return this.n / this.fs; }
  drop(seconds) { shorten(this, seconds); }
}
export function micSound(x, fs) { const s = new MicStream(fs, x.length); s.add(x); return s; }
// Only a camera: silence takes the place of the sound, so that there is a time line. `none` tells that nothing was heard.
export function noSound(fs, seconds) { return Object.assign(new MicStream(fs, Math.ceil(seconds * fs)), { none: true, until(t) { const n = Math.round(t * fs) - this.n; if (n > 0) this.add(new Float32Array(n)); return this; } }); }

export function decodeSound(b, info) {
  const s = new SoundStream(info, Math.ceil(b.length / 1604) * PAIRS);
  s.feed(b);
  s.mic = s.mic.subarray(0, s.n); s.aimed = s.aimed.subarray(0, s.n);
  return s;
}

export function median(values) {
  const v = Float32Array.from(values).filter(x => x === x).sort();
  if (!v.length) return NaN;
  const h = v.length >> 1;
  return v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2;
}

// Power map, row by row. Impossible values become NaN: not positive, or 40 dB above the middle value.
export function readMap(a, b) {
  const raw = new Float32Array(CELLS), out = new Float32Array(CELLS);
  new Uint8Array(raw.buffer).set(a, 0);
  new Uint8Array(raw.buffer).set(b, 1536);
  for (let i = 0; i < CELLS; i++) if (!(raw[i] > 0) || raw[i] === Infinity) raw[i] = NaN;
  const limit = 1e4 * median(raw);
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
    const v = raw[c * ROWS + r];
    out[r * COLS + c] = v <= limit ? v : NaN;
  }
  return out;
}

// The bands used in a recording: [{ from, to, low, high }], seconds and Hz. Empty if no band was set.
export function bands(info, duration) {
  if (!info.band) return [];
  const starts = [[0, ...info.band], ...(info.band_changes || [])];
  return starts.map(([from, low, high], i) => ({ from, to: starts[i + 1]?.[0] ?? duration, low, high })).filter(b => b.from < b.to);
}

// Stretches where the loudest point is at least `rise` dB above its middle value. Pauses under 0.2 s do not split one.
export function findEvents(peak, mapTime, rise = 6) {
  const limit = median(peak) * 10 ** (rise / 10), events = [];
  let from = -1, end = -1;
  for (let i = 0; i < peak.length; i++) if (peak[i] >= limit) {
    if (from >= 0 && i - end > 5) { events.push([mapTime[from], mapTime[end]]); from = -1; }
    if (from < 0) from = i;
    end = i;
  }
  if (from >= 0) events.push([mapTime[from], mapTime[end]]);
  return events;
}

// The moment the sound began, on the clock of the arrival times: the best estimate is the piece with the least delay.
export function soundStart(info, duration) {
  if (!info.sound_times?.length) return 0;
  const rate = info.sound_times.reduce((sum, [, n]) => sum + n, 0) / duration;
  let bytes = 0, start = Infinity;
  for (const [t, n] of info.sound_times) { bytes += n; start = Math.min(start, t - bytes / rate); }
  return start;
}

// Split concatenated JPEG pictures: an end marker followed by a start marker.
export function splitJpegs(b) {
  const at = [];
  if (b[0] === 0x1a && b[1] === 0x45) { // the film file itself: it keeps the pictures whole, with a few bytes of its own in between
    const out = [];
    for (let i = 0, start = -1; i + 1 < b.length; i++) {
      if (b[i] !== 0xff) continue;
      if (start < 0 && b[i + 1] === 0xd8 && b[i + 2] === 0xff) start = i;
      else if (start >= 0 && b[i + 1] === 0xd9) { out.push(b.subarray(start, i + 2)); start = -1; i++; }
    }
    return out;
  }
  for (let i = 0; i + 2 < b.length; i++)
    if (b[i] === 0xff && b[i + 1] === 0xd8 && b[i + 2] === 0xff && (i === 0 || (b[i - 2] === 0xff && b[i - 1] === 0xd9) || b[i - 1] === 0)) at.push(i);
  return at.map((p, i) => b.subarray(p, at[i + 1] ?? b.length));
}

// Up to `count` separate peaks of a map, loudest first, none weaker than `range` dB below the loudest.
export function peaks(m, count, range) {
  const found = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const v = m[r * COLS + c];
    if (!(v > 0)) continue;
    let top = true;
    for (let y = Math.max(0, r - 2); top && y <= Math.min(ROWS - 1, r + 2); y++)
      for (let x = Math.max(0, c - 2); x <= Math.min(COLS - 1, c + 2); x++) if (m[y * COLS + x] > v) { top = false; break; }
    if (top) found.push({ c, r, v });
  }
  found.sort((p, q) => q.v - p.v);
  return found.filter(p => 10 * Math.log10(found[0].v / p.v) <= range).slice(0, count);
}

// ---- thermal ----
export const TW = 256, TH = 192, TFRAME = 176128;

// Frames are kept as whole numbers of 0.01 °C above -100 °C, the same in every recording. The sensor's raw counts drift: one
// wall "fell" by 2 °C in 30 s. The camera corrects this in its own hot and cold readings, so each frame takes the correction
// that these readings show around its time. They come every 10 frames and lag when something moves, so only calm ones count.
export const HEAT = { slope: 0.01, offset: -100, counts: 26.45 }; // counts: raw counts per °C
const CALM = 12, AROUND = 50; // frames
export class HeatStream {
  constructor() {
    Object.assign(this, { frames: [], frozen: [], range: [], times: [], shift: [], lo: 65535, hi: 0, slope: HEAT.slope, offset: HEAT.offset, raw: null, ends: [], marks: [] });
  }

  // view: bytes with the raw picture at `at` and the camera's summary at `summary`. t: seconds.
  push(view, at, summary, t) { const f = this.read(view, at, summary, t); this.settle(f, this.frames.length, this.frames.length - AROUND, this.frames.length); }

  drop(seconds) { // as with sound
    const m = this.times.filter(t => t < seconds).length;
    for (const l of [this.frames, this.frozen, this.range, this.times, this.shift, this.ends, this.marks]) l.splice(0, m);
    this.times.forEach((t, i) => { this.times[i] = t - seconds; });
  }

  read(view, at, summary, t) {
    const f = new Uint16Array(TW * TH), before = this.raw;
    let lo = 65535, hi = 0, same = !!before;
    for (let p = 0; p < f.length; p++) {
      const v = f[p] = view.getUint16(at + 2 * p, true);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
      if (same && v !== before[p]) same = false;
    }
    this.raw = f; this.frozen.push(same); this.times.push(t); this.ends.push([lo, hi]);
    const w = o => view.getUint16(summary + 2 * o, true), recent = this.ends.slice(-CALM - 1), mark = [];
    if (w(0) === 0xffff && w(1) === 0xeeee) for (const [k, x, code] of [[0, lo, w(5)], [1, hi, w(2)]]) {
      const all = recent.map(e => e[k]), off = code / 64 - 50 - x / HEAT.counts;
      if (recent.length > CALM && Math.max(...all) - Math.min(...all) <= 6) mark.push(off); else this.first ??= off;
    }
    this.marks.push(mark);
    return f;
  }

  // Turns raw frame i into °C with the readings of frames from..to.
  settle(f, i, from, to) {
    const near = this.marks.slice(Math.max(0, from), to + 1).flat(), off = near.length >= 5 ? median(near) : this.shift.at(-1) ?? this.first ?? -168.7;
    const code = v => Math.min(65535, Math.max(0, Math.round((v / HEAT.counts + off - HEAT.offset) / HEAT.slope))), [lo, hi] = this.ends[i].map(code), out = new Uint16Array(f.length);
    const k = 1 / HEAT.counts / HEAT.slope, d = (off - HEAT.offset) / HEAT.slope + 0.5;
    for (let p = 0; p < f.length; p++) { const v = f[p] * k + d; out[p] = v < 0 ? 0 : v > 65535 ? 65535 : v; }
    this.frames.push(out); this.shift.push(off); this.range.push([lo, hi]);
    this.lo = Math.min(this.lo, lo); this.hi = Math.max(this.hi, hi);
  }
}

// A raw file. Without times, the frames are 1/25 s apart.
export function decodeHeat(b, times) {
  const h = new HeatStream(), n = Math.floor(b.length / TFRAME), view = new DataView(b.buffer, b.byteOffset, b.byteLength), raw = [];
  for (let i = 0; i < n; i++) raw.push(h.read(view, i * TFRAME, i * TFRAME + 0x2a800, times?.[i] ?? i / 25));
  for (let i = 0; i < n; i++) { h.settle(raw[i], i, i - AROUND, i + AROUND); raw[i] = null; }
  if (n && h.first === undefined && !h.marks.some(m => m.length)) h.guessed = true; // no readings from the camera at all
  return h;
}
