// Smallest useful MP4 writer: one video track and perhaps one sound track, all samples in memory. No DOM use.
const join = list => { const out = new Uint8Array(list.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of list) { out.set(x, at); at += x.length; } return out; };
const u = (...list) => join(list.map(([bytes, v]) => { const b = new Uint8Array(bytes); for (let i = bytes - 1; i >= 0; i--) { b[i] = v % 256; v = Math.floor(v / 256); } return b; }));
const u8 = (...v) => Uint8Array.from(v), u16 = (...v) => u(...v.map(x => [2, x])), u32 = (...v) => u(...v.map(x => [4, x]));
const text = s => new TextEncoder().encode(s), zero = n => new Uint8Array(n);
const box = (name, ...body) => { const b = join(body); return join([u32(b.length + 8), text(name), b]); };
const full = (name, flags, ...body) => box(name, u32(flags), ...body);
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

function entry(t) {
  if (t.kind === "sound") {
    const d = t.description, es = join([u16(0), u8(0), u8(4, 13 + 2 + d.length, 0x40, 0x15), zero(3), u32(0, 0), u8(5, d.length), d, u8(6, 1, 2)]);
    return box("mp4a", zero(6), u16(1), zero(8), u16(1, 16), zero(4), u32(t.scale * 65536), full("esds", 0, u8(3, es.length), es));
  }
  const avc = t.codec.startsWith("avc"), [, profile, level, depth] = t.codec.split(".").map(Number);
  const config = avc ? box("avcC", t.description) : full("vpcC", 0x1000000, u8(profile, level, depth << 4 | 2, 1, 1, 1), u16(0));
  return box(avc ? "avc1" : "vp09", zero(6), u16(1), zero(16), u16(t.width, t.height), u32(0x480000, 0x480000, 0), u16(1), zero(32), u16(24, 0xffff), config);
}
const runs = list => { const out = []; for (const v of list) { if (out.at(-1)?.[1] === v) out.at(-1)[0]++; else out.push([1, v]); } return out; };

// tracks: [{ kind: "video"|"sound", codec, description, width, height, scale (ticks per second), samples: [{ data, key, ticks }] }]
export function mp4(tracks) {
  const length = t => t.samples.reduce((n, s) => n + s.ticks, 0), ms = t => Math.round(length(t) / t.scale * 1000), long = Math.max(...tracks.map(ms));
  const build = starts => join([box("ftyp", text("isom"), u32(512), text("isomiso2mp41")), box("moov",
    full("mvhd", 0, u32(0, 0, 1000, long, 0x10000), u16(0x100), zero(10), MATRIX, zero(24), u32(tracks.length + 1)),
    ...tracks.map((t, i) => { const video = t.kind === "video", time = runs(t.samples.map(s => s.ticks)), keys = t.samples.flatMap((s, k) => s.key ? [k + 1] : []);
      return box("trak",
        full("tkhd", 3, u32(0, 0, i + 1, 0, ms(t)), zero(8), u16(0, 0, video ? 0 : 0x100, 0), MATRIX, u32(video ? t.width * 65536 : 0, video ? t.height * 65536 : 0)),
        box("mdia", full("mdhd", 0, u32(0, 0, t.scale, length(t)), u16(0x55c4, 0)), full("hdlr", 0, zero(4), text(video ? "vide" : "soun"), zero(12), text("stethotherm\0")),
          box("minf", video ? full("vmhd", 1, zero(8)) : full("smhd", 0, zero(4)), box("dinf", full("dref", 0, u32(1), full("url ", 1))),
            box("stbl", full("stsd", 0, u32(1), entry(t)), full("stts", 0, u32(time.length, ...time.flat())), ...(video ? [full("stss", 0, u32(keys.length, ...keys))] : []),
              full("stsc", 0, u32(1, 1, t.samples.length, 1)), full("stsz", 0, u32(0, t.samples.length, ...t.samples.map(s => s.data.length))), full("stco", 0, u32(1, starts[i]))))));
    }))]);
  const head = build(tracks.map(() => 0)).length + 8, starts = [];
  let at = head;
  for (const t of tracks) { starts.push(at); at += t.samples.reduce((n, s) => n + s.data.length, 0); }
  if (at > 2 ** 32) throw new Error("the video is over 4 GB");
  return [build(starts), u32(at - head + 8), text("mdat"), ...tracks.flatMap(t => t.samples.map(s => s.data))];
}
