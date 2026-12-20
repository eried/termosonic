// Pictures for building a 3D model: heat as 16-bit PNG with one scale for every recording, and the camera pictures of the same moments.
import { HEAT, TW, TH } from "./decode.js";

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export function crc32(b, c = 0xffffffff) { for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
const text = s => new TextEncoder().encode(s);
const join = list => { const out = new Uint8Array(list.reduce((a, x) => a + x.length, 0)); let at = 0; for (const x of list) { out.set(x, at); at += x.length; } return out; };
const packed = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());

export const CODE = { zero: HEAT.offset, step: HEAT.slope }; // °C = zero + step * pixel, always
export async function png16(values, w, h) {
  const rows = new Uint8Array((2 * w + 1) * h), view = new DataView(rows.buffer), head = new Uint8Array(13), hv = new DataView(head.buffer);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) view.setUint16(y * (2 * w + 1) + 1 + 2 * x, Math.min(65535, Math.max(0, Math.round(values[y * w + x]))));
  hv.setUint32(0, w); hv.setUint32(4, h); head[8] = 16; // 16 bit grey
  const part = (name, body) => { const b = join([text(name), body]), out = new Uint8Array(b.length + 8), v = new DataView(out.buffer); v.setUint32(0, body.length); out.set(b, 4); v.setUint32(b.length + 4, crc32(b)); return out; };
  return join([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), part("IHDR", head), part("IDAT", await packed(rows)), part("IEND", new Uint8Array(0))]);
}

// files: [{ name, data }]. Stored as they are, the pictures are already small.
export function zip(files) {
  const body = [], list = [];
  let at = 0;
  for (const { name, data } of files) {
    const n = text(name), crc = crc32(data), make = (size, sig, from) => { const b = new Uint8Array(size), v = new DataView(b.buffer); v.setUint32(0, sig, true); v.setUint16(from, 20, true); v.setUint16(from + 2, 0x800, true); v.setUint16(from + 8, 0x21, true); v.setUint32(from + 10, crc, true); v.setUint32(from + 14, data.length, true); v.setUint32(from + 18, data.length, true); v.setUint16(from + 22, n.length, true); return [b, v]; };
    const [local] = make(30, 0x04034b50, 4), [entry, v] = make(46, 0x02014b50, 6);
    v.setUint16(4, 20, true); v.setUint32(42, at, true);
    body.push(local, n, data); list.push(entry, n);
    at += 30 + n.length + data.length;
  }
  const size = list.reduce((a, x) => a + x.length, 0), end = new Uint8Array(22), v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, size, true); v.setUint32(16, at, true);
  return [...body, ...list, end];
}

// The sharpest frame of each stretch of time. Not while the picture stood still, nor just after it, when the readings jump.
// The files of a .zip, by name. Each is unpacked only when asked for: `await files.get(name)()` gives its bytes.
export async function unzip(blob) {
  const view = async (a, b) => new DataView(await blob.slice(a, b).arrayBuffer()), from = Math.max(0, blob.size - 65558), end = await view(from), files = new Map();
  let e = end.byteLength - 22;
  while (e >= 0 && end.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("this is not a whole .zip file");
  const at = end.getUint32(e + 16, true), list = await view(at, at + end.getUint32(e + 12, true));
  for (let p = 0; p + 46 <= list.byteLength && list.getUint32(p, true) === 0x02014b50;) {
    const packed = list.getUint16(p + 10, true), size = list.getUint32(p + 20, true), n = list.getUint16(p + 28, true), start = list.getUint32(p + 42, true);
    files.set(new TextDecoder().decode(new Uint8Array(list.buffer, p + 46, n)), async () => {
      const head = await view(start, start + 30), a = start + 30 + head.getUint16(26, true) + head.getUint16(28, true), part = blob.slice(a, a + size);
      return new Uint8Array(await (packed ? new Response(part.stream().pipeThrough(new DecompressionStream("deflate-raw"))) : part).arrayBuffer());
    });
    p += 46 + n + list.getUint16(p + 30, true) + list.getUint16(p + 32, true);
  }
  return files;
}

export function pick(heat, most = 200, rest = 5, fits = () => true) {
  const good = [];
  let wait = 0;
  heat.frames.forEach((f, i) => {
    if (heat.frozen[i]) { wait = rest; return; }
    if (wait-- > 0 || !fits(heat.times[i])) return;
    let s = 0;
    for (let y = 1; y < TH - 1; y += 2) for (let x = 1; x < TW - 1; x += 2) { const p = y * TW + x, a = f[p + 1] - f[p - 1], b = f[p + TW] - f[p - TW]; s += a * a + b * b; }
    good.push([i, s]);
  });
  const n = Math.min(most, good.length), out = [];
  for (let k = 0; k < n; k++) out.push(good.slice(Math.floor(k * good.length / n), Math.floor((k + 1) * good.length / n)).reduce((a, x) => x[1] > a[1] ? x : a)[0]);
  return out;
}

// rec: the open recording. facts: what else is known about it.
export async function modelFiles(rec, facts, progress = () => {}) {
  const { heat } = rec, files = [], frames = [], shot = t => rec.shots.reduce((a, s, j) => Math.abs(s - t) < Math.abs(rec.shots[a] - t) ? j : a, 0);
  const chosen = pick(heat, 200, 5, t => !rec.shots.length || Math.abs(rec.shots[shot(t)] - t) < 0.05);
  for (const [k, i] of chosen.entries()) {
    const name = String(k + 1).padStart(4, "0"), t = heat.times[i], entry = { heat: `thermal/${name}.png`, time: t, recorded_frame: i, raw_offset: heat.shift[i] };
    files.push({ name: entry.heat, data: await png16(heat.frames[i], TW, TH) });
    if (rec.shots.length) {
      const c = shot(t);
      Object.assign(entry, { camera: `rgb/${name}.jpg`, camera_time: rec.shots[c] });
      files.push({ name: entry.camera, data: rec.pictures[c] });
    }
    frames.push(entry);
    if (k % 10 === 0) progress(k / chosen.length);
  }
  const about = {
    about: "Heat and camera pictures of the same moments, for building a 3D model. The two cameras have different lenses and places: the pictures are not registered to each other.",
    celsius: `${CODE.zero} + ${CODE.step} * pixel`, same_scale_in_every_recording: true, temperatures_are_estimates: "about 2 °C either way, not checked against a reference",
    from_raw: `celsius = raw / ${HEAT.counts} + raw_offset of the frame`, raw_offset: "follows the camera's own hot and cold readings, because the raw counts drift",
    stood_still: facts.still, frames, ...facts.more,
    lens_heat: "unknown", lens_camera: "unknown", offset_between_cameras: "unknown", emissivity: "unknown", distance: "unknown", known_length_in_scene: "unknown",
  };
  return [{ name: "about.json", data: text(JSON.stringify(about, null, 1)) }, ...files];
}
