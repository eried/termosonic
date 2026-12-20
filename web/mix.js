// Sound and heat as one picture. h and s run from 0 to 1: how warm and how loud a place looks in its own colours. No DOM use.
// Every formula gets h and s after the balance between them.
export const FORMULAS = {
  two: { name: "Two colours", text: "one for warm, one for loud, both add up", duo: true, f: (h, s) => Math.max(h, s) },
  and: { name: "Warm and loud", text: "√(h × s)", f: (h, s) => Math.sqrt(h * s) },
  or: { name: "Warm or loud", text: "max(h, s)", f: (h, s) => Math.max(h, s) },
  mean: { name: "Average", text: "(h + s) / 2", f: (h, s) => (h + s) / 2 },
  heat: { name: "Warm, not loud", text: "h × (1 − s)", f: (h, s) => h * (1 - s) },
  sound: { name: "Loud, not warm", text: "s × (1 − h)", f: (h, s) => s * (1 - h) },
};
// balance: 0 only heat, 0.5 both in full, 1 only sound.
export const weights = balance => [Math.min(1, 2 - 2 * balance), Math.min(1, 2 * balance)];

// The slider in the top row. at: 0 only sound, 0.5 both in full, 1 only heat.
// magnet: where the hand is (0 to 1) to where the slider stands. It rests for a while at each of the three stops, and
// everything between them is stretched, so nothing jumps. rough: the way back.
const REST = 0.07, ROOM = 0.5 - 2 * REST;
export const magnet = x => x <= REST ? 0 : x >= 1 - REST ? 1 : Math.abs(x - 0.5) <= REST ? 0.5 : x < 0.5 ? (x - REST) / ROOM / 2 : 0.5 + (x - 0.5 - REST) / ROOM / 2;
export const rough = at => at <= 0 ? 0 : at >= 1 ? 1 : at === 0.5 ? 0.5 : at < 0.5 ? REST + at * 2 * ROOM : 0.5 + REST + (at - 0.5) * 2 * ROOM;
// A keyframe from before the slider: which layer was in front and which ones were seen.
export function placed(k) {
  if (k.at >= 0 && k.at <= 1) return k;
  const { heat = 0, sound = 0 } = k.look, at = k.kind === "mix" ? 0.5 : sound <= 0.01 ? 1 : heat <= 0.01 ? 0 : k.kind === "sound" ? 0.49 : 0.51;
  return { ...k, at, look: { ...k.look, heat: heat > 0.01 ? heat : 0.7, sound: sound > 0.01 ? sound : 0.85 } };
}

// Reads a formula typed by the user, such as "h^2 * s" or "max(h, s) - 0.2". Returns (h, s) => number. Throws a plain sentence.
const CALLS = { min: [2, Math.min], max: [2, Math.max], pow: [2, Math.pow], sqrt: [1, Math.sqrt], abs: [1, Math.abs], exp: [1, Math.exp], log: [1, Math.log] };
export function formula(text) {
  const tokens = text.toLowerCase().replaceAll("×", "*").replaceAll("−", "-").replaceAll("√", "sqrt").match(/\d+\.?\d*|\.\d+|[a-z]+|\S/g) || [];
  let at = 0;
  const take = t => tokens[at] === t && ++at, need = t => { if (!take(t)) throw new Error(t === ")" && at < tokens.length ? `"${tokens[at]}" does not fit there` : `"${t}" is missing`); };
  const chain = (next, ops) => () => { let a = next(); for (;;) { const op = Object.keys(ops).find(take); if (!op) return a; const l = a, r = next(), f = ops[op]; a = (h, s) => f(l(h, s), r(h, s)); } };
  const sum = chain(chain(sign, { "*": (a, b) => a * b, "/": (a, b) => a / b }), { "+": (a, b) => a + b, "-": (a, b) => a - b });
  function sign() { if (take("-")) { const a = sign(); return (h, s) => -a(h, s); } return power(); }
  function power() { const a = one(); if (!take("^")) return a; const b = sign(); return (h, s) => a(h, s) ** b(h, s); }
  function one() {
    const t = tokens[at++];
    if (t === undefined) throw new Error("the formula stops too early");
    if (t === "(") { const a = sum(); need(")"); return a; }
    if (t === "h") return h => h;
    if (t === "s") return (h, s) => s;
    if (/^[\d.]/.test(t) && Number.isFinite(+t)) return () => +t;
    if (!Object.hasOwn(CALLS, t)) throw new Error(`"${t}" is unknown. Use h, s, numbers and ${Object.keys(CALLS).join(", ")}`);
    const [n, f] = CALLS[t], args = [];
    need("("); args.push(sum()); while (args.length < n) { need(","); args.push(sum()); } need(")");
    return n === 1 ? (h, s) => f(args[0](h, s)) : (h, s) => f(args[0](h, s), args[1](h, s));
  }
  const all = sum();
  if (at < tokens.length) throw new Error(`"${tokens[at]}" does not fit there`);
  return all;
}

// For every cell of a w x h picture: where it lies on a layer of cols x rows. place: (u, v) => { u, v } or null.
export function lookup(w, h, cols, rows, place) {
  const at = new Float32Array(w * h * 2).fill(-1);
  for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p += 2) {
    const q = place((x + 0.5) / w, (y + 0.5) / h);
    if (q) { at[p] = q.u * cols - 0.5; at[p + 1] = q.v * rows - 0.5; }
  }
  return at;
}
export function sample(values, cols, rows, x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, v = (a, b) => values[Math.min(rows - 1, Math.max(0, b)) * cols + Math.min(cols - 1, Math.max(0, a))];
  return (v(i, j) * (1 - f) + v(i + 1, j) * f) * (1 - g) + (v(i, j + 1) * (1 - f) + v(i + 1, j + 1) * f) * g;
}
