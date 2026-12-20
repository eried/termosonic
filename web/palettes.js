// Colour palettes, all our own ramps. A palette is a list of hex colours, dark end first. No DOM use.
const R = text => text.split(" ").map(h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)));
const BASE = {
  Iron: "08031f 5c0d85 d12e5c fa941f fff7c7", Ocean: "050d29 0838bf 0d7aff 40d1ff edffff", White: "000000 ffffff",
  Lava: "000000 4a0606 b3200c ff7a00 ffe27a ffffff", Ember: "0b0a12 3d1020 8c1f28 d9542b ffb45c", Furnace: "000010 2b0050 8a0060 e0303a ff9a1a ffff90",
  Arctic: "061826 0d4a6b 2d8fb0 8fd0dc ffffff", Glacier: "0a1030 2b4a8c 6f8fd0 b9cbee ffffff", Deep: "000814 003049 00687a 33a6a0 c9f2d8",
  Forest: "04120a 0e3b22 2c7a3d 8cbf4a f3f7b0", Moss: "0d1108 374018 748033 bcb964 f7f0c2", Night: "000600 003a08 00902a 6cff7a e8ffe8",
  Amber: "0a0500 4f2500 b56000 ffae1a fff3c4", Copper: "0a0605 4b2a1c 9a5a3a dd9868 ffe6cf", Sepia: "120c08 4c3826 8f7352 cdb58d fbf2df",
  Rose: "14060f 5a1640 b03a72 ef86a4 ffeaec", Grape: "0a0618 35196b 7a3fb5 c28ae0 fbeaff", Dusk: "0a0f2e 3c2a72 94457f e27d6a ffe0a3",
  Dawn: "15123a 5c3a86 c0587f f79b6d fdf0b5", Neon: "05001a 4a00c8 e000b8 ff6a3d faff5a", Berry: "0b0620 3a0f5c 8a1f74 d9527a ffb08a fff0d0",
  Meadow: "10122e 1f4a5c 2f8a6a 9ac94a fff59a", Rainbow: "1a1a8c 0078d8 00b8a0 60c830 f8d800 f06000 c00028", "Rainbow high contrast": "000000 2000a0 0060ff 00d0d0 10b030 f0f000 ff7000 e00000 ff60c0 ffffff",
  Medical: "000000 301070 0050c8 00a890 80d020 ffd000 ff5000 ffffff", Steel: "0a0c10 323a46 6c7a8c aebac8 f6f9fc", "Hot metal": "000000 900000 ff6000 ffff00 ffffff",
  Change: "1c5fd0 6fa3ea d9d9d9 f08a55 c2340c", "Red on grey": "101010 505050 909090 c8c8c8 ff2010", "Blue on grey": "1060ff 404040 808080 c0c0c0 ffffff",
};
export const PALETTES = Object.fromEntries(Object.entries(BASE).flatMap(([n, c]) => { const s = R(c); return [[n, s], [`${n}, reversed`, [...s].reverse()]]; }));
export const DEFAULT = { heat: "Iron", sound: "Ocean" };
export const fromHex = list => R(list.map(x => x.replace("#", "")).join(" "));

export function colour(stops, t) {
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
  return stops[i].map((v, k) => v + (stops[i + 1][k] - v) * f);
}

// For sound and heat as one picture: one colour for warm and one for loud. Where both are, the two add up, in these pairs to about white.
export const PAIRS = { "Orange and blue": ["#ff8f1f", "#1f80ff"], "Red and cyan": ["#ff3a28", "#18d2e0"], "Magenta and green": ["#ff30d0", "#22dd40"], "Yellow and violet": ["#ffd21c", "#5a48ff"], "Red and blue": ["#ff4632", "#3c6cff"], "Amber and teal": ["#ffa436", "#0cb0a4"], "White and blue": ["#f4efe6", "#1c62ff"] };

export const SIZE = 1024;
// Colour table over the whole span. steps: number of flat colours, 0 is smooth. bend: -1 to 1, gives the low or the high end
// more colours. From `split` (0 to 1) on, the second palette takes over.
export function table(stops, { steps = 0, bend = 0, split = null, second = null } = {}) {
  const out = new Uint8Array(SIZE * 4), power = 2 ** (-2 * bend);
  for (let i = 0; i < SIZE; i++) {
    let t = i / (SIZE - 1), s = stops;
    if (split !== null && second) { if (t >= split) { s = second; t = (t - split) / Math.max(1e-6, 1 - split); } else t /= Math.max(1e-6, split); }
    t **= power;
    if (steps > 1) t = Math.min(steps - 1, Math.floor(t * steps)) / (steps - 1);
    out.set(colour(s, t).map(Math.round), i * 4);
    out[i * 4 + 3] = 255;
  }
  return out;
}
export const gradient = stops => `linear-gradient(90deg, ${stops.map(c => `rgb(${c})`).join(", ")})`;
