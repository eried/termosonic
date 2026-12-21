import { Slider } from "./slider.js";
// Two recordings, on each other or beside each other. Both are seen from the same side, with the same colours and the same
// measuring places, and play together. What is changed on one of them is changed on the other.
// The slider goes from only the first to only the second. How both are shown between them is a choice: faded, cut by a line, or side by side.
export const HOW = ["fade", "line", "apart"];
// What of the second one covers the first: how much it is seen, and where it begins from the left.
export const cover = (how, at) => how === "line" ? { seen: at > 0 ? 1 : 0, from: at > 0 && at < 1 ? 1 - at : 0 } : { seen: how === "apart" && at > 0 ? 1 : at, from: 0 };
const round = (k, v) => typeof v === "number" ? Math.round(v * 1e4) / 1e4 : v;

// What differs between two states, each { key: text }.
export const changed = (a, b) => Object.keys(a).filter(k => a[k] !== b[k]);
export const texts = state => Object.fromEntries(Object.entries(state).map(([k, v]) => [k, JSON.stringify(v, round) ?? "null"]));
// Which changes go which way. When both changed the same thing, the first one counts.
export function exchange(mine, yours, lastMine, lastYours) {
  const there = changed(mine, lastMine), back = changed(yours, lastYours).filter(k => !there.includes(k));
  return { there, back };
}
// One colour scale that holds both. Sound only if both were heard by the same kind of device.
export function together(a, b, range) {
  const heat = a.heat && b.heat, sound = a.sound && b.sound && a.alone === b.alone;
  if (!heat && !sound) return null;
  const [lo, hi] = heat ? [Math.min(a.heat[0], b.heat[0]), Math.max(a.heat[1], b.heat[1])] : a.heat || b.heat || [18, 40];
  return { on: true, set: true, lo: Math.floor(lo), hi: Math.ceil(hi), range, sound: sound ? Math.max(a.sound, b.sound) : null, shown: sound ? Math.max(a.shown, b.shown) : null };
}
const signed = (v, n = 1) => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(n)}`;
// How the second one differs as a whole, in a few words.
export function difference(a, b) {
  const out = [];
  if (a.heat && b.heat) out.push(`Hottest ${signed(b.heat[1] - a.heat[1])} °C`);
  if (a.sound && b.sound && a.alone === b.alone) out.push(`${out.length ? "loudest" : "Loudest"} ${signed(10 * Math.log10(b.sound / a.sound))} dB`);
  return out.join(", ");
}
export const against = (a, b, unit) => [a, b].every(Number.isFinite) ? `${a.toFixed(1)} and ${b.toFixed(1)} ${unit} (${signed(b - a)})` : null;

export class Pair {
  constructor(app) {
    this.app = app; this.shift = 0; this.other = null; this.at = 0.5; this.how = "fade";
    try { const how = localStorage.getItem("compare"); if (HOW.includes(how)) this.how = how; } catch { /* first use */ }
    const { $ } = app, f = this.frame = document.createElement("iframe");
    f.id = "other"; f.title = "The other recording"; f.src = "index.html?beside"; $("stage").after(f); // above the first picture, below its marks
    this.slider = new Slider($("pair-at"), { at: () => this.at, set: v => this.slide(v), may: () => true, begins: () => {}, says: e => app.tip(e, `${app.name()} ${Math.round(100 - this.at * 100)} %, ${this.other?.name || ""} ${Math.round(this.at * 100)} %`) });
    for (const b of $("pair-how").children) b.onclick = () => { this.how = b.dataset.how; try { localStorage.setItem("compare", this.how); } catch { /* not kept */ } if (this.only) this.at = 0.5; this.lay(); };
    const line = $("pair-line"), pull = e => { const r = $("view").getBoundingClientRect(), x = (e.clientX - r.left) / r.width; this.slide(x < 0.02 ? 1 : x > 0.98 ? 0 : 1 - x); };
    line.onpointerdown = e => { if (e.button) return; this.slider.stop(); line.setPointerCapture(e.pointerId); };
    line.onpointermove = e => { if (e.buttons && line.hasPointerCapture(e.pointerId)) pull(e); };
    const t = $("time-b");
    const to = e => { if (!this.ready) return; const r = t.getBoundingClientRect(); this.shift = this.other.timeAt(e.clientX - r.left, r.width) - app.now(); app.redraw(); };
    t.onpointerdown = e => { if (e.button) return; app.stop(); t.setPointerCapture(e.pointerId); to(e); };
    t.onpointermove = e => { if (e.buttons) to(e); };
    t.ondblclick = () => { this.shift = 0; app.redraw(); };
    $("pair-pick").onchange = e => { this.show(e.target.value); e.target.blur(); };
  }

  get only() { return this.at === 0 || this.at === 1; } // only one of them is seen
  get halves() { return this.how === "apart" && !this.only; }
  get doubled() { return this.ready && !this.only && !this.halves; } // both at the same place
  slide(v) {
    const was = this.halves;
    this.at = this.how === "apart" ? Math.round(v * 2) / 2 : v;
    if (was !== this.halves) this.app.resize(); else this.lay(false);
  }
  flip() { this.slider.glide(this.at < 0.5 ? 1 : 0); }
  lay(all = true) { // shows what the slider and the choice say
    if (all) { this.app.resize(); return; }
    const { app, frame, at, how, halves, other } = this, { seen, from } = halves ? { seen: 1, from: 0 } : cover(how, at), line = app.$("pair-line");
    Object.assign(frame.style, { opacity: seen, visibility: seen ? "" : "hidden", clipPath: from ? `inset(0 0 0 ${from * 100}%)` : "", pointerEvents: halves || at === 1 ? "auto" : "none" });
    app.marks.style.visibility = at === 1 ? "hidden" : "";
    other?.quiet(!halves && !this.only);
    line.hidden = !from; line.style.left = (parseFloat(frame.style.left) || 0) + (parseFloat(frame.style.width) || 0) * from + "px";
    for (const b of app.$("pair-how").children) b.ariaPressed = b.dataset.how === how;
    this.slider.show(at); app.redraw();
  }

  get ready() { return !!this.other?.ready; }

  async show(name) {
    const { app } = this, me = this.wanted = name;
    app.$("pair-says").textContent = ""; this.theirs = null; this.shift = 0;
    for (let i = 0; i < 200 && !(this.other = this.frame.contentWindow?.side); i++) await new Promise(r => setTimeout(r, 50));
    if (!this.other || me !== this.wanted || this.closed) return;
    const wrong = await this.other.open(name);
    if (me !== this.wanted || this.closed) return;
    if (wrong) { app.say(wrong, "bad"); return; }
    this.lay();
    const a = app.facts(), b = this.other.facts();
    app.colours(together(a, b, app.range()));
    app.$("pair-says").textContent = difference(a, b);
    this.mine = null; app.redraw();
  }

  place(all, up) { // all: the room for both
    const { $ } = this.app, bar = $("pair-bar"), gap = 2, cut = this.halves;
    const brief = innerWidth < 600, word = (b, t) => { b.querySelector("span").textContent = brief ? t.replace(/^\d{8}-(\d\d)(\d\d)\d\d$/, "$1:$2") : t; b.ariaLabel = t; };
    word($("pair-at").children[1], this.app.name()); word($("pair-at").lastElementChild, this.other?.ready ? this.other.name : "");
    Object.assign(bar.style, { left: all.x + "px", width: all.w + "px", top: all.y + 8 + "px" });
    const below = bar.offsetHeight + 16;
    if (up) all = { ...all, y: all.y + below, h: all.h - below }; // upright there is no room to lie on the picture
    const w = !cut || up ? all.w : Math.floor((all.w - gap) / 2), h = cut && up ? Math.floor((all.h - gap) / 2) : all.h;
    const x = cut && !up ? all.x + w + gap : all.x, y = cut && up ? all.y + h + gap : all.y;
    Object.assign(this.frame.style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px" });
    const top = up ? 14 : below, under = up ? 0 : below;
    Object.assign($("pair-line").style, { top: all.y + under + "px", height: all.h - under + "px" });
    this.other?.room(top); this.lay(false);
    return { w, h, top, y: all.y };
  }

  // Before each picture: the same for both, at the same moment.
  follow() {
    if (!this.ready) return;
    const { app, other } = this, mine = texts(app.common()), yours = texts(other.common());
    const { there, back } = this.mine ? exchange(mine, yours, this.mine, this.yours) : { there: Object.keys(mine), back: [] };
    const pick = (from, keys) => Object.fromEntries(keys.map(k => [k, JSON.parse(from[k])]));
    if (there.length) other.wear(pick(mine, there));
    if (back.length) app.wear(pick(yours, back));
    if (there.length || back.length || !this.mine) { this.mine = texts(app.common()); this.yours = texts(other.common()); }
    other.at(app.now() + this.shift);
    if (other.drawn !== this.seen) { this.seen = other.drawn; app.redraw(); }
  }

  draw() { // the time line of the other one, below the first
    if (!this.ready) return;
    const c = this.app.$("time-b"), [g, W, H] = this.app.fit(c);
    if (W < 60) return;
    this.other.size(W, H);
    const from = this.other.canvas;
    if (from.width) g.drawImage(from, 0, 0, W, H);
  }

  // As it is seen, with the names. shot(size, spot, bare): the first one, marks(g): both values on it.
  picture(shot, marks, font, inks) {
    const { at, how, halves, app, other } = this, first = shot(1, null, this.doubled), second = other.picture(this.doubled), c = document.createElement("canvas"), g = c.getContext("2d"), wide = !halves || first.width >= first.height * 0.7, top = Math.round(Math.min(first.height, first.width) * 0.05);
    c.width = halves && wide ? first.width + second.width + 4 : first.width; c.height = wide ? first.height + top : first.height + second.height + 2 * top;
    g.fillStyle = inks.back; g.fillRect(0, 0, c.width, c.height); g.fillStyle = inks.ink; g.font = `600 ${Math.round(top * 0.55)}px ${font}`; g.textBaseline = "middle";
    const name = (text, x, y, align = "left") => { g.textAlign = align; g.fillText(text, x, y); };
    if (halves) {
      const to = wide ? [first.width + 4, top] : [0, first.height + 2 * top];
      g.drawImage(first, 0, top); g.drawImage(second, ...to);
      name(app.name(), top / 3, top / 2); name(other.name, to[0] + top / 3, to[1] - top / 2);
      return c;
    }
    const { seen, from } = cover(how, at), W = first.width, H = first.height, x = Math.round(W * from);
    if (at < 1) name(app.name(), top / 3, top / 2);
    if (at > 0) name(other.name, W - top / 3, top / 2, "right");
    g.drawImage(first, 0, top);
    g.globalAlpha = seen; if (seen) g.drawImage(second, second.width * from, 0, second.width * (1 - from), second.height, x, top, W - x, H); g.globalAlpha = 1;
    if (from) { g.fillStyle = "#fff"; g.fillRect(x - 1, top, 2, H); }
    if (this.doubled) { g.translate(0, top); marks(g); }
    return c;
  }

  close() { this.closed = true; this.slider.stop(); this.other = null; this.frame.remove(); this.app.marks.style.visibility = ""; this.app.$("pair-line").hidden = true; }
}
