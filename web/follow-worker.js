// Follows platforms away from the page, so that it stays smooth. One Follower for each id.
import { Follower } from "./platform.js";
const all = new Map(), WIDE = 320;
async function grey({ jpeg, f, w, h }) {
  if (f) return { f, w, h };
  const b = await createImageBitmap(new Blob([jpeg], { type: "image/jpeg" })), W = Math.min(WIDE, b.width), H = Math.round(W * b.height / b.width), g = new OffscreenCanvas(W, H).getContext("2d", { willReadFrequently: true });
  g.imageSmoothingQuality = "medium"; g.drawImage(b, 0, 0, W, H); b.close();
  const d = g.getImageData(0, 0, W, H).data, out = new Float32Array(W * H);
  for (let p = 0; p < out.length; p++) out[p] = d[4 * p] * 0.3 + d[4 * p + 1] * 0.59 + d[4 * p + 2] * 0.11;
  return { f: out, w: W, h: H };
}
let line = Promise.resolve(); // one picture after the other, in the order they came
onmessage = ({ data }) => { line = line.then(() => one(data)).catch(e => postMessage({ id: data.id, n: data.n, wrong: String(e?.message || e) })); };
async function one({ id, n, picture, corners, end }) {
  if (end) { all.delete(id); return; }
  if (corners) { // parts of the width and height, as the size is only known here
    const { f, w, h } = await grey(picture), x = new Follower(f, w, h, corners.map(([u, v]) => [u * w - 0.5, v * h - 0.5])); all.set(id, x);
    postMessage({ id, n, w, h, rough: x.rough, empty: x.empty }); return;
  }
  const x = all.get(id); if (!x) { postMessage({ id, n, wrong: "gone" }); return; }
  const { f, w, h } = await grey(picture);
  postMessage({ id, n, ...w === x.w && h === x.h ? x.step(f) : { m: x.at, seen: false } });
}
