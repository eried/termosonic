// The video maker. A video is a row of keyframes. Each one holds the whole view: moment in the recording, camera, layers.
// Between two keyframes everything glides, so two moments close together give slow motion and equal ones a still.
import { why } from "./phone.js";
import { mp4 } from "./mp4.js";
import { plot } from "./panels.js";
import { shiftDown } from "./dsp.js";
import { placed } from "./mix.js";
import { middle, needs } from "./fit.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k;

// Camera on an arc around the point it looks at.
export function mixPose(a, b, k) {
  const ball = ([x, y, z]) => { const r = Math.hypot(x, y, z); return [r, Math.acos(clamp(y / r, -1, 1)), Math.atan2(x, z)]; };
  const p = ball(a.from), q = ball(b.from), turn = q[2] - p[2], r = p[0] * (q[0] / p[0]) ** k, up = mix(p[1], q[1], k), round = p[2] + (turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI))) * k;
  return { look: a.look.map((v, i) => mix(v, b.look[i], k)), from: [r * Math.sin(up) * Math.sin(round), r * Math.cos(up), r * Math.sin(up) * Math.cos(round)] };
}

// The same height and distance, from another side. turn: radians from the front, to the right.
export function seenFrom({ look, from: [x, y, z] }, turn) { const r = Math.hypot(x, z); return { look: [...look], from: [r * Math.sin(turn), y, r * Math.cos(turn)] }; }

// keys: [{ v (seconds in the video), t (seconds in the recording), pose, at (0 sound to 1 heat), look, height, move }] in order.
// move is how the view gets to that keyframe: "smooth", "even" or "cut". After a cut-off view the recording runs at 1x.
export function stateAt(keys, v) {
  if (!keys.length) return null;
  const i = keys.findLastIndex(k => k.v <= v), a = keys[Math.max(0, i)], b = keys[i + 1];
  if (i < 0 || !b) return a;
  if (b.move === "cut") return { ...a, t: a.t + v - a.v };
  const x = (v - a.v) / (b.v - a.v), k = b.move === "even" ? x : x * x * (3 - 2 * x);
  return { t: mix(a.t, b.t, x), at: mix(a.at, b.at, k), kind: k < 0.5 ? a.kind : b.kind, height: mix(a.height, b.height, k), pose: mixPose(a.pose, b.pose, k),
    look: Object.fromEntries(Object.keys(a.look).map(n => [n, mix(a.look[n], b.look[n], k)])) };
}
export const filmLength = f => Math.max(0, f.keys.at(-1)?.v ?? 0, ...f.captions.map(c => c.to));

export const FORMATS = { "16:9": [16, 9], "9:16": [9, 16], "1:1": [1, 1], "4:3": [4, 3] };
export const PARTS = { video: "As on the screen", heat: "Heat only", sound: "Sound picture only", camera: "Camera only", scene: "3D picture without text", graph: "Graph only", scale: "Colour scale only" };
export const fresh = () => ({ keys: [], captions: [], format: "16:9", show: { graph: true, scale: true, values: true, clock: true } });

export class Film {
  // app: what this needs from the main page, see the end of app.js.
  constructor(app) {
    Object.assign(this, { app, on: false, v: 0, playing: false, sel: null, data: fresh(), stop: false, saving: false, pane: "", tab: "presets", whole: false, seen: null });
    const { $ } = app, act = (id, f) => { $(id).onclick = () => { f(); this.refresh(); }; };
    act("f-add", () => this.add());
    for (const b of document.querySelectorAll("[data-preset]")) b.onclick = () => this.preset(b.dataset.preset);
    for (const b of document.querySelectorAll("[data-tab], [data-sheet]")) b.onclick = () => { this.tab = b.dataset.tab || b.dataset.sheet; this.sel = null; this.pane = ""; if (b.dataset.sheet) this.sheet(true); this.refresh(); };
    for (const b of document.querySelectorAll(".f-x")) b.onclick = () => this.sheet(false);
    for (const id of ["f-del", "f-del-2"]) act(id, () => this.remove());
    $("f-cap").onclick = () => this.caption();
    $("f-save").onclick = () => this.ask(filmLength(this.data) <= 0.2);
    $("f-back").onclick = () => { this.pane = ""; this.tab = "output"; this.refresh(); };
    $("f-text").oninput = e => { if (this.sel) this.sel.text = e.target.value; this.keep(); };
    // Numbers: the key or caption takes them when they make sense.
    const number = (id, f) => { $(id).onchange = e => { const x = e.target.valueAsNumber; if (Number.isFinite(x) && this.sel) f(x); this.keep(); this.refresh(); }; };
    number("f-t", x => { this.sel.t = clamp(x, 0, app.rec.duration); this.go(this.sel.v); });
    number("f-v", x => { const [lo, hi] = this.room(this.sel); this.sel.v = clamp(x, lo, hi); this.go(this.sel.v); });
    number("f-speed", x => this.pace(x));
    number("f-from", x => { this.sel.from = clamp(x, 0, this.sel.to - 0.3); });
    number("f-to", x => { this.sel.to = Math.max(x, this.sel.from + 0.3); });
    document.querySelectorAll("[data-move]").forEach(b => act(b.id, () => { if (this.sel) this.sel.move = b.dataset.move; this.keep(); }));
    document.querySelectorAll("[data-format]").forEach(b => act(b.id, () => this.shape(b.dataset.format)));
    document.querySelectorAll("[data-what]").forEach(b => { b.onclick = () => this.ask(b.dataset.what === "all"); });
    document.querySelectorAll("[data-show]").forEach(b => { b.onchange = () => { this.data.show[b.dataset.show] = b.checked; this.keep(); }; });
    $("export").addEventListener("change", () => this.count());
    $("x-start").onclick = () => this.save();
    $("x-stop").onclick = () => { this.stop = true; };
    this.lane();
  }
  // What to save. whole: the recording from start to end as it is. Otherwise the video made of keyframes.
  ask(whole) {
    const { $, rec } = this.app, first = this.pane !== "save";
    this.whole = whole; this.pane = "save";
    for (const b of document.querySelectorAll("[data-what]")) { b.ariaPressed = (b.dataset.what === "all") === whole; b.disabled = b.dataset.what === "keys" && filmLength(this.data) <= 0.2; }
    for (const p of ["heat", "sound", "camera"]) { const on = p === "camera" ? this.app.camera() : rec[p]; $("x-" + p).disabled = !on; if (!on) $("x-" + p).checked = false; }
    $("x-hear").disabled = !rec.sound;
    if (first) $("x-state").textContent = "";
    this.sheet(true);
    this.count(); this.refresh();
  }
  count() { const n = this.parts().length; this.app.$("x-start").lastElementChild.textContent = n === 1 ? "Save 1 file" : `Save ${n} files`; this.app.$("x-start").disabled = !n; }
  parts() { return Object.keys(PARTS).filter(p => this.app.$("x-" + p)?.checked); }
  load(data) { this.data = { ...fresh(), ...data, show: { ...fresh().show, ...data?.show } }; this.data.keys = this.data.keys.map(placed); this.sel = null; this.v = 0; this.pane = ""; this.refresh(); }
  keep() { this.app.keep(); this.fill(); this.app.redraw(); }
  get length() { return this.saving && this.whole ? this.app.until() - this.app.first() : filmLength(this.data); }

  // Between which times a keyframe can stand.
  room(k) { const { keys } = this.data, i = keys.indexOf(k); return [i ? keys[i - 1].v + 0.1 : 0, keys[i + 1] ? keys[i + 1].v - 0.1 : 600]; }
  // How fast the recording runs on the way to the selected keyframe. What comes later moves along.
  pace(x) {
    const { keys } = this.data, i = keys.indexOf(this.sel), gone = i > 0 ? Math.abs(keys[i].t - keys[i - 1].t) : 0;
    if (i < 1 || gone < 0.01 || !(x > 0)) { if (i > 0) this.app.say("Both keyframes are at the same moment of the recording."); return; }
    const by = keys[i - 1].v + clamp(gone / x, 0.1, 300) - keys[i].v;
    for (const k of keys.slice(i)) k.v += by;
    this.go(this.sel.v);
  }
  // The selected keyframe keeps every change of the view, the layers and the moment.
  follow() {
    const k = this.sel;
    if (!this.on || this.playing || this.saving || !this.data.keys.includes(k) || Math.abs(k.v - this.v) > 1e-6) { this.seen = null; return; }
    const now = this.app.snapshot(), text = JSON.stringify(now, (n, v) => typeof v === "number" ? +v.toFixed(4) : v);
    if (this.seen && this.seen !== text) { Object.assign(k, now); this.app.keep(); this.fill(); }
    this.seen = text;
  }
  // Does it show sound and heat, at the same time or one after the other?
  mixes() { const at = this.whole ? [this.still?.at ?? this.app.snapshot().at] : this.data.keys.map(k => k.at); return at.some(x => x > 0 && x < 1) || at.includes(0) && at.includes(1); }
  // Another shape: every view steps back or closer, so what was in the picture stays in it.
  shape(format) {
    const { app, data } = this, wide = f => FORMATS[f][0] / FORMATS[f][1], size = app.wall();
    for (const { pose } of data.keys.map(k => Object.assign(k, { pose: { ...k.pose } }))) {
      const far = f => needs(pose, wide(f), size), all = Math.hypot(...pose.from) > far(data.format) * 0.99; // the whole scene, or only a part of it
      const by = all ? far(format) / far(data.format) : app.reach(wide(format)) / app.reach(wide(data.format));
      pose.from = pose.from.map(x => x * by);
    }
    data.format = format; this.keep(); app.resize(); if (data.keys.length) this.go(this.v);
  }
  // To the keyframe before or after.
  jump(way) {
    const { keys } = this.data, k = way > 0 ? keys.find(k => k.v > this.v + 0.02) : keys.findLast(k => k.v < this.v - 0.02);
    if (k) { this.play(false); this.sel = k; this.go(k.v); this.refresh(); }
  }

  refresh() {
    const { $ } = this.app, { keys, captions } = this.data, i = keys.indexOf(this.sel), cap = captions.includes(this.sel), save = this.pane === "save";
    $("export").hidden = !save; $("f-edit").hidden = save;
    const tab = i >= 0 || cap ? "" : this.tab;
    if (!tab && !save) document.body.classList.remove("sheet"); // what is selected leaves the time line free
    $("f-none").hidden = tab !== "presets"; $("f-set").hidden = tab !== "output"; $("f-edit").dataset.tab = tab;
    document.querySelectorAll("[data-tab]").forEach(b => { if (b !== $("f-edit")) b.ariaPressed = b.dataset.tab === tab; }); document.querySelector("[data-preset=both]").disabled = !(this.app.rec?.sound && this.app.rec.heat);
    $("f-key").hidden = i < 0; $("f-words").hidden = !cap;
    $("f-name").textContent = `Keyframe ${i + 1}`;
    $("f-speed").disabled = i < 1;
    document.querySelectorAll("[data-move]").forEach(b => { b.disabled = i < 1; b.ariaPressed = i > 0 && this.sel.move === b.dataset.move; });
    if (cap && $("f-text").value !== this.sel.text) $("f-text").value = this.sel.text;
    document.querySelectorAll("[data-format]").forEach(b => { b.ariaPressed = b.dataset.format === this.data.format; });
    document.querySelectorAll("[data-show]").forEach(b => { b.checked = !!this.data.show[b.dataset.show]; });
    document.body.classList.toggle("onkey", this.on && i >= 0 && !save);
    document.body.classList.toggle("picked", this.on && (i >= 0 || cap));
    this.seen = null; this.fill();
    this.app.redraw();
  }
  fill() { // the numbers of what is selected
    const { $ } = this.app, { keys, captions } = this.data, i = keys.indexOf(this.sel), put = (id, x, n = 2) => { if (document.activeElement !== $(id)) $(id).value = x === null ? "" : +x.toFixed(n); };
    if (i >= 0) { const k = keys[i], p = keys[i - 1]; put("f-t", k.t); put("f-v", k.v); put("f-speed", p ? Math.abs(k.move === "cut" ? 1 : (k.t - p.t) / (k.v - p.v)) : null); }
    else if (captions.includes(this.sel)) { put("f-from", this.sel.from); put("f-to", this.sel.to); }
  }

  add() { // where the line stands, or a copy after the selected one
    const { keys } = this.data, now = { ...this.app.snapshot() }, last = keys.at(-1), after = keys.indexOf(this.sel);
    if (after >= 0) {
      const a = keys[after], b = keys[after + 1], v = b ? (a.v + b.v) / 2 : a.v + 2, k = { v, move: "smooth", ...now };
      keys.splice(after + 1, 0, k); this.sel = k; this.v = v; this.keep(); return;
    }
    const near = keys.find(k => k !== last && Math.abs(k.v - this.v) < 0.06);
    if (near) { Object.assign(near, now); this.sel = near; this.keep(); return; }
    const gone = last ? Math.abs(now.t - last.t) : 0, v = !last ? 0 : this.v < last.v - 0.06 ? this.v : last.v + (gone > 0.2 ? gone : 2);
    keys.push({ v, move: "smooth", ...now });
    keys.sort((a, b) => a.v - b.v);
    this.v = v; this.sel = null;
    this.keep();
  }
  caption() { const c = { text: "Caption", from: this.v, to: this.v + 3 }; this.data.captions.push(c); this.sel = c; this.pane = ""; this.keep(); this.refresh(); setTimeout(() => this.app.$("f-text").select()); }
  remove() {
    for (const list of [this.data.keys, this.data.captions]) if (list.includes(this.sel)) list.splice(list.indexOf(this.sel), 1);
    this.sel = null; this.keep();
  }
  // On a phone the panel is a sheet over everything below the top row.
  sheet(on) { if (on) this.app.say(""); document.body.classList.toggle("sheet", on); if (!on && this.pane && !this.saving) { this.pane = ""; this.refresh(); } }
  // Each preset makes the whole video anew.
  preset(name) {
    const was = { ...this.data, show: { ...this.data.show } }, had = was.keys.length + was.captions.length > 0;
    this.sel = null; this.data.empty = name === "none"; this[name](); this.sheet(false); this.refresh();
    if (had) this.app.say(name === "none" ? "Video emptied." : "Video replaced.", "", ["Undo", () => { this.play(false); this.data = was; this.sel = null; this.keep(); this.go(0); this.refresh(); }]);
  }
  start() { const now = this.app.snapshot(), was = this.app.from(); return this.v > 0 || !was ? now : this.fit(was); } // at the start of the video: what the person saw before it
  // A view from a screen of another shape (a tall phone, where the picture has only a part of the screen) steps closer or back, so what was in it fills the video the same way.
  fit({ aspect, part = 1, ...s }) {
    const [w, h] = FORMATS[this.data.format], to = w / h, by = part * this.app.reach(to) / this.app.reach(aspect ?? to);
    return Math.abs(by - 1) < 0.02 ? s : { ...s, pose: { ...s.pose, from: s.pose.from.map(x => x * by) } };
  }
  put(keys, captions = []) { const back = this.app.snapshot(); this.data.keys = keys; this.data.captions = captions; this.app.apply(back); this.v = 0; this.go(0); this.keep(); }
  none() { this.put([]); }
  all() { const s = this.start(), a = this.app.first(), b = this.app.until(); this.put([{ ...s, t: a, v: 0, move: "even" }, { ...s, t: b, v: Math.max(0.5, b - a), move: "even" }]); }
  slow() {
    const { app } = this, s = this.start(), at = app.best() ?? s.t, a = Math.max(app.first(), at - 1), b = Math.min(app.until(), at + 1), long = Math.max(0.5, (b - a) * 4);
    this.put([{ ...s, t: a, v: 0, move: "even" }, { ...s, t: b, v: long, move: "even" }], [{ text: app.bestText(), from: 0, to: long }]);
  }
  both() { const s = this.start(); this.put([[0, 0], [1.5, 0], [3.5, 0.5], [5, 0.5], [7, 1], [8.5, 1]].map(([v, at]) => ({ ...s, at, v, move: "smooth" }))); }
  // A first video: from the front, into 3D, close to the strongest spot in slow motion, then the floor.
  auto() {
    const { app } = this, best = app.best(), duration = app.until(), t = x => clamp(x, app.first(), duration), keep = app.snapshot();
    const shot = (v, at, view, zoom) => { app.seek(t(at)); app.view(view); if (zoom) app.closeUp(); return { ...app.snapshot(), v, move: "smooth" }; };
    this.sel = null; this.data.keys = [shot(0, best - 4, "front"), shot(3, best - 1, "3d"), shot(5.5, best, "3d", true), shot(8, best + 0.5, "3d", true), shot(11, best + 3, "floor"), shot(13, best + 5, "3d")];
    this.data.captions = [{ text: app.bestText(), from: 5, to: 8.4 }];
    app.apply(keep); this.v = 0; this.go(0); this.keep();
  }
  // This moment stands still while the view swings from one side to the other and back, so the clip can run round and round.
  swing() {
    const { app } = this, keep = app.snapshot(), was = this.start(), t = was.t > 0.05 ? was.t :
       clamp(app.best() ?? 0, 0, app.rec.duration);
    app.apply(was); app.seek(t); app.view("3d");
    const s = app.snapshot(), [w, h] = FORMATS[this.data.format], size = app.wall(), look = middle(size.high), aim = side => seenFrom({ look, from: s.pose.from }, side * 0.65);
    const far = 1.03 * Math.max(...[0, 0.2, 0.4, 0.6, 0.8, 1].map(x => needs(aim(x), w / h, size))) / Math.hypot(...s.pose.from); // the whole scene stays in the picture all the way
    const at = (v, side) => { const { from } = aim(side); return { ...s, look: { ...s.look }, pose: { look, from: from.map(x => x * far) }, v, move: "smooth" }; };
    this.sel = null; this.data.keys = [at(0, -1), at(4, 1), at(8, -1)]; this.data.captions = []; this.data.show = { ...this.data.show, graph: false };
    app.apply(keep); this.v = 0; this.go(0); this.keep();
  }
  go(v) { this.v = clamp(v, 0, Math.max(this.length, 0.01)); const s = stateAt(this.data.keys, this.v); if (s) this.app.apply(s); this.seen = null; this.app.redraw(); }
  play(on) { this.playing = on && this.data.keys.length > 1; if (this.playing && this.sel) { this.sel = null; this.refresh(); } if (this.playing && this.v >= this.length - 0.05) this.v = 0; this.app.layout(); }
  step(dt) { if (!this.playing) return; if (this.v + dt >= this.length) { this.go(this.length); this.play(false); } else this.go(this.v + dt); }

  // ---------- the lane with keyframes and captions ----------
  get shown() { return this.hold ?? Math.max(10, this.length * 1.15); }
  left(W) { return W > 700 ? 110 : 14; }
  x(v, W) { const l = this.left(W); return l + v / this.shown * (W - l - 14); }
  lane() {
    const c = this.app.$("film");
    let grab = null;
    const at = e => { const l = this.left(c.clientWidth); return clamp((e.offsetX - l) / (c.clientWidth - l - 14), 0, 1) * this.shown; };
    c.onpointerdown = e => {
      c.setPointerCapture(e.pointerId);
      this.play(false);
      const W = c.clientWidth, v = at(e), key = e.offsetY < 29 && this.data.keys.findLast(k => Math.abs(this.x(k.v, W) - e.offsetX) < (e.pointerType === "touch" ? 18 : 11));
      const cap = e.offsetY >= 29 && e.offsetY < 56 && this.data.captions.findLast(k => e.offsetX > this.x(k.from, W) - 8 && e.offsetX < this.x(k.to, W) + 8);
      this.hold = this.shown; this.pane = "";
      if (key) { this.sel = key; grab = { key }; this.go(key.v); }
      else if (cap) { this.sel = cap; grab = { cap, from: v - cap.from, long: cap.to - cap.from, edge: Math.abs(e.offsetX - this.x(cap.from, W)) < 9 ? "from" : Math.abs(e.offsetX - this.x(cap.to, W)) < 9 ? "to" : null }; }
      else { this.sel = null; grab = {}; this.go(v); }
      this.refresh();
    };
    c.onpointermove = e => {
      if (!grab) return;
      const v = at(e);
      if (grab.key) { const [lo, hi] = this.room(grab.key); grab.key.v = this.v = clamp(v, lo, hi); this.keep(); }
      else if (grab.cap) {
        if (grab.edge === "from") grab.cap.from = clamp(v, 0, grab.cap.to - 0.3); else if (grab.edge === "to") grab.cap.to = Math.max(v, grab.cap.from + 0.3);
        else { grab.cap.from = Math.max(0, v - grab.from); grab.cap.to = grab.cap.from + grab.long; }
        this.keep();
      } else this.go(v);
    };
    c.ondblclick = () => { if (this.data.captions.includes(this.sel)) this.app.$("f-text").select(); else if (!this.sel) { this.add(); this.refresh(); } };
    c.onpointerup = c.onpointercancel = () => { grab = null; this.hold = null; this.app.redraw(); };
  }
  draw(g, W, H) {
    const { keys, captions } = this.data, X = v => this.x(v, W), { lane, ink, soft, line, pick, veil } = this.app.inks();
    g.fillStyle = lane; g.beginPath(); g.roundRect(0, 0, W, H - 18, 8); g.fill();
    g.fillStyle = line; g.fillRect(8, 28, W - 16, 1);
    if (this.left(W) > 14) { g.textAlign = "left"; g.fillStyle = soft; g.fillText("Video", 12, 15); g.fillText("Captions", 12, 42.5); }
    g.textAlign = "center";
    keys.forEach((k, i) => {
      const n = keys[i + 1];
      if (!n) return;
      const a = X(k.v), b = X(n.v), speed = (n.t - k.t) / (n.v - k.v), cut = n.move === "cut";
      const pace = Math.abs(speed), still = pace < 0.02;
      g.fillStyle = veil(cut || still ? 0.1 : pace < 0.3 ? 0.16 : pace < 0.8 ? 0.25 : pace < 1.3 ? 0.36 : 0.48); g.beginPath(); g.roundRect(a + 1.5, 4, Math.max(2, b - a - 3), 21, 6); g.fill();
      g.fillStyle = ink;
      if (b - a > 62) g.fillText(cut ? "1x, cut" : Math.abs(speed) < 0.02 ? "still" : `${+speed.toFixed(1)}x`, (a + b) / 2, 15);
    });
    for (const k of keys) {
      const x = X(k.v), on = k === this.sel;
      g.beginPath(); g.moveTo(x, 5); g.lineTo(x + 9.5, 14.5); g.lineTo(x, 24); g.lineTo(x - 9.5, 14.5); g.closePath();
      g.fillStyle = on ? pick : ink; g.fill(); g.strokeStyle = lane; g.lineWidth = 2; g.stroke();
    }
    g.textAlign = "left";
    for (const c of captions) {
      const a = X(c.from), w = X(c.to) - a;
      g.fillStyle = c === this.sel ? pick : veil(0.22); g.beginPath(); g.roundRect(a, 32, w, 20, 6); g.fill();
      g.save(); g.clip(); g.fillStyle = c === this.sel ? lane : ink; g.fillText(c.text, a + 8, 42.5); g.restore();
    }
    const step = [1, 2, 5, 10, 20, 60].find(s => this.shown / s <= W / 60) || 120;
    g.textAlign = "center"; g.fillStyle = soft;
    for (let v = 0; v <= this.shown; v += step) g.fillText(`${v} s`, X(v), H - 8);
    g.fillStyle = pick; g.fillRect(X(this.v) - 1, 0, 2, H - 18);
  }

  // ---------- what lies over the scene in the video ----------
  over(g, W, H, show = this.data.show, text = true) {
    const { app } = this, k = Math.min(W, H) / 760, font = app.font, pad = 22 * k, tall = Math.round(H * (H > W ? 0.17 : 0.22));
    if (show.values) app.marks(g, k);
    if (show.scale) app.scale(g, { x: W - pad - 92 * k, y: pad + 12 * k, w: 92 * k, h: Math.min(H * 0.5, 360 * k) }, k);
    if (show.graph) this.graph(g, { x: pad, y: H - tall - pad, w: W - 2 * pad, h: tall }, k);
    if (show.clock) {
      const s = `${app.now().toFixed(2)} s`;
      g.font = `600 ${20 * k}px ${font}`; g.textBaseline = "middle"; g.textAlign = "left";
      g.fillStyle = "rgba(9,11,14,.72)"; g.beginPath(); g.roundRect(pad, pad, g.measureText("000.00 s").width + 24 * k, 36 * k, 8 * k); g.fill();
      g.fillStyle = "#f1f5f8"; g.fillText(s, pad + 12 * k, pad + 18.5 * k);
    }
    if (!text) return;
    const list = this.data.captions.filter(c => c.from <= this.v && this.v < c.to);
    list.forEach((c, i) => {
      const fade = clamp(Math.min(this.v - c.from, c.to - this.v) / 0.25, 0, 1);
      g.save(); g.globalAlpha = fade; g.textAlign = "center"; g.textBaseline = "middle";
      let size = 38 * k;
      g.font = `600 ${size}px ${font}`;
      size *= Math.min(1, (W - 4 * pad) / g.measureText(c.text).width);
      g.font = `600 ${size}px ${font}`;
      const w = g.measureText(c.text).width + 40 * k, y = H - (show.graph ? tall + pad : 0) - pad - (list.length - i - 0.5) * 66 * k;
      g.fillStyle = "rgba(9,11,14,.78)"; g.beginPath(); g.roundRect(W / 2 - w / 2, y - 29 * k, w, 58 * k, 10 * k); g.fill();
      g.fillStyle = "#fff"; g.fillText(c.text, W / 2, y + k);
      g.restore();
    });
  }
  graph(g, box, k) {
    g.fillStyle = "rgba(9,11,14,.78)"; g.beginPath(); g.roundRect(box.x, box.y, box.w, box.h, 12 * k); g.fill();
    plot(g, box, { ...this.app.graph(), cursor: this.app.now(), font: this.app.font, k });
  }

  // ---------- saving ----------
  async save() {
    const { app } = this, { $ } = app, parts = this.parts(), tall = +$("x-size").value, fps = +$("x-fps").value;
    if (!parts.length) return;
    const [a, b] = FORMATS[this.data.format], even = x => Math.round(x / 2) * 2, w = even(a >= b ? tall * a / b : tall), h = even(a >= b ? tall : tall * b / a), back = { v: this.v, state: app.snapshot() };
    if (!this.whole && filmLength(this.data) <= 0.2) { $("x-state").textContent = "A video needs two keyframes."; return; }
    this.saving = true; this.stop = false; this.still = app.snapshot(); this.play(false);
    $("x-start").hidden = true; $("x-stop").hidden = false; $("x-bar").hidden = false; $("x-set").inert = true; $("f-back").disabled = true;
    app.busy(true);
    const done = [];
    try {
      await app.paths(t => { $("x-state").textContent = t; });
      const track = $("x-hear").checked && app.rec.sound ? await this.soundTrack() : null;
      for (const [i, part] of parts.entries()) {
        const bytes = await this.encode(part, w, h, fps, part === "graph" || part === "scale" ? null : track, x => { $("x-bar").value = (i + x) / parts.length; $("x-state").textContent = `${parts.length > 1 ? `File ${i + 1} of ${parts.length}: ` : ""}${PARTS[part]}, ${Math.round(x * 100)} %`; });
        if (!bytes) break;
        await app.download(new Blob(bytes, { type: "video/mp4" }), `_${part}.mp4`);
        done.push(PARTS[part]);
      }
      $("x-state").textContent = this.stop ? "Stopped." : `Saved: ${done.join(", ")}.${$("x-hear").checked && app.rec.sound && !track ? " This browser cannot write the sound." : ""}`;
    } catch (e) {
      console.error(e);
      $("x-state").textContent = why(e);
    }
    this.saving = false;
    $("x-start").hidden = false; $("x-stop").hidden = true; $("x-bar").hidden = true; $("x-set").inert = false; $("f-back").disabled = false;
    app.busy(false); this.v = back.v; app.apply(back.state);
  }

  async encode(part, w, h, fps, track, progress) {
    if (!globalThis.VideoEncoder) throw new Error("this browser cannot write videos");
    const { app } = this, base = { width: w, height: h, framerate: fps, bitrate: Math.round(w * h * fps * 0.13), latencyMode: "quality" };
    let config = null;
    for (const codec of ["avc1.640033", "avc1.4d0033", "avc1.42e033", "vp09.00.51.08"]) {
      const c = { ...base, codec, ...(codec.startsWith("avc") ? { avc: { format: "avc" } } : {}) };
      if ((await VideoEncoder.isConfigSupported(c).catch(() => ({}))).supported) { config = c; break; }
    }
    if (!config) throw new Error("no video format works here");
    const samples = [], canvas = new OffscreenCanvas(w, h), g = canvas.getContext("2d", { alpha: false }), count = Math.round(this.length * fps) + 1;
    let description = null, failed = null, newest = -1;
    const encoder = new VideoEncoder({ error: e => { failed = e; }, output: (chunk, meta) => {
      if (meta?.decoderConfig?.description) description = new Uint8Array(meta.decoderConfig.description.slice(0));
      if (chunk.timestamp <= newest) failed = new Error("frames came out of order");
      newest = chunk.timestamp;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === "key", ticks: 1 });
    } });
    encoder.configure(config);
    app.size(w, h);
    try {
      for (let i = 0; i < count && !this.stop; i++) {
        this.v = i / fps;
        app.apply(this.whole ? { ...this.still, t: this.v } : stateAt(this.data.keys, this.v));
        await app.picture();
        app.update(i ? 1 / fps : 1);
        this.paint(g, part, w, h);
        const frame = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
        encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
        frame.close();
        while (encoder.encodeQueueSize > 4 && !failed) await new Promise(r => setTimeout(r, 1));
        if (failed) throw failed;
        if (i % 5 === 0) { progress(i / count); await new Promise(r => setTimeout(r)); }
      }
      if (this.stop) return null;
      await encoder.flush();
      if (failed) throw failed;
    } finally { if (encoder.state !== "closed") encoder.close(); app.size(); }
    return mp4([{ kind: "video", codec: config.codec, description, width: w, height: h, scale: fps, samples }, ...(track ? [track] : [])]);
  }
  paint(g, part, W, H) {
    const { app } = this, k = Math.min(W, H) / 760;
    g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
    if (part === "graph") return this.graph(g, { x: 0, y: H * 0.2, w: W, h: H * 0.6 }, k * 1.4);
    if (part === "scale") return app.scale(g, { x: W / 2 - 70 * k, y: H * 0.1, w: 140 * k, h: H * 0.8 }, k * 1.5);
    if (part === "heat" || part === "sound" || part === "camera") return app.flat(g, part, { x: 0, y: 0, w: W, h: H }, app.$("x-match").checked);
    g.drawImage(app.canvas, 0, 0, W, H);
    if (part === "video") this.over(g, W, H, this.data.show, !this.whole);
  }

  // The chosen band, moved down to where it can be heard, at the speed of the video.
  async soundTrack() {
    const { app } = this, rate = 48000, kind = { codec: "mp4a.40.2", sampleRate: rate, numberOfChannels: 1, bitrate: 128000 };
    if (!globalThis.AudioEncoder || !(await AudioEncoder.isConfigSupported(kind).catch(() => ({}))).supported) return null;
    const { x, fs, low, high } = app.band(), d = shiftDown(x, fs, low, high), n = Math.ceil(this.length * rate), out = new Float32Array(n), keys = this.whole ? [{ v: 0, t: app.first() }, { v: this.length, t: app.until() }] : this.data.keys;
    let before = momentAt(keys, 0), level = 0;
    for (let i = 0; i < n; i++) {
      const t = momentAt(keys, i / rate), at = t * d.rate, j = Math.floor(at), moving = Math.abs(t - before) > 1e-7;
      level += ((moving ? 1 : 0) - level) / 400; // no click where the picture stands still
      out[i] = level * (j >= 0 && j + 1 < d.samples.length ? mix(d.samples[j], d.samples[j + 1], at - j) : 0);
      before = t;
    }
    const samples = [];
    let description = null, failed = null;
    const e = new AudioEncoder({ error: x => { failed = x; }, output: (c, meta) => {
      if (meta?.decoderConfig?.description) description = new Uint8Array(meta.decoderConfig.description.slice(0));
      const data = new Uint8Array(c.byteLength); c.copyTo(data); samples.push({ data, key: true, ticks: 1024 });
    } });
    e.configure(kind);
    for (let i = 0; i < n; i += rate) { const part = out.slice(i, i + rate); e.encode(new AudioData({ format: "f32-planar", sampleRate: rate, numberOfFrames: part.length, numberOfChannels: 1, timestamp: Math.round(i / rate * 1e6), data: part })); }
    await e.flush(); e.close();
    if (failed || !description) return null;
    return { kind: "sound", description, scale: rate, samples };
  }
}
// Only the moment in the recording, for every sample of the sound.
function momentAt(keys, v) {
  let i = keys.length - 1;
  while (i > 0 && keys[i].v > v) i--;
  const a = keys[i], b = keys[i + 1];
  return !b || v < a.v ? a.t : b.move === "cut" ? a.t + v - a.v : mix(a.t, b.t, (v - a.v) / (b.v - a.v));
}
