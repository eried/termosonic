// Reads the sound and the pictures of files from phones and cameras, and writes them as the app keeps them: .wav with one
// channel, and JPEG pictures one after the other, each with its time in it.
const text = (b, at, n) => String.fromCharCode(...b.subarray(at, at + n));

// ---------- sound ----------
export const RATE = 48000;
export async function readAudio(file) {
  const c = new OfflineAudioContext(1, 1, RATE), b = await c.decodeAudioData(await file.arrayBuffer()), out = new Float32Array(b.length);
  for (let i = 0; i < b.numberOfChannels; i++) { const x = b.getChannelData(i); for (let k = 0; k < out.length; k++) out[k] += x[k] / b.numberOfChannels; }
  return out;
}
export function writeWav(x, fs = RATE) {
  const b = new Uint8Array(44 + 2 * x.length), v = new DataView(b.buffer), put = (at, s) => { for (let i = 0; i < s.length; i++) b[at + i] = s.charCodeAt(i); };
  put(0, "RIFF"); v.setUint32(4, 36 + 2 * x.length, true); put(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, fs, true); v.setUint32(28, 2 * fs, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); put(36, "data"); v.setUint32(40, 2 * x.length, true);
  for (let i = 0; i < x.length; i++) v.setInt16(44 + 2 * i, Math.max(-1, Math.min(1, x[i])) * 32767, true);
  return b;
}
// Whole numbers from -32768 to 32767, the first channel only.
export function readWav(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 44 || text(b, 0, 4) !== "RIFF" || text(b, 8, 4) !== "WAVE") throw new Error("not a .wav file");
  let fs = 0, channels = 1;
  for (let at = 12; at + 8 <= b.length;) {
    const name = text(b, at, 4), size = v.getUint32(at + 4, true);
    if (name === "fmt ") { channels = v.getUint16(at + 10, true); fs = v.getUint32(at + 12, true); if (v.getUint16(at + 22, true) !== 16) throw new Error("only .wav with 16 bit"); }
    if (name === "data") { const n = Math.floor(Math.min(size, b.length - at - 8) / 2 / channels), x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = v.getInt16(at + 8 + 2 * channels * i, true); return { x, fs }; }
    at += 8 + size + (size & 1);
  }
  throw new Error("no sound in it");
}

// ---------- pictures with their times ----------
// A JPEG file may hold a remark. Ours is "t=1.234", right behind its start.
export function stamp(jpeg, t) {
  const s = `t=${t.toFixed(4)}`, out = new Uint8Array(jpeg.length + 4 + s.length);
  out.set([0xff, 0xd8, 0xff, 0xfe, 0, 2 + s.length]);
  for (let i = 0; i < s.length; i++) out[6 + i] = s.charCodeAt(i);
  out.set(jpeg.subarray(2), 6 + s.length);
  return out;
}
export function timeOf(b) {
  if (b[2] !== 0xff || b[3] !== 0xfe) return null;
  const s = text(b, 6, b[4] * 256 + b[5] - 2);
  return /^t=-?[\d.]+$/.test(s) ? +s.slice(2) : null;
}
// Width and height of a JPEG picture, without opening it.
export function sizeOf(b) {
  for (let at = 2; at + 9 < b.length && b[at] === 0xff;) { const k = b[at + 1]; if (k >= 0xc0 && k <= 0xcf && k !== 0xc4 && k !== 0xc8 && k !== 0xcc) return { h: b[at + 5] * 256 + b[at + 6], w: b[at + 7] * 256 + b[at + 8] }; at += 2 + b[at + 2] * 256 + b[at + 3]; }
  return { w: 640, h: 480 };
}

// ---------- video files ----------
// The list of pictures in an .mp4 or .mov file. Null if it is built in another way.
export function readMp4(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u32 = at => v.getUint32(at), long = at => u32(at) * 2 ** 32 + u32(at + 4);
  const boxes = (from, to) => { const out = []; for (let at = from; at + 8 <= to;) { let size = u32(at), head = 8; if (size === 1) { size = long(at + 8); head = 16; } else if (!size) size = to - at; if (size < head || at + size > to) break; out.push({ name: text(b, at + 4, 4), from: at + head, to: at + size }); at += size; } return out; };
  const inside = (box, ...path) => path.reduce((x, name) => x && boxes(x.from, x.to).find(y => y.name === name), box), all = { from: 0, to: b.length }, moov = inside(all, "moov");
  if (!moov) return null;
  const scaleAll = u32(inside(moov, "mvhd").from + (b[inside(moov, "mvhd").from] ? 20 : 12));
  for (const trak of boxes(moov.from, moov.to).filter(x => x.name === "trak")) {
    const hdlr = inside(trak, "mdia", "hdlr"), stbl = inside(trak, "mdia", "minf", "stbl");
    if (!hdlr || text(b, hdlr.from + 8, 4) !== "vide" || !stbl) continue;
    const part = name => inside(stbl, name), mdhd = inside(trak, "mdia", "mdhd"), scale = u32(mdhd.from + (b[mdhd.from] ? 20 : 12)), tkhd = inside(trak, "tkhd"), m = tkhd.from + (b[tkhd.from] ? 52 : 40);
    const turn = ((Math.round(Math.atan2(v.getInt32(m + 4), v.getInt32(m)) / (Math.PI / 2)) % 4) + 4) % 4; // quarter turns to the right
    const entry = boxes(part("stsd").from + 8, part("stsd").to)[0], w = v.getUint16(entry.from + 24), h = v.getUint16(entry.from + 26), more = boxes(entry.from + 78, entry.to), avc = more.find(x => x.name === "avcC"), hvc = more.find(x => x.name === "hvcC"), hex = n => n.toString(16).toUpperCase();
    let codec = null;
    if (avc) codec = "avc1." + [1, 2, 3].map(i => hex(b[avc.from + i]).padStart(2, "0")).join("");
    if (hvc) {
      const a = hvc.from, p = b[a + 1]; let flags = u32(a + 2), back = 0;
      for (let i = 0; i < 32; i++) { back = (back << 1 | flags & 1) >>> 0; flags >>>= 1; }
      const last = [...b.subarray(a + 6, a + 12)]; while (last.length && !last.at(-1)) last.pop();
      codec = [`${entry.name === "hev1" ? "hev1" : "hvc1"}.${["", "A", "B", "C"][p >> 6]}${p & 31}`, hex(back), `${p & 32 ? "H" : "L"}${b[a + 12]}`, ...last.map(hex)].join(".");
    }
    if (!codec) return null;
    const box = avc || hvc, runs = (name, size) => { const x = part(name); return x ? Array.from({ length: u32(x.from + 4) }, (_, i) => x.from + 8 + i * size) : []; };
    const sizes = part("stsz"), fixed = u32(sizes.from + 4), n = u32(sizes.from + 8), chunks = part("stco") ? runs("stco", 4).map(u32) : runs("co64", 8).map(long);
    if (!n) return null;
    const keys = part("stss") && new Set(runs("stss", 4).map(at => u32(at) - 1)), samples = Array.from({ length: n }, (_, i) => ({ size: fixed || u32(sizes.from + 12 + 4 * i), key: !keys || keys.has(i) }));
    let i = 0, t = 0; for (const at of runs("stts", 8)) for (let k = u32(at); k > 0 && i < n; k--) { samples[i++].t = t; t += u32(at + 4); }
    i = 0; for (const at of runs("ctts", 8)) for (let k = u32(at); k > 0 && i < n; k--) samples[i++].t += v.getInt32(at + 4);
    const per = runs("stsc", 12).map(at => [u32(at) - 1, u32(at + 4)]); i = 0;
    chunks.forEach((from, c) => { const many = per.findLast(x => x[0] <= c)?.[1] || 0; for (let k = 0; k < many && i < n; k++) { samples[i].at = from; from += samples[i++].size; } });
    let late = 0; const elst = inside(trak, "edts", "elst"); // the file may begin later, or leave out its start
    if (elst) { const big = b[elst.from]; for (let k = 0, at = elst.from + 8; k < u32(elst.from + 4); k++, at += big ? 20 : 12) { const media = big ? v.getInt32(at + 8) * 2 ** 32 + u32(at + 12) : v.getInt32(at + 4); if (media < 0) late += (big ? long(at) : u32(at)) / scaleAll; else { late -= media / scale; break; } } }
    return { codec, description: b.slice(box.from, box.to), w, h, turn, seconds: t / scale, samples: samples.filter(s => s.at + s.size <= b.length).map(s => ({ ...s, t: s.t / scale + late })) };
  }
  return null;
}

const WIDE = 1280, EVERY = 1 / 31; // the largest side of a kept picture, and the least time between two
// Turns the pictures between `from` and `to` seconds into JPEG with their times after `from`. tell(0 to 1) as it goes on. Returns { pictures, times, w, h }.
export async function readVideo(file, { from = 0, to = Infinity, tell = () => {}, stopped = () => false } = {}) {
  const pictures = [], times = []; let canvas = null, g = null, last = -Infinity;
  const keep = async (image, w, h, turn, t) => {
    if (t < from || t >= to || t - last < EVERY) return;
    last = t;
    const k = Math.min(1, WIDE / Math.max(w, h)), W = Math.round(w * k / 2) * 2, H = Math.round(h * k / 2) * 2, odd = turn % 2;
    if (!canvas) { canvas = new OffscreenCanvas(odd ? H : W, odd ? W : H); g = canvas.getContext("2d"); }
    g.setTransform(1, 0, 0, 1, canvas.width / 2, canvas.height / 2); g.rotate(turn * Math.PI / 2); g.drawImage(image, -W / 2, -H / 2, W, H);
    times.push(t - from); const slot = pictures.push(null) - 1; // in order, also when several are written at once
    pictures[slot] = stamp(new Uint8Array(await (await canvas.convertToBlob({ type: "image/jpeg", quality: 0.82 })).arrayBuffer()), t - from);
  };
  const done = () => { if (!pictures.length) throw new Error("no pictures could be read from it"); return { pictures, times, w: canvas.width, h: canvas.height }; };
  const list = globalThis.VideoDecoder && /\.(mp4|m4v|mov)$/i.test(file.name) ? (() => file.arrayBuffer().then(b => { try { return [readMp4(new Uint8Array(b)), new Uint8Array(b)]; } catch { return [null]; } }))() : [null], [film, bytes] = await list;
  const setup = film && { codec: film.codec, description: film.description, codedWidth: film.w, codedHeight: film.h };
  if (film && (await VideoDecoder.isConfigSupported(setup).catch(() => ({}))).supported) {
    const ready = []; let wrong = null;
    const d = new VideoDecoder({ output: f => ready.push(f), error: e => { wrong = e; } }), near = film.samples.findLastIndex(s => s.key && s.t <= from), first = Math.max(0, near), end = Math.min(to, film.seconds);
    const drain = async () => { while (ready.length) { const f = ready.shift(); try { await keep(f, f.displayWidth, f.displayHeight, film.turn, f.timestamp / 1e6); } finally { f.close(); } } };
    d.configure(setup);
    try {
      for (let i = first; i < film.samples.length && !wrong && !stopped(); i++) {
        const s = film.samples[i]; if (s.key && s.t >= to) break;
        d.decode(new EncodedVideoChunk({ type: s.key ? "key" : "delta", timestamp: Math.round(s.t * 1e6), data: bytes.subarray(s.at, s.at + s.size) }));
        while ((d.decodeQueueSize > 4 || ready.length > 4) && !wrong) { await drain(); if (d.decodeQueueSize > 4) await new Promise(r => setTimeout(r, 2)); }
        if (i % 10 === 0) tell(Math.min(1, Math.max(0, (s.t - from) / (end - from))));
      }
      const flushed = d.flush().then(() => true, () => true); let over = false; flushed.then(() => { over = true; });
      while (!over) { await drain(); await new Promise(r => setTimeout(r, 2)); }
      await drain();
    } finally { ready.forEach(f => f.close()); if (d.state !== "closed") d.close(); }
    if (stopped()) return null;
    if (pictures.length) return done();
    last = -Infinity; canvas = null; times.length = 0;
  }
  // Any other file that this browser can play: it is played through, as fast as every picture still comes.
  const video = document.createElement("video"), url = URL.createObjectURL(file);
  try {
    Object.assign(video, { muted: true, playsInline: true, preload: "auto", src: url });
    await new Promise((yes, no) => { video.onloadeddata = yes; video.onerror = () => no(new Error("this kind of video cannot be read here. Save it as .mp4 and try again")); });
    if (!video.videoWidth) throw new Error("there is no picture in it");
    const end = Math.min(to, video.duration); video.currentTime = from; video.playbackRate = 1.5;
    await new Promise((yes, no) => {
      const work = [], finish = () => Promise.all(work).then(yes, no);
      const next = (_, { mediaTime }) => { if (stopped() || mediaTime >= end) { video.pause(); finish(); return; } work.push(keep(video, video.videoWidth, video.videoHeight, 0, mediaTime)); tell((mediaTime - from) / (end - from)); video.requestVideoFrameCallback(next); };
      video.onended = finish; video.requestVideoFrameCallback(next); video.play().catch(no);
    });
    return stopped() ? null : done();
  } finally { video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url); }
}
