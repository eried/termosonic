// Tracks: every stream of the recording on a line of its own. Parts are moved, trimmed, split and left out here; the files stay as they are.
import * as T from "./tracks.js";
import { RATE, readAudio, readVideo, writeWav } from "./media.js";
import { openHere } from "./here.js";

const ROW = 44, GAP = 4, LONG = 180; // px, px, and the most seconds that are taken from an added file
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), svg = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const ICON = { heat: "heat", sound: "sound", audio: "ear", video: "camera" };

export class Editor {
  constructor(app) {
    this.app = app; this.on = false; this.pick = null; this.drag = null; this.over = null; this.listed = ""; this.row = ROW;
    const { $ } = app;
    this.canvas = $("lanes"); this.host = $("lane-names");
    $("e-add").onclick = () => $("e-files").click();
    $("e-files").onchange = e => { const list = [...e.target.files]; e.target.value = ""; this.add(list); };
    $("e-split").onclick = () => this.split(); $("e-del").onclick = () => this.remove();
    this.canvas.onpointerdown = e => this.down(e); this.canvas.onpointermove = e => this.move(e);
    this.canvas.onpointerup = this.canvas.onpointercancel = () => this.up(); this.canvas.onpointerleave = () => { this.over = null; app.redraw(); };
  }
  // The streams from top to bottom: pictures, the one on top first, then heat, then sound.
  get list() {
    const all = Object.values(this.app.rec?.streams || {}), n = s => +s.id.slice(1) || 0;
    return [...all.filter(s => s.kind === "video").sort((a, b) => n(b) - n(a)), ...all.filter(s => s.kind === "heat"), ...all.filter(s => s.kind === "sound"), ...all.filter(s => s.kind === "audio").sort((a, b) => n(a) - n(b))];
  }
  // The one that gives the time. All others are moved against it.
  get clock() { const s = this.app.rec.streams; return s.sound || s.heat || Object.values(s).find(x => x.kind === "audio") || s.video; }
  show(on) { this.on = on; this.pick = this.drag = null; this.listed = ""; this.refresh(); }
  refresh(size = false) {
    const { $, rec } = this.app;
    if (!this.on || !rec || rec.live) return;
    if (size) this.listed = "";
    const list = this.list, heard = this.app.heard(), key = JSON.stringify([rec.name, heard, list.map(s => [s.id, this.app.name(s), this.app.isOn(s)])]);
    $("e-split").disabled = !this.cuts().length; $("e-del").disabled = !this.picked();
    if (key === this.listed) return;
    this.listed = key;
    this.host.replaceChildren(...list.map(s => this.label(s, heard)));
    const high = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tracks-high")) || 0; // set with the handle: the lines share it
    this.row = clamp(Math.floor(high / list.length) - GAP, ROW, 160); document.documentElement.style.setProperty("--row-high", this.row + "px");
    this.canvas.style.height = `${list.length * (this.row + GAP)}px`;
    this.app.resize();
  }
  label(s, heard) {
    const row = document.createElement("div"), b = document.createElement("button"), name = document.createElement("input"), more = document.createElement("button");
    const video = s.kind === "video", hears = s.kind === "audio" || s.kind === "sound", lit = video ? this.app.isOn(s) : s.kind === "sound" ? ["aimed", "mic"].includes(heard) : !hears || heard === s.id;
    row.className = "lane"; row.classList.toggle("dim", !lit);
    b.className = "round"; b.innerHTML = svg(ICON[s.kind]); b.disabled = s.kind === "heat"; b.ariaPressed = lit; b.classList.toggle("away", video && !lit);
    b.title = b.ariaLabel = video ? lit ? "Hide" : "Show" : hears ? lit ? "This one is heard" : "Hear this one" : "Heat";
    b.onclick = () => video ? this.change(s, { on: lit ? false : undefined }) : this.app.hear(s.kind === "sound" ? "aimed" : s.id);
    name.value = this.app.name(s); name.title = this.app.tracks[s.id]?.name || s.name; name.maxLength = 80; name.ariaLabel = "Name";
    name.onchange = () => this.change(s, { name: name.value.trim() || undefined }); name.onkeydown = e => { if (e.key === "Enter") name.blur(); };
    more.className = "round"; more.innerHTML = svg("dots"); more.title = more.ariaLabel = `More for ${name.value}`;
    const rename = ["note", "Rename", () => { this.naming = s.id; row.classList.add("naming"); name.focus(); name.select(); }, false, "Rename"]; // where the names are left out (a phone), they open for this
    if (this.naming === s.id) { row.classList.add("naming"); requestAnimationFrame(() => name.focus()); } // the rows are made again when the column widens
    name.addEventListener("blur", () => { if (!name.isConnected) return; this.naming = null; row.classList.remove("naming"); });
    more.onclick = e => { const r = more.getBoundingClientRect(); openHere(r.left + r.width / 2, r.top + r.height / 2, [...this.menu(s), getComputedStyle(name).display === "none" && rename], !e.detail, false); };
    row.append(b, name, more); return row;
  }
  menu(s) {
    const parts = this.app.parts(s), on = this.app.isOn(s), changed = parts.length !== 1 || parts[0].from > s.span[0] + 0.01 || parts[0].to < s.span[1] - 0.01, first = s.id === this.clock.id;
    return [
      !first && s.kind !== "heat" && ["wand", "Line up by its sound", () => this.bySound(s), false, "By sound"],
      s.kind !== "audio" && ["both", "Line up its picture", () => this.app.align(s), false, "Align"],
      s.kind === "video" && ["eye", on ? "Hide" : "Show", () => this.change(s, { on: on ? false : undefined })],
      changed && ["undo", "All of it again", () => this.change(s, { parts: parts.length ? T.whole(...s.span, s.span[0] + parts[0].at - parts[0].from) : undefined }, true), false, "All of it"],
      /^(video|[av]\d+)$/.test(s.id) && !first && ["trash", "Delete its file", () => this.erase(s), false, "Delete file"],
    ];
  }
  // ---------- changing ----------
  write(changes, quick = false) { // { id: what is new in its track }
    const t = { ...this.app.tracks };
    for (const [id, c] of Object.entries(changes)) { t[id] = { ...t[id], ...c }; for (const k of Object.keys(t[id])) if (t[id][k] === undefined) delete t[id][k]; }
    this.app.setTracks(t, quick);
  }
  change(s, c, both = false) { const m = both && this.mate(s); this.write({ [s.id]: c, ...(m ? { [m.id]: c } : {}) }); this.refresh(); }
  // The sound that came out of the same video file goes with it, as long as both lie at the same time.
  mate(s) {
    const { tracks, rec } = this.app, m = rec.streams[tracks[s.id]?.pair], a = this.app.parts(s), b = m && this.app.parts(m);
    return m && a.length === b.length && a.every((p, i) => Math.abs(p.at - p.from - b[i].at + b[i].from) < 0.02 && Math.abs(p.from - b[i].from) < 0.2 && Math.abs(p.to - b[i].to) < 0.2) ? m : null;
  }
  picked() { const s = this.pick && this.app.rec?.streams[this.pick.id], p = s && this.app.parts(s)[this.pick.i]; return p ? { s, p } : null; }
  // What Split would cut at this moment: the chosen part, or else every line.
  cuts() {
    const now = this.app.now(), x = this.picked(), of = x ? [x.s, this.mate(x.s)].filter(Boolean) : this.list;
    return of.filter(s => { const p = this.app.parts(s); return T.split(p, now).length > p.length; });
  }
  split() {
    const of = this.cuts(), now = this.app.now(), x = this.picked();
    if (!of.length) return;
    const right = x && now > x.p.at && now < x.p.at + x.p.to - x.p.from;
    this.write(Object.fromEntries(of.map(s => [s.id, { parts: T.split(this.app.parts(s), now) }])));
    if (right) this.pick.i++;
    this.refresh();
  }
  remove() {
    const x = this.picked();
    if (!x) return;
    const m = this.mate(x.s), { i } = this.pick, left = s => this.app.parts(s).filter((_, k) => k !== i);
    this.write({ [x.s.id]: { parts: left(x.s) }, ...(m ? { [m.id]: { parts: left(m) } } : {}) });
    this.pick = null; this.refresh();
  }
  // ---------- pointer ----------
  at(e) { // what lies under the pointer
    const { x } = this.app, W = this.canvas.clientWidth, s = this.list[Math.floor(e.offsetY / (this.row + GAP))], far = e.pointerType === "touch" ? 16 : 7;
    if (!s) return null;
    const parts = this.app.parts(s), ends = p => [x(p.at, W), x(p.at + p.to - p.from, W)], inside = parts.findIndex(p => { const [a, b] = ends(p); return e.offsetX >= a && e.offsetX <= b; });
    for (const i of inside >= 0 ? [inside] : parts.keys()) {
      const [a, b] = ends(parts[i]), reach = Math.min(far, (b - a) / 3);
      if (Math.abs(e.offsetX - a) <= reach) return { s, i, side: 0 };
      if (Math.abs(e.offsetX - b) <= reach) return { s, i, side: 1 };
    }
    return { s, i: inside, side: null };
  }
  down(e) {
    if (e.button || !this.app.rec) return;
    const h = this.at(e), { offsetX } = e;
    this.canvas.setPointerCapture(e.pointerId);
    if (!h || h.i < 0) { this.pick = null; this.drag = { seek: true }; this.app.seek(this.app.time(offsetX, this.canvas.clientWidth)); this.refresh(); return; }
    this.pick = { id: h.s.id, i: h.i };
    this.drag = { ...h, from: offsetX, parts: this.app.parts(h.s), mate: this.mate(h.s), begun: false, fixed: h.side === null && h.s.id === this.clock.id };
    this.refresh(); this.app.redraw();
  }
  move(e) {
    const { app, drag: d } = this, W = this.canvas.clientWidth, sec = px => app.time(px, W, true);
    this.over = app.time(e.offsetX, W); app.redraw();
    if (!d) { const h = this.at(e); this.canvas.style.cursor = !h || h.i < 0 ? "pointer" : h.side !== null ? "ew-resize" : h.s.id === this.clock.id ? "pointer" : "grab"; return; }
    if (d.seek) { app.seek(this.over); return; }
    if (d.still || !d.begun && Math.abs(e.offsetX - d.from) < 4) return;
    if (d.fixed) { app.say("This line gives the time. Move the others against it."); d.still = true; return; }
    d.begun = true;
    const p = d.parts[d.i], dt = sec(e.offsetX) - sec(d.from), near = sec(6) - sec(0);
    const marks = [app.now(), 0, app.rec.duration, ...this.list.filter(s => s !== d.s && s !== d.mate).flatMap(s => app.parts(s).flatMap(q => [q.at, q.at + q.to - q.from]))];
    const snap = t => { const m = marks.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a, Infinity); return Math.abs(m - t) < near && !e.altKey ? m : t; }; // to the playhead, the ends of the recording and the parts of other lines
    let f;
    if (d.side !== null) { const t = snap((d.side ? p.at + p.to - p.from : p.at) + dt); f = s => T.trim(d.parts, d.i, d.side, t, s.span); }
    else {
      const a = p.at + dt, b = a + p.to - p.from, by = dt + (snap(a) !== a ? snap(a) - a : snap(b) - b);
      f = d.s.kind === "heat" ? () => d.parts.map(q => ({ ...q, at: q.at + by })) : () => T.move(d.parts, d.i, by); // heat has one clock for all of its parts
    }
    const mine = f(d.s), q = mine[d.i], late = q.at - q.from - (d.s.start || 0);
    this.write({ [d.s.id]: { parts: mine }, ...(d.mate ? { [d.mate.id]: { parts: f(d.mate) } } : {}) }, true);
    app.tip(e, d.side === null ? `${late >= 0 ? "+" : ""}${late.toFixed(2)} s` : `${(q.to - q.from).toFixed(2)} s long`);
  }
  up() {
    const d = this.drag; this.drag = null; this.app.tip(null);
    if (d?.begun) this.write({}); else if (d && !d.seek && !d.still && this.over !== null) this.app.seek(this.over);
    this.refresh();
  }
  // ---------- drawing ----------
  draw() {
    if (!this.on || this.app.rec.live) return;
    const { app, canvas } = this, [g, W, H] = app.fit(canvas), ink = app.inks(), top = canvas.parentElement.scrollTop, seen = canvas.parentElement.clientHeight;
    if (W < 60) return;
    this.list.forEach((s, row) => {
      const y = row * (this.row + GAP), lit = s.kind !== "video" || app.isOn(s);
      if (y + this.row < top || y > top + seen) return;
      g.fillStyle = ink.lane; g.beginPath(); g.roundRect(0, y, W, this.row, 6); g.fill();
      app.parts(s).forEach((p, i) => {
        const a = app.x(p.at, W), b = app.x(p.at + p.to - p.from, W), chosen = this.pick?.id === s.id && this.pick.i === i;
        if (b < 0 || a > W) return;
        g.save(); g.globalAlpha = lit ? 1 : 0.35;
        g.beginPath(); g.roundRect(a, y + 1, Math.max(2, b - a), this.row - 2, 5); g.clip();
        g.fillStyle = ink.veil(0.1); g.fillRect(a, y, b - a, this.row);
        if (s.kind === "video") this.pictures(g, s, p, a, b, y, W); else this.curve(g, s, p, a, b, y, W);
        g.restore();
        g.strokeStyle = chosen ? ink.pick : ink.veil(0.28); g.lineWidth = chosen ? 2 : 1; g.beginPath(); g.roundRect(a + 1, y + 1, Math.max(2, b - a - 2), this.row - 2, 5); g.stroke();
        if (chosen && b - a > 24) { g.fillStyle = ink.pick; for (const x of [a + 4, b - 7]) { g.beginPath(); g.roundRect(x, y + 13, 3, this.row - 26, 1.5); g.fill(); } }
      });
    });
    const [from, to] = app.trim(); g.fillStyle = ink.shade; // what was left out with the two handles
    if (from > 0) g.fillRect(0, 0, app.x(from, W), H);
    if (to < app.rec.duration) g.fillRect(app.x(to, W), 0, W, H);
    if (this.over !== null && !this.drag) { g.fillStyle = ink.veil(0.4); g.fillRect(app.x(this.over, W), 0, 1, H); }
    g.fillStyle = ink.head; g.fillRect(app.x(app.now(), W) - 1, 0, 2, H);
  }
  pictures(g, s, p, a, b, y, W) {
    const w = clamp(this.row / s.ratio, 20, this.row * 2.5), { app } = this;
    s.thumbs ??= new Map();
    if (s.thumbs.size > 500) { for (const x of s.thumbs.values()) x?.close(); s.thumbs.clear(); }
    for (let x = a; x < b; x += w) {
      if (x + w < 0 || x > W) continue;
      const t = p.from + app.time(x + w / 2, W, true) - p.at, i = Math.max(0, s.shots.findLastIndex(u => u <= t)), have = s.thumbs.get(i);
      if (have) g.drawImage(have, x, y, w, this.row);
      else if (have === undefined && (this.waiting ??= 0) < 12) {
        s.thumbs.set(i, null); this.waiting++;
        createImageBitmap(new Blob([s.pictures[i]], { type: "image/jpeg" }), { resizeHeight: 2 * this.row, resizeWidth: Math.round(2 * w), resizeQuality: "medium" }).then(x => s.thumbs.set(i, x), () => {}).finally(() => { this.waiting--; app.redraw(); });
      }
    }
  }
  curve(g, s, p, a, b, y, W) {
    const { app } = this, c = s.kind === "audio" ? this.wave(s) : app.curve(s.id), own = x => (app.time(x, W, true) - p.at + p.from - c.from) * c.rate; // in the stream's own time
    g.fillStyle = s.kind === "heat" ? app.inks().heat : app.inks().sound; g.globalAlpha *= 0.85; g.beginPath();
    for (let x = Math.max(0, Math.floor(a)); x < Math.min(W, b); x++) {
      const i = Math.floor(own(x)), j = Math.max(i + 1, Math.floor(own(x + 1))); let v = 0;
      for (let k = Math.max(0, i); k < j && k < c.y.length; k++) if (c.y[k] > v) v = c.y[k];
      const h = Math.max(1, v * (this.row - 8));
      g.rect(x, c.both ? y + (this.row - h) / 2 : y + this.row - 2 - h, 1, h);
    }
    g.fill();
  }
  wave(s) { // how far it swings, 200 times a second
    if (s.wave) return s.wave;
    const step = Math.round(s.fs / 200), y = new Float32Array(Math.ceil(s.x.length / step)); let top = 1e-9;
    for (let k = 0; k < y.length; k++) { let m = 0; for (let i = k * step; i < Math.min(s.x.length, (k + 1) * step); i++) m = Math.max(m, Math.abs(s.x[i])); y[k] = m; top = Math.max(top, m); }
    return s.wave = { from: 0, rate: s.fs / step, y: y.map(v => Math.sqrt(v / top)), both: true };
  }
  // ---------- lining up ----------
  bySound(s) {
    const { app } = this, own = s.kind === "audio" ? s : app.rec.streams[app.tracks[s.id]?.pair];
    if (!own) { app.say(s.id === "video" ? "It was recorded together with the rest, so it already fits." : "This video has no sound."); return; }
    const to = app.reference([own.id]);
    if (!to) { app.say("There is no other sound to compare it with."); return; }
    const m = T.matchSound(to.x, to.fs, own.x, own.fs);
    if (!m) { app.say("No clear match. It needs something that both heard, such as a clap."); return; }
    const c = {};
    for (const o of new Set([s, own, this.mate(s)])) if (o) c[o.id] = { parts: app.parts(o).map(p => ({ ...p, at: p.from + m.at })).sort((a, b) => a.at - b.at) };
    this.write(c); this.refresh(); app.say("Lined up by the sound.", "good");
  }
  // ---------- files ----------
  erase(s) {
    const { app } = this, name = app.name(s), bin = app.phone || !app.served() ? "It cannot be brought back." : "It goes to the recycle bin.";
    app.say(`Delete ${name} from this recording? ${bin}`, "ask", ["Delete", async () => {
      try { await app.erase(s.id); this.pick = null; this.listed = ""; this.refresh(); app.say(""); } catch (e) { app.say(`Could not delete it: ${e.message}`, "bad"); }
    }]);
  }
  free(kind) { let n = 1; while (this.app.rec.streams[kind + n]) n++; if (n > 99) throw new Error("there are too many already"); return kind + n; }
  async add(files) {
    const { rec } = this.app;
    if (!rec || rec.live || this.adding) return;
    this.adding = true;
    for (const f of files) try { await this.take(f); } catch (e) { console.error(e); this.app.say(`Could not add ${f.name}: ${e.message}`, "bad"); break; }
    this.adding = false; this.app.redraw();
  }
  async take(f) { // one file: read, line up, keep
    const { app } = this, { rec } = app, still = () => { if (app.rec !== rec) throw new Error("another recording was opened"); };
    const video = f.type.startsWith("video/") || /\.(mp4|mov|m4v|mkv|webm|avi)$/i.test(f.name), audio = f.type.startsWith("audio/") || /\.(wav|mp3|m4a|aac|flac|ogg|opus)$/i.test(f.name), tell = k => app.say(`Reading ${f.name}${k === undefined ? "" : `: ${Math.round(k * 100)} %`}`, "wait");
    if (!video && !audio) throw new Error("it is neither sound nor video");
    tell(); await new Promise(r => setTimeout(r, 30));
    const x = await readAudio(f).catch(() => null);
    if (audio && !video && !x?.length) throw new Error("this kind of sound cannot be read here. Save it as .wav and try again");
    const ref = x?.length ? app.reference([]) : null, m = ref && T.matchSound(ref.x, ref.fs, x, RATE), at = m ? m.at : 0, from = Math.max(0, -at - 30), to = from + Math.max(LONG, rec.duration + 60); // the stretch around this recording
    const v = video ? await readVideo(f, { from, to, tell, stopped: () => app.rec !== rec }) : null, part = x?.slice(Math.round(from * RATE), Math.round(to * RATE));
    still();
    const vid = v && this.free("v"), aid = part?.length ? this.free("a") : null, made = {}; let seen = null;
    if (vid) {
      await app.keepStream(vid, "mjpeg", new Blob(v.pictures)); still();
      const long = v.times.at(-1) + 0.04;
      rec.streams[vid] = { id: vid, kind: "video", name: f.name, ratio: v.h / v.w, pictures: v.pictures, shots: v.times, images: new Map(), span: [0, long], start: 0 };
      made[vid] = { name: f.name, on: undefined, place: undefined, parts: T.whole(0, long, at + from), pair: aid || undefined };
    }
    if (aid) {
      await app.keepStream(aid, "wav", new Blob([writeWav(part)])); still();
      rec.streams[aid] = { id: aid, kind: "audio", name: f.name, x: part.map(y => y * 32767), fs: RATE, span: [0, part.length / RATE], start: 0 };
      made[aid] = { name: f.name, parts: T.whole(0, part.length / RATE, at + from), pair: vid || undefined };
    }
    this.write(made); this.refresh();
    const other = vid && app.videoBefore(vid);
    if (other) { app.say("Comparing the pictures...", "wait"); seen = await app.matchVideo(rec.streams[vid], other).catch(e => { console.error(e); return null; }); still(); if (seen) { const { fit, ...place } = seen; this.write({ [vid]: { place } }); } }
    await app.added();
    const by = [m && "its sound", seen && "its picture"].filter(Boolean).join(" and ");
    app.say((by ? `${f.name} added, lined up by ${by}.` : `${f.name} added. Nothing in it matches the rest, so its time is a guess.`) + (app.served() ? "" : " This recording is not in your list, so it is only here until you open another one."), "good");
  }
}
