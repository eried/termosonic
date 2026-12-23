import * as D from "./decode.js";
import * as A from "./analysis.js";
import { Gram, rhythm, spectrum, shiftDown } from "./dsp.js";
import { Stage, half } from "./stage.js";
import { PAIRS, PALETTES, SIZE, fromHex, gradient, table } from "./palettes.js";
import { Panels, plot } from "./panels.js";
import { FORMULAS, formula, lookup, sample, weights } from "./mix.js";
import { Slider } from "./slider.js";
import { draw as paintThumb } from "./thumb.js";
import { meet, pickFirst, prefer } from "./settings.js";
import { LEAST, fastest, findAll, warmedFirst } from "./finds.js";
import { modelFiles, unzip, zip } from "./model.js";
import { asks, ended as downloaded, NOT, phone, phoneStream, saveFile, why } from "./phone.js";
import { writeReport } from "./report.js";
import { Editor } from "./edit.js";
import { Film, FORMATS, PARTS } from "./film.js";
import { beside as follows, screenOf } from "./beside.js"; // follows: this is the copy that shows the other recording
import { Pair, against } from "./pair.js";
import { closeHere, openHere, menuOn as openMenus } from "./here.js";
import * as P from "./places.js";
import { Ride, inPixels, mostlyIn, onWall as wallMoves, ONE } from "./ride.js";
import { Rides } from "./rides.js";
import { alpha } from "./looks.js";
import { dress, onLook, showStyle, startStyle, theme } from "./style.js";
import { EXAMPLE, SESSION, example } from "./example.js";
import { before as putBack, bringBack, exampleHidden, hideExample, resetAll } from "./settings.js";
import * as T from "./tracks.js";
import { RATE, readWav, sizeOf, timeOf as timeIn } from "./media.js";

const $ = id => document.getElementById(id);
// Colours and letters of the chosen look, for what is drawn instead of laid out. On the picture and in videos the labels are always light on dark.
let INK, SOFT, LINE, LIVE, PLATE, LANE, HEAD, PICK, MOMENT, FAMILY, FONT, READ = "tag", DOCK = false;
const small = () => screenOf.innerWidth <= 760 && screenOf.innerHeight > 520 || screenOf.innerWidth < 600, low = () => !small() && screenOf.innerHeight <= 520; // a phone upright, and one held sideways; the same limits as in style.css
const docked = () => (DOCK || low()) && !small();
const veil = a => alpha(INK, a), PALE = "#f1f5f8", DIM = "#aeb8c2";
function takeLook() {
  const t = theme();
  INK = t.ink; SOFT = t.soft; LINE = t.line; LIVE = t.bad; LANE = t.lane; HEAD = t.accent; PICK = t.pick; MOMENT = t.moments; FAMILY = t.family; FONT = `${t.size - 2}px ${FAMILY}`; READ = t.read; DOCK = t.dock;
  PLATE = () => docked() ? "transparent" : alpha(t.pane, 0.75);
}
takeLook();
const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"]; // in an order checked for colour-blind eyes
const dB = x => 10 * Math.log10(x);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const SPAN = 8; // seconds of history on the floor
const BETTER = [{ name: "Off", count: 1, sharp: 0 }, { name: "normal", count: 3, sharp: 0.6 }, { name: "strong", count: 10, sharp: 1.4 }];
const read = (key, other) => { try { return { ...other, ...JSON.parse(localStorage.getItem(key)) }; } catch { return other; } };

const stage = new Stage($("stage"));
let rec = null; // the open recording, or the running live one
let now = 0, playing = false, last = 0, dirty = true, busy = false, notes = [], hover = null, speed = 1, listening = false;
let band = [10000, 45000]; // Hz, chosen on the spectrum
let range = 12; // dB
const ALIGN = { x: -0.0575, y: 0.0725, size: 0.552, angle: 0.1125, pull: null }; // heat on the camera picture, fitted to live/20261219-224356
let align = read("align", ALIGN);
let tracks = {}, trimmed = null, heard = "aimed"; // what was changed on the streams (see tracks.js), the part of the recording that counts, and which sound is heard
let tone = read("tone", { heat: "Iron", sound: "Ocean", second: "White", mix: "Meadow", pair: "Orange and blue", pairOwn: ["#ff8f1f", "#1f80ff"], dual: false, split: null, steps: 0, bend: 0, own: ["#05051a", "#d0307a", "#fff2b0"] });
let mix = read("blend", { how: "layers", own: "h * s" }); // how sound and heat become one picture
let better = 0; // step of BETTER
let shapes = [], selected = null, tool = null, made = 0; // things drawn on a layer, see analysis.js
let micAt = null; // where a microphone without a sound camera stood: { u, v, layer }. Its sound has no place of its own.
let alarm = { ...P.NONE, beep: false, record: false }; // of the whole picture. Each place has its own; Beep and Record go for all
let whole = read("whole", { hot: localStorage.getItem("hot-marks") === "1", cold: localStorage.getItem("hot-marks") === "1", loud: true }); // what is marked of the whole picture. Hot and cold are off until asked for: they move about all the time
let opened = null; // in the Places panel: null is the list, "whole" the whole picture, or a place
let filter = { lo: null, hi: null, moved: false, inside: false, style: 0, cut: true }; // what of the heat picture is seen
let fixed = read("scale", { on: false, lo: 18, hi: 40, sound: null }); // the same colours for the same value, in every recording
if (fixed.on && fixed.range) ({ range } = fixed);
let film = null, panels = null, editor = null, editing = false, twin = null; // twin: the other recording, while comparing
const menuOn = follows ? () => {} : openMenus;
const off = (id, no) => { const e = $(id); e.inert = !!no; e.classList.toggle("off", !!no); }; // stays in its place, but cannot be used
let lanes = null; // the drawn time line without its moving parts

// ---------- opening ----------
// A recording has sound, heat or both. `rec.kind` is the one in focus: it stands out of the wall, lies on the floor and
// feeds the time line and the scale.
let opening = 0; // only the newest one may finish
async function open(name, get, title = name.split("/").pop(), carry = null, fresh = false, more = []) {
  if (live?.saving) { say("Stop the recording first.", "bad"); return; }
  if (busy) { say("Wait until saving is done, or stop it.", "bad"); return; }
  if (picking) await shutBar();
  const ticket = ++opening; mixer.stop();
  if ($("toast").className === "bad") say(""); // it was about something before this
  play(false); if (film.on) setFilm(false); if (aligning) setAligning(false, true); if (editing) setEdit(false); if (twin) setPair(false);
  $("status").textContent = ""; $("loading").hidden = false;
  await new Promise(r => setTimeout(r, 60)); // it is on the screen before the long work begins
  try {
    let lost = "";
    sending?.(); // what was changed last in the one before
    const bytes = await get("sound"), text = await get("info"), raw = await get("thermal"), video = await get("video"), extra = {};
    for (const id of more) extra[id] = await get(id);
    const saved = carry || await session(name).catch(e => { lost = e.message; return {}; }); // before anything is shown: nothing waits from here on
    if (ticket !== opening) return;
    const info = text ? JSON.parse(new TextDecoder().decode(text)) : {};
    const own = bytes && D.decodeSound(bytes, info), first = info.streams?.find(x => Number.isFinite(x.start))?.start, start = own ? D.soundStart(info, own.time) : info.heat_times?.[0] ?? first ?? info.camera_times?.[0] ?? 0;
    const heat = raw && D.decodeHeat(raw, info.heat_times?.map(t => t - start)), pictures = video ? D.splitJpegs(video) : [], streams = streamsOf(info, start, extra);
    const shots = (info.camera_times || pictures.map((_, i) => i / 30 + start)).map(t => t - start).slice(0, pictures.length);
    const mic = Object.values(streams).find(x => x.kind === "audio"), duration = own ? own.time : heat ? heat.times.at(-1) + 0.04 : mic ? mic.span[1] : shots.length ? shots.at(-1) + 0.04 : 0;
    if (!duration) throw new Error("there is nothing in it to show");
    const kept = A.tidy(saved);
    tracks = kept.tracks || {}; heard = kept.heard || "";
    if (!(own && ["aimed", "mic"].includes(heard) || streams[heard]?.kind === "audio")) heard = own ? "aimed" : mic?.id || "";
    const sound = own || (mic ? D.micSound(T.lay(streams[heard].x, streams[heard].fs, partsOf(streams[heard]), duration), streams[heard].fs) : heat ? null : D.noSound(RATE, duration).until(duration)); // without a sound camera a microphone takes its place
    if (pictures.length) Object.assign(streams, { video: { id: "video", kind: "video", name: info.recorded_with?.camera !== info.recorded_with?.sound && info.recorded_with?.camera || "Camera", ...shapeOf(pictures[0]), pictures, shots, images: new Map(), span: [Math.min(0, shots[0]), Math.max(duration, shots.at(-1) + 0.04)] } });
    if (heat) streams.heat = { id: "heat", kind: "heat", name: info.recorded_with?.heat || "Heat camera", span: [heat.times[0], heat.times.at(-1) + 0.04], times: heat.times };
    if (own) streams.sound = { id: "sound", kind: "sound", name: info.recorded_with?.sound || "Sound camera", span: [0, own.time] };
    begin(name, info, sound, heat, duration, streams);
    rec.again = { get, title };
    Object.assign(rec, { pictures, shots });
    if (sound) soundFacts();
    if (heat) { emissive(heat); heat.frames.forEach((f, i) => heatRow(i)); }
    stage.layers.floor.texture.needsUpdate = true;
    $("name").textContent = title;
    const facts = [`${rec.duration.toFixed(1)} s`], still = heat ? heat.frozen.reduce((a, v) => a + v, 0) : 0;
    if (sound && (sound.gaps || sound.bad)) facts.push(`sound has ${sound.gaps} gaps and ${sound.bad} broken maps`);
    if (still) facts.push(`heat stood still for ${(still / 25).toFixed(1)} s`);
    if (heat?.guessed) facts.push("temperatures are a guess: the camera sent no readings of its own");
    if (fixed.on && sound && !fixed.sound) { takeLoud(); syncFixed(); }
    syncBefore();
    use(saved); now = Math.max(now, since()); rec.loading = false; past = []; ahead = []; current = carry ? null : written();
    if (info.example) facts.push("computed, not measured");
    if (info.pretend) facts.push("played back for a test, not from the device");
    $("status").textContent = facts.join(", ");
    history.replaceState(null, "", "#" + encodeURIComponent(name));
    if (carry) keep();
    if (fresh && info.before) { notes = [...notes, { t: Math.min(info.before, duration), text: "Record pressed" }]; rec.loading = false; keep(); }
    if (fresh) say(`Saved as ${title}, ${rec.duration.toFixed(0)} s.`, "good");
    if (heat && pictures.length && !saved.align) autoAlign(true).catch(console.error);
    syncHeard();
    if (lost) say(`Your shapes, notes and video for this recording could not be read: ${lost}`, "bad");
    layout();
  } catch (e) {
    console.error(e);
    if (ticket === opening) say(`Could not open ${name}: ${e.message}`, "bad");
  }
  if (ticket === opening) $("loading").hidden = true;
  dirty = true;
}

// The sound and video files that lie beside a recording. info.streams tells the names and the start of those recorded with it.
function streamsOf(info, start, files) {
  const out = {};
  for (const [id, b] of Object.entries(files)) if (b) {
    const told = info.streams?.find(x => x.id === id), name = told?.name || (id[0] === "a" ? "Microphone" : "Video");
    if (id[0] === "a") { const { x, fs } = readWav(b); out[id] = { id, kind: "audio", name, x, fs, span: [0, x.length / fs], start: Number.isFinite(told?.start) ? told.start - start : 0 }; continue; }
    const pictures = D.splitJpegs(b), shots = pictures.map((p, i) => timeIn(p) ?? i / 30);
    if (pictures.length) out[id] = { id, kind: "video", name, ...shapeOf(pictures[0]), pictures, shots, images: new Map(), span: [0, shots.at(-1) + 0.04], start: 0 };
  }
  return out;
}
const shapeOf = jpeg => { const { w, h } = sizeOf(jpeg); return { ratio: h / w }; };
const SHORTLY = { video: "Camera", heat: "Heat", sound: "Sound", audio: "Mic" }; // the whole name of a device is shown when pointed at
const partsOf = s => tracks[s.id]?.parts || T.whole(...s.span, s.span[0] + (s.start || 0)), nameOf = s => tracks[s.id]?.name?.replace(/\.[a-z0-9]{2,4}$/i, "") || SHORTLY[s.kind] + (/^[av]\d+$/.test(s.id) && s.id.slice(1) !== "1" ? " " + s.id.slice(1) : ""), isOn = s => tracks[s.id]?.on !== false;
// What is worked out from the sound once: loud stretches, bands, the landscape.
function soundFacts() {
  const s = rec.sound;
  Object.assign(rec, { events: s.none ? [] : D.findEvents(s.peak, s.mapTime), bands: s.alone ? [] : D.bands(rec.info, s.time), top: s.peak.reduce((a, v) => Math.max(a, v), 0), shown: null });
  rec.grams = {}; rec.gram = gramOf();
}
// The sound that is heard and shown in the spectrum: from the sound camera, or a file or microphone beside it.
function voice() {
  const s = rec.sound, t = rec.live ? null : rec.streams[heard];
  if (!t && !tracks.sound?.parts || rec.live) return { x: s[heard] || s.mic, fs: s.fs, key: heard };
  const parts = t ? partsOf(t) : tracks.sound.parts, key = heard + JSON.stringify(parts);
  if (rec.voice?.key !== key) rec.voice = { key, fs: t ? t.fs : s.fs, x: T.lay(t ? t.x : s[heard], t ? t.fs : s.fs, parts, rec.duration) };
  return rec.voice;
}
const silent = () => !!rec?.sound?.none; // only a camera
const apart = () => !rec.live && rec.streams[heard]?.kind === "audio"; // not the sound camera itself
function gramOf() {
  const v = apart() ? voice() : { x: rec.sound.mic, fs: rec.sound.fs, key: "mic" };
  if (!rec.grams[v.key]) { rec.grams = { mic: rec.grams.mic }; const g = rec.grams[v.key] = new Gram(v.fs, rec.duration, Math.min(40, 4000 / rec.duration)); g.update(v.x, v.x.length); }
  return rec.grams[v.key];
}
function begin(name, info, sound, heat, duration, streams = {}) {
  rec = { name, info, sound, heat, duration, streams, grams: {}, live: false, pictures: [], shots: [], images: new Map(), events: [], bands: [], top: 0, span: null, both: false, loading: true };
  for (const n of ["sound", "heat", "mix", "floor"]) stage.remove(n);
  stage.setPicture(null);
  pop(null); finds = base = null; findWhat = "all"; findFrom = 0;
  now = 0; shapes = []; micAt = null; selected = null; made = 0; shown = ""; held = null; cache = new WeakMap();
  Object.assign(rec, { zero: null, zeroAt: null, kind: sound ? "sound" : "heat" });
  $("r-compare").ariaPressed = false;
  Object.assign(filter, { lo: null, hi: null, moved: false, inside: false }); syncFilter();
  alarm = { ...alarm, ...P.NONE }; opened = null;
  film.load(null);
  Object.assign(stage.look, { picture: 1, heat: heat && sound ? 0.7 : 1, sound: 0.85, floor: 1, spread: 0 });
  Object.assign(faded, stage.look);
  views = { sound: { list: [], quiet: true }, heat: null };
  if (heat) {
    stage.relief("heat", D.TW, D.TH, D.TW - 1, D.TH - 1, false, false);
    rec.rows = new Uint16Array(D.TW * Math.ceil((duration + 1) * 25));
  }
  if (sound) {
    stage.relief("sound", D.COLS, D.ROWS, 160, 120, true, true);
    rec.gram = new Gram(sound.fs, duration, Math.min(40, 4000 / duration));
    bandFor = sound.alone ? "mic" : "array"; const b = sound.alone ? bandOf.mic || [200, 12000] : info.band || bandOf.array || band; setBand(...b);
  }
  if (heat && sound) { stage.relief("mix", D.TW, D.TH, D.TW - 1, D.TH - 1, false, false); }
  cameraShown = null; placeAll();
  notes = []; resize(false);
  focus(sound && heat ? "mix" : sound ? "sound" : "heat"); // with both, the slider starts in the middle
  stage.go("front", true);
  const flat = silent(); if (flat) fade("floor", 0); // a film alone has no landscape
  if (!flat) stage.go("3d");
  markView(flat ? "front" : "3d");
}

// The slider from sound (0) over both (0.5) to heat (1). With one of them there is only one place for it.
const STOPS = { sound: 0, mix: 0.5, heat: 1 }, couple = () => !!(rec?.sound && rec.heat);
function slide(v) {
  if (!rec) return;
  const at = couple() ? clamp(v, 0, 1) : rec.sound ? 0 : 1, kind = at === 0.5 ? "mix" : at < 0.5 ? "sound" : "heat", inside = x => x > 0 && x < 1, turned = inside(at) !== inside(stage.at);
  if (kind !== stage.focus) focus(kind, at); else { stage.at = at; if (turned) layout(); else syncFocus(); }
  loudness(); dirty = true;
}
const halves = () => `Sound ${Math.round(Math.min(1, 2 - 2 * stage.at) * 100)} %, heat ${Math.round(Math.min(1, 2 * stage.at) * 100)} %`;
const slides = () => couple() && !aligning && !busy;
const mixer = new Slider($("focus"), { at: () => stage.at, set: slide, may: slides, begins: () => film.play(false), says: e => under(e, halves()) }); // a playing video moves the slider itself
const glide = to => mixer.glide(to), nudge = way => mixer.nudge(way);
function under(e, text) { if (!e) { $("tip").hidden = true; return; } tip(e, text); $("tip").style.top = e.currentTarget.getBoundingClientRect().bottom + 8 + "px"; } // not over the words
function syncFocus() { mixer.show(stage.at, !!rec, couple()); $("focus").ariaLabel = couple() ? `From sound to heat. ${halves()}` : "What is seen"; }
// kind: what is in front and measured. "mix" is both; places, shapes and the scale are then those of heat.
function focus(kind, at = STOPS[kind]) {
  if (kind === "mix" ? !(rec?.sound && rec.heat) : !rec?.[kind]) return;
  rec.both = kind === "mix"; stage.focus = kind; stage.at = at;
  if (rec.both) kind = "heat";
  if (rec.kind !== kind) stage.leave();
  rec.kind = kind;
  barred = null; // the words for the selected shape change
  const same = !!stage.layers.floor; // from both to heat the floor stays
  if (!same && kind === "sound") {
    stage.floor(rec.gram.data, rec.gram.bins, rec.gram.cols, SPAN * rec.gram.rate, stage.luts.floor, 0.6);
    stage.layers.floor.uniforms.uGrid.value.set(10, SPAN);
  } else if (!same) {
    stage.floor(rec.rows, D.TW, rec.rows.length / D.TW, SPAN * 25, stage.luts.floor, 0.6);
    stage.layers.floor.uniforms.uGrid.value.set(8, SPAN);
    stage.layers.floor.uniforms.uSoft.value.set(1.2 / D.TW, 1 / (SPAN * 25));
  }
  lanes = null; dirty = true;
  syncLayers(); syncColours(); syncMix(); layout(); if (!busy) resize(true);
}

// Emissivity, done here and not in the camera. Radiation goes with the 4th power of the absolute temperature (Stefan-Boltzmann):
// the camera's reading counts as from a black body; part of what it saw was the reflected room. All the °C in the app come from
// slope and offset, so the curve is fitted as a straight line over the temperatures of this recording (in Live: 10 to 70 °C).
const emis = read("emissivity", { e: 1, t: 20 }), KELVIN = 273.15;
const trueC = c => { const room = (emis.t + KELVIN) ** 4; return Math.max(((c + KELVIN) ** 4 - (1 - emis.e) * room) / emis.e, 1) ** 0.25 - KELVIN; };
function emissive(h) {
  if (!h) return;
  h.base ||= { slope: h.slope, offset: h.offset };
  const { slope, offset } = h.base, c = v => v * slope + offset, known = !rec?.live && h.hi > h.lo;
  let a = known ? c(h.lo) : 10, b = known ? c(h.hi) : 70;
  if (b - a < 4) { a -= 2; b += 2; }
  const k = (trueC(b) - trueC(a)) / (b - a);
  h.slope = slope * k; h.offset = trueC(a) + (offset - a) * k;
}
function syncEmis() { $("emis").value = emis.e.toFixed(2); $("emis-t").value = emis.t; }
$("surface").onchange = () => {
  const e = +$("emis").value, t = +$("emis-t").value;
  if (e >= 0.6 && e <= 1) emis.e = e; if (Number.isFinite(t) && t >= -40 && t <= 200) emis.t = t;
  syncEmis(); localStorage.setItem("emissivity", JSON.stringify(emis));
  if (!rec?.heat) return;
  emissive(rec.heat); if (rec.rows) { rec.rows.fill(0); rec.heat.frames.forEach((f, i) => heatRow(i)); }
  cache = new WeakMap(); shown = ""; lanes = null; stage.layers.floor.texture.needsUpdate = true; dirty = true;
};
syncEmis();
// Floor of heat: the hottest pixel of every column, °C, one row per 1/25 s.
function heatRow(i) {
  const h = rec.heat, f = h.frames[i], row = Math.round(h.times[i] * 25);
  if (row < 0 || (row + 1) * D.TW > rec.rows.length) return;
  const { slope, offset } = h;
  for (let x = 0; x < D.TW; x++) {
    let top = 0;
    for (let p = x; p < f.length; p += D.TW) if (f[p] > top) top = f[p];
    rec.rows[row * D.TW + x] = half(top * slope + offset);
  }
  if (row && !rec.rows[(row - 1) * D.TW]) rec.rows.copyWithin((row - 1) * D.TW, row * D.TW, (row + 1) * D.TW); // a late frame leaves no hole
}

const openServed = (item, carry, fresh) => open(item.name, async part => {
  if (!item.parts.includes(part)) return null;
  const r = await fetch(`api/file/${item.name.split("/").map(encodeURIComponent).join("/")}/${part}`);
  if (!r.ok) throw new Error(`the server answered ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}, undefined, carry, fresh, item.parts.filter(x => /^[av]\d/.test(x)));

const openExample = async () => { await open(EXAMPLE, example); if (rec?.name === EXAMPLE && !now && !playing) seek(7); }; // where it hisses, knocks and is warm

// What you add to a recording (alignment, shapes, notes, alarm, video) lies beside it on this PC, or else in this browser.
const isServed = name => items.some(x => x.name === name);
const place = name => `api/session/${name.split("/").map(encodeURIComponent).join("/")}`;
async function session(name) {
  const s = A.tidy(isServed(name) ? await (await fetch(place(name))).json() : read("session:" + name, name === EXAMPLE ? SESSION() : {}));
  if (!s.notes) try { s.notes = JSON.parse(localStorage.getItem("notes:" + name)) || []; } catch { s.notes = []; }
  return s;
}
function use(s) {
  s = A.tidy(s);
  align = { ...(s.align || read("align", ALIGN)) };
  rec.aligned = !!s.align;
  const slot = opened?.slot, up = P.upgrade((s.shapes || []).filter(x => rec[x.layer]), s.alarm);
  shapes = up.shapes.map(settledTimes); listed = ""; // the list is about these now, also after Undo
  shapes.forEach((x, i) => { if (shapes.findIndex(y => y.slot === x.slot) < i) x.slot = SLOTS.find(n => !shapes.some(y => y.slot === n)) ?? x.slot; }); // from when each layer had its own
  made = s.made || shapes.length; notes = s.notes || []; micAt = rec.sound?.alone && s.micAt && rec[s.micAt.layer] ? s.micAt : null;
  alarm = { ...alarm, ...up.alarm }; if (slot) opened = shapes.find(x => x.slot === slot) || null; // the same place after Undo
  film.load(s.film);
  tracks = s.tracks || {}; trimmed = T.tidyTrim(s.trim, rec.duration);
  if (s.heard && s.heard !== heard && (rec.streams.sound && ["aimed", "mic"].includes(s.heard) || rec.streams[s.heard]?.kind === "audio")) heard = s.heard;
  tracksChanged();
  if (film.on) resize(false);
  syncAlarm(); lanes = null;
}
const sent = {}; let unsaved = false; // how many saves were sent of each recording, and whether the last one failed
let waiting = 0, sending = null, past = [], ahead = [], current = null, changedAt = 0; // past: what can be undone, ahead: what can be done again
let many = 0; // how many things there are: adding or deleting one is always a step of its own
const written = () => JSON.stringify({ align, aligned: rec.aligned, shapes, made, micAt, notes, alarm, film: film.data, tracks, trim: trimmed, heard });
function keep() {
  if (!rec || rec.live || rec.loading || follows) return;
  const state = written(), t = performance.now();
  if (state === current) return;
  const count = shapes.length + !!micAt + notes.length + film.data.keys.length + film.data.captions.length;
  if (current && (t - changedAt > 700 || count !== many)) { past.push(current); past.splice(0, past.length - 60); } // one drag is one step
  many = count; changedAt = t; current = state; ahead = [];
  syncSteps();
  send();
}
function syncSteps() { const no = !rec || !!rec.live || aligning; $("steps").hidden = !rec; $("undo").disabled = no || !past.length; $("redo").disabled = no || !ahead.length; }
function travel(from, to, word) {
  if (!rec || rec.live || rec.loading || busy || aligning || !from.length) return;
  to.push(current);
  const s = JSON.parse(from.pop());
  film.play(false); selected = null; cache = new WeakMap();
  const v = film.v; use(s); if (film.on) film.go(v); rec.aligned = s.aligned; listNotes();
  localStorage.setItem("align", JSON.stringify(align));
  current = written(); changedAt = 0;
  send(); layout(); say(word); dirty = true;
}
const undo = () => travel(past, ahead, "Undone."), redo = () => travel(ahead, past, "Done again.");
$("undo").onclick = undo; $("redo").onclick = redo;
if (/^(Mac|iP)/.test(navigator.platform)) { $("undo").title = "Undo (⌘Z)"; $("redo").title = "Redo (⇧⌘Z)"; $("k-undo").textContent = "⌘"; $("k-redo").textContent = "⇧"; }
function send() {
  const { name } = rec, { aligned, ...s } = JSON.parse(current), body = JSON.stringify({ version: 1, ...s, align: aligned ? s.align : undefined });
  if (sending && sending.of !== name) sending(); // of another recording: now
  clearTimeout(waiting);
  sending = () => {
    clearTimeout(waiting); sending = null;
    if (phone && isServed(name)) { const wrong = phone.keep(name, body); if (wrong) say(`Could not save your changes: ${wrong}`, "bad"); return; }
    if (!isServed(name)) { localStorage.setItem("session:" + name, body); return; }
    const n = sent[name] = (sent[name] || 0) + 1, go = left => fetch(place(name), { method: "POST", headers: { "Content-Type": "application/json", "X-Stethotherm": "1" }, body, keepalive: body.length < 60000 })
      .then(async r => { if (!r.ok) throw new Error(r.status === 409 ? await r.text() : `the answer was ${r.status}`); if (unsaved) { unsaved = false; if ($("toast").className === "bad") say("Saved.", "good"); } })
      .catch(e => { // each save holds everything, so an old one is not worth another try
        if (n !== sent[name]) return;
        if (left) return setTimeout(() => n === sent[name] && go(left - 1), 1000);
        unsaved = true; say(`Your last changes are not saved yet: ${e instanceof TypeError ? "no answer from the program" : e.message}`, "bad", ["Try again", () => go(2)]);
      });
    go(2);
  };
  sending.of = name; waiting = setTimeout(sending, 400);
}
addEventListener("pagehide", () => sending?.());
// A short message in the middle that cannot be missed. kind: "good", "bad" (stays until closed), "wait" or nothing.
let quietAt = 0;
function say(text, kind = "", act = null) {
  if (follows) { if (kind === "bad") console.warn(text); return; }
  const t = $("toast"), goes = kind === "wait" && t.className === "wait" && !t.hidden; // only its number changes
  clearTimeout(quietAt);
  t.hidden = !text;
  if (!text) return;
  t.className = kind; t.querySelector("span").textContent = text;
  if (!goes) { t.style.animation = "none"; void t.offsetWidth; t.style.animation = ""; } // shown anew each time
  $("toast-do").hidden = !act; if (act) { $("toast-do").textContent = act[0]; $("toast-do").onclick = () => { say(""); act[1](); }; }
  if (kind !== "bad" && kind !== "wait" && kind !== "ask") quietAt = setTimeout(() => { t.hidden = true; }, act ? 9000 : 2500 + text.length * 45);
}
$("toast-x").onclick = () => say("");

$("files").onchange = e => { const list = [...e.target.files]; e.target.value = ""; openFiles(list); };
// Files dropped on the window: a recording is opened, sound and video are added to the one that is open.
addEventListener("dragover", e => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } });
addEventListener("drop", e => {
  const list = [...e.dataTransfer?.files || []];
  if (!list.length) return;
  e.preventDefault();
  if (rec && !rec.live && !busy && !list.some(f => /\.(zip|raw|bin|json)$/i.test(f.name))) { document.querySelectorAll("dialog[open]").forEach(d => d.close()); if (aligning) setAligning(false); setEdit(true); editor.add(list); } else openFiles(list);
});
async function openFiles(list) {
  let carry = null;
  const packed = list.find(f => f.name.toLowerCase().endsWith(".zip")), bytes = f => f.arrayBuffer().then(b => new Uint8Array(b));
  if (packed) $("loading").hidden = false;
  if (packed) try { list = [...await unzip(packed)].map(([name, get]) => ({ name: name.split("/").pop(), get })); } catch (x) { say(`Could not open ${packed.name}: ${x.message}`, "bad"); return; } finally { $("loading").hidden = true; }
  const find = (...ends) => list.find(f => ends.some(x => f.name.toLowerCase().endsWith(x)) && !f.name.endsWith(".stetho.json"));
  const added = f => /\.([av][1-9]\d?)\.(wav|mjpeg)$/i.exec(f.name)?.[1].toLowerCase(), more = Object.fromEntries(list.filter(added).map(f => [added(f), f]));
  list = list.filter(f => !added(f));
  const parts = { thermal: find(".raw"), sound: find(".bin"), info: find(".json"), video: find(".mkv", ".mjpeg", ".mjpg"), ...more };
  $("library").close();
  if (!parts.thermal && !(parts.info && (parts.sound || parts.a1 || parts.video))) { say("Pick a recording: one .zip file, or a .raw, or a .bin together with its .json.", "bad"); return; }
  if (parts.info && !parts.sound && !Object.keys(more).length && !parts.video) parts.info = null;
  const name = (parts.sound || parts.thermal)?.name || parts.info.name.replace(/\.json$/i, ""), drawn = list.find(f => f.name.endsWith(".stetho.json"));
  if (drawn && !localStorage.getItem("session:" + name)) try { carry = JSON.parse(new TextDecoder().decode(await (drawn.get ? drawn.get() : bytes(drawn)))); } catch { /* opens without it */ }
  await open(name, async p => parts[p] ? parts[p].get ? parts[p].get() : bytes(parts[p]) : null, undefined, carry, false, Object.keys(more));
}

// ---------- sound and heat on the wall ----------
const indexAt = (times, t) => {
  let a = 0, b = times.length;
  while (a < b) { const m = (a + b) >> 1; if (times[m] <= t) a = m + 1; else b = m; }
  return a - 1;
};

function mapNow() {
  const s = rec.sound, i = indexAt(s.mapTime, now), mode = $("average").value, hold = mode === "hold", n = hold ? i + 1 : +mode;
  const sum = new Float32Array(D.CELLS), count = new Uint16Array(D.CELLS);
  for (let k = Math.max(0, i - n + 1); k <= i; k++) {
    const m = s.maps[k];
    for (let c = 0; c < D.CELLS; c++) if (m[c] === m[c]) { sum[c] = hold ? Math.max(sum[c], m[c]) : sum[c] + m[c]; count[c]++; }
  }
  for (let c = 0; c < D.CELLS; c++) sum[c] = count[c] ? (hold ? sum[c] : sum[c] / count[c]) : NaN;
  return sum;
}

// The loudest place of all maps as they are shown. Averaging over several maps lowers it, so the single loudest map would leave the colours dark.
function loudShown() {
  const s = rec.sound, n = +$("average").value;
  if (rec.live || !(n > 1)) return rec.top;
  if (rec.shown?.n === n) return rec.shown.top;
  const sum = new Float64Array(D.CELLS), have = new Uint16Array(D.CELLS);
  let most = 0;
  for (let i = 0; i < s.maps.length; i++) {
    const m = s.maps[i], old = s.maps[i - n];
    for (let c = 0; c < D.CELLS; c++) {
      if (m[c] === m[c]) { sum[c] += m[c]; have[c]++; }
      if (old && old[c] === old[c]) { sum[c] -= old[c]; have[c]--; }
      if (have[c] && sum[c] / have[c] > most) most = sum[c] / have[c];
    }
  }
  rec.shown = { n, top: most || rec.top };
  return rec.shown.top;
}

let views = { sound: { list: [], quiet: true }, heat: null }, shown = "", held = null;

// Returns true while the relief is still settling.
function updateSound(dt) {
  const l = stage.layers.sound, m = mapNow();
  let top = 0;
  for (const v of m) if (v > top) top = v;
  const contrast = top ? dB(top / D.median(m)) : 0, ref = fixed.on && fixed.sound ? fixed.shown || fixed.sound : $("ref").value === "all" ? loudShown() : top, quiet = !top || contrast < +$("quiet").value;
  const ease = playing || rec.live || busy || film.playing ? 1 - Math.exp(-dt * 16) : 0.35;
  let rest = 0;
  for (let c = 0; c < D.CELLS; c++) {
    const want = quiet || m[c] !== m[c] ? 0 : clamp(1 + dB(m[c] / ref) / range, 0, 1), d = want - l.values[c];
    l.values[c] += d * ease;
    rest = Math.max(rest, Math.abs(d));
  }
  l.texture.needsUpdate = true;
  l.uniforms.uContour.value = 3 / range; // one line every 3 dB
  const list = quiet || !+$("mode").value ? [] : D.peaks(m, +$("mode").value, Math.min(range, 10));
  views.sound = { list, quiet, contrast };
  const main = list[0];
  l.uniforms.uSource.value.set(main ? (main.c + 0.5) / D.COLS : 0, main ? (main.r + 0.5) / D.ROWS : 0, main && (playing || rec.live || busy || film.playing) ? 0.9 : 0);
  l.uniforms.uTime.value += dt;
  if (rec.kind !== "sound") return rest > 0.004;
  const f = stage.layers.floor.uniforms;
  f.uNow.value = now * rec.gram.rate;
  f.uBand.value.set(band[0] / pitchEnd(), band[1] / pitchEnd());
  return rest > 0.004;
}

// Where a line of Tracks has no part, its layer is not seen either.
function cutOut() { for (const n of ["heat", "sound"]) stage.cut[n] = !rec.live && !!tracks[n]?.parts && T.inside(tracks[n].parts, now) === null; }
function updateCamera() {
  cutOut();
  if (rec.live) { if (rec.newest && rec.newest !== held) { stage.setPicture(rec.newest); held?.close(); held = rec.newest; if (rec.camera !== held.height / held.width) { rec.camera = held.height / held.width; placeAll(); layout(); } } return; }
  const c = cameraAt(now);
  if (!c) { if (held && !hasCamera()) return; if (held) { stage.setPicture(null); held = null; dirty = true; } return; }
  const { s, i } = c, { images } = s;
  for (let k = i; k < Math.min(i + 6, s.shots.length); k++) if (!images.has(k)) {
    images.set(k, null);
    createImageBitmap(new Blob([s.pictures[k]], { type: "image/jpeg" })).then(b => { images.set(k, b); dirty = true; }, () => {});
  }
  for (let k = i; k >= Math.max(0, i - 8); k--) {
    const b = images.get(k);
    if (b) { if (b !== held) { stage.setPicture(b); held = b; } if (cameraShown !== s) { cameraShown = s; placeCamera(); } break; }
  }
  for (const [k, b] of images) if (Math.abs(k - i) > 40 && b !== held) { b?.close(); images.delete(k); }
}
// ---------- the streams ----------
let cameraShown = null; // the video that is seen now
const videos = () => rec ? Object.values(rec.streams).filter(s => s.kind === "video").sort((a, b) => (b.id === "video" ? 0 : +b.id.slice(1)) - (a.id === "video" ? 0 : +a.id.slice(1))) : []; // the last one added lies on top
const hasCamera = () => videos().some(s => isOn(s) && partsOf(s).length);
// The video on top at this moment, and which of its pictures.
function cameraAt(t) {
  for (const s of videos()) { if (!isOn(s)) continue; const own = T.inside(partsOf(s), t); if (own !== null) return { s, i: clamp(indexAt(s.shots, own), 0, s.shots.length - 1) }; }
  return null;
}
async function cameraPicture(t) { // waits for it
  const c = cameraAt(t);
  if (c && !c.s.images.get(c.i)) c.s.images.set(c.i, await createImageBitmap(new Blob([c.s.pictures[c.i]], { type: "image/jpeg" })));
  return c;
}
const pictureMatrix = s => A.pictureAt(tracks[s.id]?.place, s.ratio);
const placeCamera = () => stage.setPlace("camera", rec.live ? A.pictureAt(null, rec.camera) : cameraShown ? pictureMatrix(cameraShown) : A.placing(A.ASIS));
// Heat lies on what the sound camera or the normal camera sees. Alone it fills the wall.
const leans = () => !!(rec.live ? rec.sound || rec.newest || rec.camera : rec.streams.sound || hasCamera());
let related = null; // how heat lies on sound, for everything that looks up a place of one in the other
function placeAll() {
  if (!rec) return;
  const heat = leans() ? align : A.ASIS, sound = tracks.sound?.place;
  related = sound ? { m: A.times(A.turnedBack(A.placing(sound)), A.placing(heat)) } : heat;
  stage.setPlace("heat", A.placing(heat), heat.size); stage.setPlace("sound", A.placing(sound || A.ASIS), sound?.size ?? 1);
  placeCamera(); cache = new WeakMap(); lanes = null; base = null; dirty = true;
}
// After anything was changed on the tracks.
function tracksChanged(quick = false) { // quick: still being dragged, so only what is seen at once
  const h = rec.streams.heat, v = !quick && rec.sound && !rec.live ? voice() : null;
  if (h) { const p = partsOf(h)[0], shift = p ? p.at - p.from : h.shift || 0; if (Math.abs(shift - (h.shift || 0)) > 1e-6 || h.late && !quick) { h.shift = shift; h.late = quick; rec.heat.times = h.times.map(t => t + shift); rec.trail = null; if (!quick) { rec.rows.fill(0); rec.heat.frames.forEach((_, i) => heatRow(i)); if (rec.kind === "heat" && stage.layers.floor) stage.layers.floor.texture.needsUpdate = true; } } }
  if (quick) { kept = null; placeAll(); return; }
  if (rec.sound?.alone && rec.streams[heard] && rec.aloneOf !== v.key) { rec.aloneOf = v.key; rec.sound = D.micSound(v.x, v.fs); soundFacts(); refloor(); }
  else if (rec.grams && rec.sound && !rec.live) { const g = gramOf(); if (g !== rec.gram) { rec.gram = g; refloor(); } }
  if (rec.sound && !rec.live) fitBand();
  kept = null; placeAll(); syncHeard(); editor?.refresh(); if (playing) startSound();
}
function refloor() { if (rec.kind !== "sound" || !stage.layers.floor) return; stage.remove("floor"); focus(stage.focus, stage.at); }
let bandOf = {}, bandFor = "array"; // the band for the sound camera and for microphones, each with its own range
function fitBand() {
  const is = apart() || rec.sound.alone ? "mic" : "array";
  if (is === bandFor) return;
  bandOf[bandFor] = band; bandFor = is; setBand(...(bandOf[is] || (is === "mic" ? [200, 12000] : [10000, 45000])));
}
function hearThis(id) {
  if (id === heard || !rec) return;
  heard = id; tracksChanged(); keep(); dirty = true;
}
function syncHeard() {
  const list = [...(rec?.streams.sound ? [["aimed", "Aimed"], ["mic", "One mic"]] : []), ...Object.values(rec?.streams || {}).filter(s => s.kind === "audio").map(s => [s.id, nameOf(s)])], key = JSON.stringify(list);
  if ($("which").dataset.list !== key) { $("which").dataset.list = key; $("which").replaceChildren(...(list.length ? list : [["aimed", "Aimed"]]).map(([v, t]) => new Option(t.length > 22 ? t.slice(0, 21) + "…" : t, v))); }
  $("which").value = heard;
}
// The part of the recording that counts. Nothing outside it is deleted.
const since = () => trimmed?.[0] ?? 0, until = () => trimmed?.[1] ?? rec.duration;
function setTrim(a, b) { trimmed = T.tidyTrim([a, b], rec.duration); now = clamp(now, since(), until()); dirty = true; }

const celsius = raw => raw * rec.heat.slope + rec.heat.offset;
const absolute = () => { const h = rec.heat, lo = celsius(h.lo), hi = celsius(h.hi); return [lo, Math.max(hi, lo + 1)]; };
const limits = () => { if (!rec.zero) { const [lo, hi] = absolute(); return fixed.on ? [Math.min(lo, fixed.lo), Math.max(hi, fixed.hi)] : [lo, hi]; } const [lo, hi] = absolute(), m = Math.max(2, (hi - lo) * 0.7); return [-m, m]; };
const span = () => rec.span || (fixed.on && !rec.zero ? [fixed.lo, fixed.hi] : limits()); // °C at the two ends of the colours
const frameNow = () => clamp(indexAt(rec.heat.times, now), 0, rec.heat.frames.length - 1);
const work = new Float32Array(D.TW * D.TH);
// "Highest so far": every pixel keeps the highest (or lowest) value it had since the start. While recording, values still settle.
const soFar = () => rec.live ? "" : $("trail").value;
function heatShown(i) {
  const { frames, frozen } = rec.heat, mode = soFar(), up = mode === "max";
  if (!mode) return frames[i];
  if (rec.trail?.mode !== mode || rec.trail.i > i) rec.trail = { mode, i: 0, f: frames[0].slice() };
  const t = rec.trail, f = t.f;
  for (; t.i < i;) { const g = frames[++t.i]; if (!frozen[t.i]) for (let p = 0; p < f.length; p++) if (up ? g[p] > f[p] : g[p] < f[p]) f[p] = g[p]; }
  return f;
}
// The values that the picture shows, for the pointer. Marks always measure the moment.
const onWall = kind => kind === "heat" && soFar() ? heatShown(frameNow()) : kind === "sound" && $("average").value === "hold" ? mapNow() : grid(kind).frames[indexNear(now, kind)];
$("trail").onchange = () => { const v = $("trail").value; dirty = true; if (v) { if (rec?.heat && rec.kind !== "heat" && !rec.both) focus("heat"); say(`Every place keeps its ${v === "max" ? "highest" : "lowest"} temperature from the start to here.`); } };
// Returns true while something on it blinks.
function updateHeat(dt) {
  const h = rec.heat, l = stage.layers.heat;
  if (!h.frames.length) return false;
  const i = frameNow(), { slope, offset } = h, [lo, hi] = span(), key = `${i} ${better} ${rec.zeroAt} ${slope} ${soFar()} ${filterKey()}`;
  if (key !== shown) {
    const f = heatShown(i), b = BETTER[better], g = better && !soFar() ? A.enhance(h.frames, i, b.count, b.sharp, D.TW, D.TH, work, 53) : f, z = rec.zero;
    for (let p = 0; p < f.length; p++) l.values[p] = z ? (g[p] - z[p]) * slope : g[p] * slope + offset;
    l.texture.needsUpdate = true;
    shown = key;
    filterHeat(l, i, f);
    const spot = (p, c) => ({ u: (p % D.TW + 0.5) / D.TW, v: (Math.floor(p / D.TW) + 0.5) / D.TH, c });
    // With Show on, the hottest and coldest point are those of what is shown: the rest is hidden, and so not looked at.
    const mask = l.mask.image.data, kept = filter.lo !== null || filter.hi !== null || filter.moved || filter.inside && shapes.some(s => !flatType(s)), keys = kept ? [...f.keys()].filter(p => mask[p] >= 128) : f.keys();
    if (kept) { const s = keys.length ? A.stats(keys, z ? p => f[p] - z[p] : p => f[p]) : null; views.heat = s && (z ? { cold: spot(s.atMin, s.min * slope), hot: spot(s.atMax, s.max * slope) } : { cold: spot(s.atMin, celsius(s.min)), hot: spot(s.atMax, celsius(s.max)) }); }
    else if (z) { const s = A.stats(f.keys(), p => f[p] - z[p]); views.heat = { cold: spot(s.atMin, s.min * slope), hot: spot(s.atMax, s.max * slope) }; }
    else { const s = soFar() && A.stats(f.keys(), p => f[p]), [a, b] = s ? [s.min, s.max] : h.range[i]; views.heat = { cold: spot(f.indexOf(a), celsius(a)), hot: spot(f.indexOf(b), celsius(b)) }; }
  }
  l.uniforms.uSpan.value.set(lo, hi);
  l.uniforms.uContour.value = hi - lo > 40 ? 5 : 1; // °C between lines
  l.uniforms.uFine.value = better > 0; l.uniforms.uStyle.value = filter.style; l.uniforms.uCut.value = filter.cut;
  l.uniforms.uTime.value += dt;
  const on = !rec.zero;
  l.uniforms.uAlarm.value.set(on && alarm.lo !== null ? alarm.lo : -1e9, on && alarm.hi !== null ? alarm.hi : 1e9);
  if (rec.kind === "heat") {
    const u = stage.layers.floor.uniforms, [a, b] = rec.zero ? absolute() : [lo, hi];
    u.uNow.value = now * 25;
    u.uMap.value.set(1 / (b - a), -a / (b - a));
    u.uKeep.value.set(filter.lo === null ? -9 : (filter.lo - a) / (b - a), filter.hi === null ? 9 : (filter.hi - a) / (b - a));
  }
  return on && (alarm.lo !== null || alarm.hi !== null) && rings.has(null);
}

// Sound and heat as one picture, for every cell of the heat picture, from what both layers show now.
let mixed = null, typed = null; // where each cell lies on the sound map. The user's own formula, read once
function ownFormula() {
  if (typed?.text !== mix.own) { typed = { text: mix.own, f: () => 0 }; try { typed.f = formula(mix.own); } catch (e) { typed.wrong = e.message; } }
  return typed;
}
const blended = () => !!rec?.both && mix.how !== "layers"; // one picture made by a formula, not one over the other
const recipe = () => mix.how === "own" ? { f: ownFormula().f } : FORMULAS[mix.how] || FORMULAS.two;
const tidy = v => v > 0 ? Math.min(1, v) : 0; // also drops what is no number
function updateMix() {
  const l = stage.layers.mix, h = stage.layers.heat, s = stage.layers.sound, key = JSON.stringify(related), { f, duo } = recipe(), [wh, ws] = weights(1 - stage.at), [lo, hi] = span(), from = rec.zero ? 0 : lo, pair = l.pair.image.data;
  if (mixed?.key !== key) mixed = { key, at: lookup(D.TW, D.TH, D.COLS, D.ROWS, A.bridge(related, false)) };
  let best = 0, at = -1;
  for (let p = 0; p < l.values.length; p++) {
    const x = mixed.at[2 * p], y = mixed.at[2 * p + 1], warm = tidy((h.values[p] - from) / (hi - from)) * h.mask.image.data[p] / 255 * wh, loudness = x === -1 && y === -1 ? 0 : tidy(sample(s.values, D.COLS, D.ROWS, x, y)) * ws;
    const v = l.values[p] = tidy(f(warm, loudness)), top = !duo ? v : warm >= 0.4 * wh && loudness >= 0.4 * ws ? Math.sqrt(warm * loudness) : 0; // "warm and loud" must be both
    pair[2 * p] = warm * 255; pair[2 * p + 1] = loudness * 255;
    if (top > best) { best = top; at = p; }
  }
  l.texture.needsUpdate = l.pair.needsUpdate = true;
  if (duo) fromHex(pairOf()).forEach((c, i) => l.uniforms[i ? "uLoud" : "uWarm"].value.set(c[0] / 255, c[1] / 255, c[2] / 255));
  l.uniforms.uMix.value = duo ? 2 : 1; l.uniforms.uContour.value = 0.2; l.uniforms.uCut.value = filter.cut;
  views.mix = at < 0 ? null : { u: (at % D.TW + 0.5) / D.TW, v: (Math.floor(at / D.TW) + 0.5) / D.TH, c: best };
}

const filterKey = () => `${filter.lo} ${filter.hi} ${filter.moved} ${filter.inside && JSON.stringify([related, shapes.filter(s => !flatType(s))])}`;
let calm = new Float32Array(D.TW * D.TH);
// Hides pixels of the heat picture. Measurements do not change.
function filterHeat(l, i, f) {
  const { slope, offset } = rec.heat, warm = work2, inside = filter.inside ? shapes.filter(s => !flatType(s)) : [];
  for (let p = 0; p < f.length; p++) warm[p] = rec.zero ? f[p] * slope + offset : l.values[p];
  if (filter.moved && (!rec.rest || rec.live)) if (!rec.rest || rec.heat.frames.length % 50 === 0) rec.rest = A.atRest(rec.heat.frames);
  if (filter.moved) for (let p = 0; p < calm.length; p++) calm[p] = rec.rest[p] * slope + offset;
  A.maskOf(warm, D.TW, D.TH, l.mask.image.data, { lo: filter.lo, hi: filter.hi, still: filter.moved ? calm : null, inside: inside.length ? inside.flatMap(s => cellsOn(s, i, "heat")) : null });
  l.mask.needsUpdate = true;
}
const work2 = new Float32Array(D.TW * D.TH);

// Colour tables. They only change when a setting or the span does.
const paint = {}, painted = {};
const stopsOf = name => name === "Your own" ? fromHex(tone.own) : PALETTES[name] || PALETTES.Iron;
function setColours(name, stops, how) {
  const key = JSON.stringify([stops, how]);
  if (painted[name] === key) return;
  painted[name] = key; paint[name] = table(stops, how);
  stage.setColours(name, paint[name]);
}
const pairOf = () => tone.pair === "Your own" ? tone.pairOwn : PAIRS[tone.pair] || PAIRS["Orange and blue"]; // warm, loud
const beside = () => fromHex(["#0c0a0e", recipe().duo ? pairOf()[0] : "#ff8f1f"]); // heat beside a mix: the scale and the floor then look like no part of its palette
function updateColours() {
  const how = { steps: tone.steps, bend: tone.bend };
  let heat = null;
  if (rec.sound) setColours("sound", stopsOf(tone.sound), how);
  if (stage.blend > 0) setColours("mix", stopsOf(tone.mix), how);
  if (rec.heat?.frames.length) {
    const [lo, hi] = rec.zero ? absolute() : span();
    heat = blended() ? [beside(), {}] : [stopsOf(tone.heat), tone.dual ? { ...how, split: clamp(((tone.split ??= (lo + hi) / 2) - lo) / (hi - lo), 0, 1), second: stopsOf(tone.second) } : how];
    if (rec.zero) setColours("heat", PALETTES.Change, { steps: tone.steps }); else setColours("heat", ...heat);
  }
  if (rec.kind === "sound") setColours("floor", stopsOf(tone.sound), how); else if (heat) setColours("floor", ...heat);
}

// ---------- values ----------
// Stretches where the heat camera sent the same picture again and again. It does this by itself now and then.
let stills = null;
function stood() {
  const h = rec.heat; if (!h) return [];
  if (stills?.h !== h || stills.n !== h.frames.length) stills = { h, n: h.frames.length, list: A.periods(h.frames.length, i => h.times[i], i => h.frozen[i], 0.6).filter(([a, b]) => b - a >= 0.5) }; // short stops close together are one
  return stills.list;
}
// 0 dB: the loudest point of the recording, or with locked colours the same level in every recording.
const loud = () => fixed.on && fixed.sound ? fixed.sound : rec.top;
const unit = (kind = rec.kind) => kind === "sound" ? "dB" : "°C";
const count = (kind = rec.kind) => kind === "sound" ? rec.sound.maps.length : rec.heat.frames.length;
const timeOf = (i, kind = rec.kind) => kind === "sound" ? rec.sound.mapTime[i] : rec.heat.times[i];
const indexNear = (t, kind = rec.kind) => clamp(indexAt(kind === "sound" ? rec.sound.mapTime : rec.heat.times, t), 0, Math.max(0, count(kind) - 1));
const sign = (v, layer = rec.kind) => layer === "heat" && rec.zero && v > 0 ? "+" : "";
const show = (v, layer = rec.kind) => Number.isFinite(v) ? `${sign(v, layer)}${v.toFixed(1)} ${layer === "heat" ? "°C" : "dB"}` : "no value";
// What the other layer says at the same place, if there is one and it is not quiet.
function also(p) {
  if (!rec.sound || !rec.heat) return "";
  const layer = rec.kind === "heat" ? "sound" : "heat", q = layer === "sound" && views.sound.quiet ? null : A.across(p, related, layer === "heat"), g = grid(layer);
  const f = g.frames[clamp(indexAt(layer === "heat" ? rec.heat.times : rec.sound.mapTime, now), 0, g.frames.length - 1)];
  return q && f ? `, ${show(g.real(g.get(f)(Math.floor(q.v * g.h) * g.w + Math.floor(q.u * g.w))), layer)}` : "";
}
// What a place measures now, as text: hot, cold, avg and loud, without what is not there.
function valuesOf(s) {
  const out = {}, put = (k, v, layer) => { if (Number.isFinite(v)) out[k] = show(v, layer); };
  if (rec.heat && count("heat")) {
    if (s === "whole") { put("hot", views.heat?.hot.c, "heat"); put("cold", views.heat?.cold.c, "heat"); if (opened === "whole") { const f = heatShown(frameNow()), z = rec.zero, g = grid("heat"); put("avg", g.real(A.stats(f.keys(), z ? p => f[p] - z[p] : p => f[p]).avg), "heat"); } } else {
      const i = indexNear(now, "heat"), v = cellsOn(s, i, "heat").length ? statsAt(s, i, "heat") : null;
      if (v) { put("hot", v.max, "heat"); put("cold", v.min, "heat"); put("avg", v.avg, "heat"); }
    }
  }
  if (rec.sound && count("sound")) {
    const i = indexNear(now, "sound");
    if (s === "whole") put("loud", rec.sound.peak[i] > 0 ? dB(rec.sound.peak[i] / loud()) : NaN, "sound");
    else if (!rec.sound.alone && !views.sound.quiet && cellsOn(s, i, "sound").length) put("loud", statsAt(s, i, "sound")?.max, "sound");
  }
  return out;
}
// Both values at a place of the heat picture.
function valuesAt(p) { const g = grid("heat"), f = onWall("heat"); return show(g.real(g.get(f)(Math.floor(p.v * g.h) * g.w + Math.floor(p.u * g.w)))) + also(p); }
// A layer as a grid of recorded numbers. Enhancing never touches these.
const grid = layer => layer === "sound"
  ? { w: D.COLS, h: D.ROWS, frames: rec.sound.maps, get: f => p => f[p], real: v => dB(v / loud()) }
  : { w: D.TW, h: D.TH, frames: rec.heat.frames, get: f => { const z = rec.zero; return z ? p => f[p] - z[p] : p => f[p]; }, real: v => rec.zero ? v * rec.heat.slope : celsius(v) };
let cache = new WeakMap();
// A shape keeps its place on the layer it was drawn on. The other layer measures the same place, as the alignment says.
const onto = (p, from, to) => !p || from === to || !rec.sound || !rec.heat ? p : A.across(p, related, to === "heat");
const store = s => { if (!cache.has(s)) cache.set(s, {}); return cache.get(s); };
const forget = () => { cache = new WeakMap(); lanes = null; dirty = true; }; // all of them: a place may ride on another one
const flatType = s => s.type === "point" || s.type === "line"; // these only ride along

// ---------- places that move ----------
// A box or circle with "follow" on is a platform: it stays on the thing inside it. Every place inside rides along.
// In Live a moment is a time of this device, as what is shown is forgotten after a while. In a recording it is its own time.
const isRide = s => !!s.follow && !flatType(s), paths = new Rides(all => { if (all) { cache = new WeakMap(); lanes = null; shown = ""; } dirty = true; });
const clock = () => rec.begun / 1000 + (Number.isFinite(rec.low) ? rec.low : Number.isFinite(rec.lead) ? rec.lead : 0) + rec.gone, moment = t => rec.live ? clock() + t : t;
const drawnAt = s => rec.live ? s.when ?? clock() + now : timeOf(clamp(s.from ?? 0, 0, count(s.layer) - 1), s.layer) ?? 0;
const layerAt = l => l === "heat" ? A.placing(leans() ? align : A.ASIS) : A.placing(tracks.sound?.place || A.ASIS);
const nowAt = s => ({ from: indexNear(now, s.layer), ...rec.live ? { when: clock() + now } : {} }); // drawn or changed now
const partsOfRide = p => p.fixes?.length ? p.fixes : [{ from: p.from, when: p.when, a: p.a, b: p.b, turn: p.turn }];
// What a platform can go by at moment t: the camera, then heat, and sound only when there is nothing else.
function guides(shape, layer, t) {
  const rim = A.outline({ ...shape, type: "box" }), wall = [0, 13, 26, 39].map(i => A.through(layer, rim[i].u - 0.5, (rim[i].v - 0.5) * 0.75) || [9, 9]), out = [];
  const add = (kind, source, w, h, at, more) => { const q = inPixels(wall, w, h, at); if (kind === "sound" || mostlyIn(q, w, h)) out.push({ kind, source, w, h, corners: q.map(([x, y]) => [(x + 0.5) / w, (y + 0.5) / h]), ...more }); };
  if (rec.live) {
    const shots = rec.recent || [], shot = shots.reduce((a, x) => !a || Math.abs(x.when - t) < Math.abs(a.when - t) ? x : a, null);
    if (shot && rec.camera) add("camera", "live", 1000, 1000 * rec.camera, A.pictureAt(null, rec.camera), { picture: () => ({ t: shot.when, picture: { jpeg: shot.b } }) });
  } else {
    const c = cameraAt(t);
    if (c) add("camera", c.s.id, 1000, 1000 * c.s.ratio, pictureMatrix(c.s), { picture: t => { const x = cameraAt(clamp(t, 0, rec.duration - 0.001)); if (x?.s.id !== c.s.id) return null; const own = T.inside(partsOf(x.s), clamp(t, 0, rec.duration - 0.001)); return { t: t - Math.max(0, own - x.s.shots[x.i]), picture: { jpeg: x.s.pictures[x.i].slice() } }; } });
  }
  if (rec.heat && count("heat")) add("heat", "heat", D.TW, D.TH, layerAt("heat"), { picture: t => { const i = indexNear(rec.live ? t - clock() : t, "heat"); return { t: moment(rec.heat.times[i]), picture: { f: rec.heat.frames[i].slice(), w: D.TW, h: D.TH } }; } });
  if (rec.sound && !rec.sound.alone && count("sound") && !out.length) {
    const map = i => ({ f: rec.sound.maps[i], clear: rec.sound.contrast[i] >= +$("quiet").value }), index = t => indexNear(rec.live ? t - clock() : t, "sound");
    add("sound", "sound", D.COLS, D.ROWS, layerAt("sound"), { map, index, at: t => map(index(t)), time: i => rec.sound.mapTime[i], count: () => count("sound") });
  }
  return out;
}
// The platform p with all its stretches. While it is being changed, or the pictures are being aligned, as it was before.
function rideOf(p) {
  const c = store(p); if (c.ride) return c.ride;
  rec.rides ??= new Map(); const was = rec.rides.get(p.slot);
  if (was && (aligning || p === grab?.s && !grab.still)) return c.ride = was;
  const layer = layerAt(p.layer), list = partsOfRide(p).map(f => ({ t: drawnAt({ ...f, layer: p.layer }), shape: { type: p.type, a: f.a, b: f.b, turn: f.turn || 0 }, jump: !!f.jump })).sort((a, b) => a.t - b.t);
  const parts = list.map((x, k) => {
    const until = list[k + 1]?.t ?? (rec.live ? Infinity : rec.duration), on = rec.live ? null : JSON.stringify([rec.name, x, until, layer.map(v => +v.toFixed(3)), align, rec.streams.heat?.shift, tracks, +$("quiet").value]);
    const key = rec.live ? `live ${p.slot} ${x.t} ${JSON.stringify([x.shape.a, x.shape.b])}` : on, j = paths.job(key, () => ({ t: x.t, until, live: !!rec.live, first: !k, tries: guides(x.shape, layer, x.t) }));
    j.over = k + 1 < list.length; (c.jobs ??= []).push([key, j]);
    const at = j.kind === "camera" ? rec.live ? A.pictureAt(null, j.h / j.w) : (v => v ? pictureMatrix(v) : null)(rec.streams[j.source]) : j.kind === "heat" ? layerAt("heat") : j.kind === "sound" ? layerAt("sound") : null;
    return { ...x, ahead: j.ahead, back: j.back, wall: at ? wallMoves(j.w, j.h, at) : () => ONE };
  });
  const r = c.ride = new Ride(parts, layer); r.by = c.jobs.at(-1)[1]; rec.rides.set(p.slot, r);
  return r;
}
// Paths that nobody needs any more are stopped. Once after every change.
let swept = null;
function sweep() {
  if (swept === cache || grab || aligning || rec.loading) return;
  swept = cache; paths.sweep(new Set(shapes.filter(isRide).flatMap(p => { rideOf(p); return (store(p).jobs || []).map(x => x[0]); })));
}
const sizeOn = s => { const m = layerAt(s.layer); return Math.abs((s.a.u - s.b.u) * (s.a.v - s.b.v)) * (m[0] ** 2 + m[3] ** 2); };
// The platform that s rides on: the smallest one that was around it when it was drawn.
function carrier(s) {
  const c = store(s); if (c.on !== undefined) return c.on;
  if (isRide(s) || !shapes.some(isRide)) return c.on = null;
  const t = drawnAt(s), layer = layerAt(s.layer), all = shapes.filter(p => isRide(p) && p !== s).map(p => ({ p, r: rideOf(p) })), on = all.filter(({ p, r }) => (flatType(s) || sizeOn(s) < sizeOn(p)) && r.holds(s, layer, t)).sort((a, b) => sizeOn(a.p) - sizeOn(b.p))[0] || null;
  if (!rec.live || all.every(({ r }) => r.shape(t).known)) c.on = on;
  return on;
}
const moves = s => isRide(s) || !!carrier(s);
// The shape at second t of what is shown. seen false: nobody knows where it is, known false: not yet.
function shapeThen(s, t) {
  if (s === grab?.s && !grab.still) return s;
  if (isRide(s)) return { ...s, ...rideOf(s).shape(moment(t)), type: s.type };
  const on = carrier(s);
  return on ? on.r.carry(s, layerAt(s.layer), drawnAt(s), moment(t)) : s;
}
const shapeAt = (s, i) => shapeThen(s, timeOf(i, s.layer));
const lostNow = s => { if (!moves(s)) return ""; const q = shapeThen(s, now); return q.seen !== false ? "" : q.known || rec.live ? "not seen" : "finding its path"; };
// From Live to the file it became: the moments count from its start. What was drawn before that starts where it was then.
function landed(list) {
  const start = clock() - rec.gone - (rec.before || 0), end = clock() + now;
  return list.map(({ when, fixes, ...s }) => {
    const own = { ...s, ...(when === undefined ? {} : { when }), ...(fixes ? { fixes } : {}) }, first = fixes?.length ? Math.min(...fixes.map(f => f.when)) : when;
    if (first === undefined) return s;
    const src = shapes.find(x => x.slot === s.slot) || own; let t = Math.max(first, start), q = src;
    if (t > first && moves(src)) { do { q = shapeThen(src, t - clock()); if (q.seen) break; t += 0.1; } while (t < end); if (!q.seen) { t = Math.max(first, start); q = src; } }
    const then = { a: q.a, b: q.b, turn: q.turn || 0, t: t - start };
    return { ...s, ...then, ...(fixes ? { fixes: [then, ...fixes.filter(f => f.when > t + 0.05).map(({ when, from, ...f }) => ({ ...f, t: when - start }))] } : {}) };
  });
}
const settledTimes = s => { const at = ({ t, ...x }) => Number.isFinite(t) ? { ...x, from: indexNear(t, s.layer) } : { ...x }; return { ...at(s), ...(s.fixes ? { fixes: s.fixes.map(at) } : {}) }; };

// The cells under a shape on a layer, at frame i of that layer.
function cellsOn(s, i, layer = rec.kind) {
  const { w, h } = grid(layer), on = moves(s), q = on ? shapeThen(s, timeOf(i, layer)) : s;
  if (q.seen === false) return [];
  if (layer === s.layer) return A.cells(q, w, h);
  if (on) return A.cellsOver(q, w, h, related, layer === "heat");
  return (store(s).over ??= {})[layer] ??= A.cellsOver(s, w, h, related, layer === "heat");
}
function statsAt(s, i, layer = rec.kind) {
  const g = grid(layer), f = g.frames[i];
  if (!f) return null;
  const r = A.stats(cellsOn(s, i, layer), g.get(f)), spot = p => p < 0 ? null : { u: (p % g.w + 0.5) / g.w, v: (Math.floor(p / g.w) + 0.5) / g.h };
  return { min: g.real(r.min), max: g.real(r.max), avg: g.real(r.avg), atMin: spot(r.atMin), atMax: spot(r.atMax) };
}
// Lowest, highest and average of every frame, kept and only added to while live.
function series(s, layer = rec.kind) {
  const c = (store(s).values ??= {})[layer] ??= { max: [], min: [], avg: [] }, g = grid(layer);
  const fixed = moves(s) ? null : cellsOn(s, 0, layer);
  for (let i = c.max.length; i < g.frames.length; i++) {
    if (rec.live && !fixed && shapeThen(s, timeOf(i, layer)).known === false) break; // its place is known a moment later
    const r = A.stats(fixed || cellsOn(s, i, layer), g.get(g.frames[i]));
    c.max.push(r.max); c.min.push(r.min); c.avg.push(r.avg);
  }
  return c;
}
// The one value of a place for graphs and the time line.
const stat = (s, layer = rec.kind) => s.type === "point" || layer === "sound" ? "max" : P.main(s.marks);
const colourOf = s => SERIES[s.slot];

// ---------- marks: drawn over the scene, in pictures and in videos ----------
// k: size of text and lines, 1 on the screen.
function drawMarks(g, k = 1, edit = false) {
  const { sound, heat } = views, { look } = stage, seen = { heat: stage.shown("heat"), sound: stage.shown("sound") }, taken = [], tight = edit && small() && !film.on; // on a phone the labels keep clear of the scales at both sides
  const from = tight && !$("freq").hidden ? 74 : 4 * k, to = stage.w - (!tight ? 4 * k : blended() ? 142 : $("scale").hidden ? 4 : 74), roof = edit ? stage.free.top - 10 : 4 * k;
  g.save();
  g.font = `600 ${14 * k}px ${FAMILY}`; g.textBaseline = "middle"; g.lineJoin = "round"; g.textAlign = "left";
  if (aligning && edit) { drawFrame(g, k); g.restore(); return; }
  const double = twin?.doubled; // both lie on each other: a place has both values, and what only one of them shows is left out
  const tiny = edit && (twin || follows) && stage.h < 280; // two small pictures: only the places that are measured have a label
  const later = [], label = (...l) => { if (!tiny || l[3]) later.push(l); }, draw = (x, y, text, colour, soft) => { // text goes over everything else
    const w = g.measureText(text).width + (colour ? 22 : 16) * k, h = 25 * k;
    let left = clamp(x + (soft ? 0 : 14 * k), soft ? 4 * k : from, Math.max(soft ? 4 * k : from, (soft ? stage.w - 4 * k : to) - w)), top = soft ? y : y - 34 * k;
    if (!soft && top < roof && y > roof - 12 * k) top = Math.max(roof, y + 14 * k); // no room above: under the mark, not behind the buttons
    for (let turn = 0; turn < 8 && !soft; turn++) { const hit = taken.find(t => left < t[0] + t[2] && left + w > t[0] && top < t[1] + t[3] && top + h > t[1]); if (!hit) break; top = hit[1] + hit[3] + 3 * k; }
    if (!soft) taken.push([left, top, w, h]);
    if (READ === "tag" || soft) {
      g.fillStyle = `rgba(6,9,12,${soft ? 0.5 : 0.82})`; g.beginPath(); g.roundRect(left, top, w, h, 5 * k); g.fill();
      if (colour) { g.fillStyle = colour; g.fillRect(left, top, 4 * k, h); }
    } else {
      if (READ === "lead") for (const [c, wide] of [["rgba(0,0,0,.7)", 4], [colour || "#fff", 1.5]]) { g.strokeStyle = c; g.lineWidth = wide * k; g.beginPath(); g.moveTo(x, y); g.lineTo(left, top + h); g.lineTo(left + w, top + h); g.stroke(); }
      g.strokeStyle = "rgba(0,0,0,.8)"; g.lineWidth = 4 * k; g.strokeText(text, left + 8 * k, top + h / 2 + k);
    }
    g.fillStyle = soft ? DIM : PALE; g.fillText(text, left + (colour && READ === "tag" ? 12 : 8) * k, top + h / 2 + k);
  };
  const ring = (p, r, colour = "#fff", dot = false) => {
    for (const [c, w] of [["rgba(0,0,0,.75)", 5], [colour, 2]]) { g.strokeStyle = c; g.lineWidth = w * k; g.beginPath(); g.arc(p.x, p.y, r * k, 0, 7); g.stroke(); }
    if (dot) { g.fillStyle = colour; g.beginPath(); g.arc(p.x, p.y, 3.5 * k, 0, 7); g.fill(); }
  };
  const down = fromTop(); // the pictures are only an edge: no marks on them
  if (!down) {
  if (!double && blended() && whole.loud) {
    const m = sound.quiet ? null : views.mix, p = stage.onScreen(m?.u ?? 0.04, m?.v ?? 0.05, "heat");
    if (!p.behind && sound.quiet && !rec.sound.alone) label(p.x - 14 * k, p.y + 34 * k, "No clear sound now"); else if (!p.behind && m?.c > 0.25) { ring(p, 13); label(p.x, p.y, `${recipe().duo ? "Warm and loud" : "Strongest"}, ${valuesAt(m)}`); }
  }
  if (!double && !blended() && whole.loud && rec.sound && seen.sound > 0.05) sound.list.slice(0, rec.kind === "sound" ? 4 : 1).forEach((p, i) => {
    const at = stage.onScreen((p.c + 0.5) / D.COLS, (p.r + 0.5) / D.ROWS, "sound");
    if (at.behind) return;
    ring(at, i ? 8 : 13); label(at.x, at.y, i ? p.v > sound.list[0].v * 0.89 ? "As loud" : `${dB(sound.list[0].v / p.v).toFixed(0)} dB quieter` : `Loudest${$("average").value === "hold" ? " so far" : ""}, ${sound.contrast.toFixed(0)} dB above the rest`);
  });
  if (!double && !blended() && heat && rec.heat && seen.heat > 0.05) for (const [m, n] of soFar() ? [soFar() === "max" ? [heat.hot, "Hottest so far,"] : [heat.cold, "Coldest so far,"]] : [whole.hot && [heat.hot, "Hot"], whole.cold && [heat.cold, "Cold"]].filter(Boolean)) {
    if (stage.layers.heat.mask.image.data[Math.floor(m.v * D.TH) * D.TW + Math.floor(m.u * D.TW)] < 128) continue; // filtered out
    const at = stage.onScreen(m.u, m.v, "heat");
    if (!at.behind) { ring(at, 8); label(at.x, at.y, `${n} ${rec.zero && m.c > 0 ? "+" : ""}${m.c.toFixed(1)} °C`); }
  }
  const i = indexNear(now);
  if (seen[rec.kind] > 0.05) for (const s of shapes) {
    const v = statsAt(s, i);
    if (!v) continue;
    const q = shapeThen(s, now), { a, b } = q, c = store(s), on = s === selected && edit, lost = lostNow(s);
    const at = (x, y) => { const p = { u: clamp(x, 0, 0.9999), v: clamp(y, 0, 0.9999) }, q = onto(p, s.layer, rec.kind); return q ? stage.onScreen(q.u, q.v, rec.kind) : stage.onScreen(p.u, p.v, s.layer); }; // beside the layer in front it lies on its own
    const line = A.outline(q).map(p => at(p.u, p.v));
    c.line = line; c.ends = s.type === "point" ? [line[0]] : s.type === "ellipse" ? [line[30], line[6]] : s.type === "box" ? [line[0], line[26]] : [line[0], line.at(-1)]; // on the circle itself
    if (line.some(p => p.behind)) continue;
    if (lost) g.setLineDash([7 * k, 6 * k]);
    if (s.type === "point") ring(line[0], on ? 9 : 7, colourOf(s), !lost);
    else {
      for (const [w, ink] of [[on ? 6.5 : 5, "rgba(0,0,0,.7)"], [on ? 3.5 : 2, colourOf(s)]]) { g.strokeStyle = ink; g.lineWidth = w * k; g.beginPath(); for (const p of line) g.lineTo(p.x, p.y); g.stroke(); }
      g.setLineDash([]);
      for (const [m, up] of rec.kind === "sound" ? [[s.marks.loud && v.atMax, 1]] : [[s.marks.hot && v.atMax, 1], [s.marks.cold && v.atMin, -1]]) if (m && !double) { const p = stage.onScreen(m.u, m.v, rec.kind); g.fillStyle = "#fff"; g.strokeStyle = "#000"; g.lineWidth = 1.5 * k; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - 5 * k, p.y - 9 * k * up); g.lineTo(p.x + 5 * k, p.y - 9 * k * up); g.closePath(); g.stroke(); g.fill(); }
      if (on) for (const p of c.ends) { g.fillStyle = "#fff"; g.strokeStyle = colourOf(s); g.lineWidth = 3 * k; g.beginPath(); g.arc(p.x, p.y, 6.5 * k, 0, 7); g.fill(); g.stroke(); }
    }
    g.setLineDash([]);
    const top = line.reduce((m, p) => p.y < m.y ? p : m);
    const point = s.type === "point", { loud: heard, ...warm } = valuesOf(s), inside = cellsOn(s, i).length;
    const told = lost || double && against(measured(s, rec.kind), twin.other.measured(shapes.indexOf(s), rec.kind), unit()) || P.told(s.marks, { ...rec.kind === "heat" || point ? warm : {}, ...rec.kind === "sound" || rec.both || point ? { loud: heard } : {} }, { point })
      || (!inside ? `outside the ${rec.kind} picture` : rec.kind === "sound" && s.marks.loud && !heard ? "no clear sound" : "");
    label(top.x, top.y, told ? `${s.name}  ${told}` : s.name, colourOf(s));
  }
  const mic = micAt && rec.sound?.alone && !double && look[micAt.layer] > 0.05 && stage.onScreen(micAt.u, micAt.v, micAt.layer);
  if (mic && !mic.behind) { // a microphone, standing where it stood
    g.lineCap = "round";
    for (const [c, w] of [["rgba(0,0,0,.75)", 5], ["#fff", 2]]) { g.strokeStyle = c; g.lineWidth = w * k; g.beginPath(); g.roundRect(mic.x - 4 * k, mic.y - 14 * k, 8 * k, 13 * k, 4 * k); g.moveTo(mic.x + 7.5 * k, mic.y - 6 * k); g.arc(mic.x, mic.y - 6 * k, 7.5 * k, 0, Math.PI); g.moveTo(mic.x, mic.y + 1.5 * k); g.lineTo(mic.x, mic.y + 6 * k); g.stroke(); }
    label(mic.x, mic.y - 8 * k, `Microphone  ${micLevel()}`, PALE);
  }
  if (finding() && finds) finds.list.forEach((f, n) => { // numbered rings, one half for each sense
    const p = look[f.layer] > 0.05 && stage.onScreen(f.u, f.v, f.layer), r = 15 * k;
    if (!p || p.behind) return;
    g.strokeStyle = "rgba(0,0,0,.75)"; g.lineWidth = 8 * k; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.stroke();
    FOUND[f.kind][1].forEach((c, s) => { g.strokeStyle = c; g.lineWidth = 4 * k; g.beginPath(); g.arc(p.x, p.y, r, Math.PI * (s + 0.5), Math.PI * (s + 1.5)); g.stroke(); });
    g.textAlign = "center"; g.lineWidth = 4 * k; g.strokeStyle = "rgba(0,0,0,.8)"; g.strokeText(n + 1, p.x, p.y + k); g.fillStyle = "#fff"; g.fillText(n + 1, p.x, p.y + k); g.textAlign = "left";
  });
  if (!double && rec.heat && seen.heat > 0.05 && stood().some(([a, b]) => now >= a && now <= b + 0.4)) { const p = stage.onScreen(0.04, 0.05, "heat"); if (!p.behind) label(p.x - 14 * k, p.y + 34 * k, "Heat picture stands still"); }
  for (const l of later) draw(...l);
  }
  if (stage.raise > 0.6 && look.floor > 0.05) {
    g.font = `${13 * k}px ${FAMILY}`;
    const axis = (p, text) => { if (!p.behind) draw(p.x, p.y, text, null, true); };
    if (rec.kind === "sound" && now > 2.5) for (const n of [0, 25, 50, 75, 100]) axis(stage.floorOnScreen(n / 100, 0.7), n === 100 ? `${Math.round(pitchEnd() / 1000)} kHz` : String(Math.round(n * pitchEnd() / 1e5)));
    if (stage.w / k > 700 || down) for (const n of down ? [0, 2, 4, 6] : [2, 4]) if (now >= n) axis(stage.floorOnScreen(tight ? 0.8 : 1.02, n / SPAN), n ? `${n} s ago` : "now");
  }
  g.restore();
}

// ---------- what stands out ----------
const FOUND = { sound: ["Sound", ["#4db2ff", "#4db2ff"]], warm: ["Warm", ["#ff9a3c", "#ff9a3c"]], cold: ["Cold", ["#d7e6f2", "#d7e6f2"]], "sound warm": ["Sound and warm", ["#4db2ff", "#ff9a3c"]], "sound cold": ["Sound and cold", ["#4db2ff", "#d7e6f2"]] };
let finds = null; // { key, list }, shown while the list is open
let findWhat = "all", findFrom = 0, base = null; // findWhat: a key of LOOK. findFrom: the changes count from this second on. base: the places found, for all the choices
const sorted = (by, keep) => list => list.filter(keep).sort((a, b) => by(b) - by(a)), sounds = f => f.layer === "sound";
// What the list can show: its places, and what it says when there are none. changes: these look at how heat changes after a moment.
const LOOK = {
  all: { pick: list => list, none: "Nothing stays in one place long enough, or differs by 2 °C or more. Surfaces over a quarter of the picture are not listed." },
  both: { needs: ["sound", "heat"], pick: sorted(f => f.contrast, f => f.kind === "sound warm"), none: "No sound comes from a place that is 2 °C or more warmer than most of the picture." },
  loud: { needs: ["sound"], pick: sorted(f => f.contrast, sounds), none: "No sound stays in one place long enough." },
  long: { needs: ["sound"], pick: sorted(f => f.seconds, sounds), none: "No sound stays in one place long enough." },
  beat: { needs: ["sound"], pick: sorted(f => f.contrast, f => f.beat), none: "No sound here repeats in a steady rhythm." },
  hot: { needs: ["heat"], pick: sorted(f => f.heat.value, f => f.heat?.diff >= LEAST), none: "No place stays 2 °C or more warmer than most of the picture." },
  cold: { needs: ["heat"], pick: sorted(f => -f.heat.value, f => f.heat?.diff <= -LEAST), none: "No place stays 2 °C or more colder than most of the picture." },
  first: { needs: ["heat"], changes: () => warmedFirst(rec.heat, findFrom), none: "Nothing warmed by 2 °C or more after this moment." },
  rise: { needs: ["heat"], changes: () => fastest(rec.heat, findFrom, 1), none: "Nothing warmed by 1 °C or more within a second after this moment." },
  fall: { needs: ["heat"], changes: () => fastest(rec.heat, findFrom, -1), none: "Nothing cooled by 1 °C or more within a second after this moment." },
};
const finding = () => !$("p-find").hidden && !!rec && !rec.live;
// The same words in the list and in the report. In a list of changes the first line is the title.
function describe(f, n, list, what = "all", passing = false) {
  const h = f.heat, lines = [], early = what === "first";
  if (f.rate) lines.push(`${f.rate.toFixed(1)} °C ${f.kind === "warm" ? "warmer" : "colder"} in one second`, `From ${f.was.toFixed(1)} to ${f.is.toFixed(1)} °C, at ${f.t.toFixed(1)} s`);
  if (early) lines.push(n ? `${(f.after - list[0].after).toFixed(1)} s later` : `First, after ${f.after.toFixed(1)} s`, `Rose by up to ${f.rise.toFixed(1)} °C`);
  if (f.layer === "sound") lines.push(`Heard for ${f.seconds.toFixed(1)} s, up to ${f.contrast.toFixed(0)} dB above the rest${f.tone ? `, strongest at ${(f.tone / 1000).toFixed(1)} kHz` : ""}`);
  if (f.beat) lines.push(`Around then the sound repeats ${f.beat.rate.toFixed(f.beat.rate < 20 ? 1 : 0)} times a second`);
  if (h && h.diff !== null) lines.push(`Mostly ${h.value.toFixed(1)} °C, ${Math.abs(h.diff).toFixed(1)} °C ${h.diff < 0 ? "below" : "above"} most of the picture`);
  const doubts = [f.passed && !passing && (f.kind === "warm" ? "It cooled again, so something may just have passed by." : "It had only warmed for a while, so something may just have left."), early && n && f.after - list[n - 1].after < 0.5 && "Too close to the one before to tell which was first.", f.area > 0.25 && `Covers ${Math.round(f.area * 100)} % of the picture, so the camera may have moved.`, f.layer === "sound" && f.seconds < 1 && "Heard only briefly.", f.loudest < 0.5 && "Mostly beside a louder one, so it can be an echo.", rec.heat && f.seen === false && "Outside the heat picture.", h?.stood > 0.5 && "The heat picture stood still then.", h && h.diff !== null && Math.abs(h.diff) < LEAST && "Too small a difference in heat to tell."].filter(Boolean);
  return { lines, doubts };
}
function lookAround() {
  const has = { sound: !!rec.sound, heat: !!rec.heat?.frames.length }, can = k => (LOOK[k].needs || []).every(x => has[x]);
  if (!can(findWhat)) findWhat = "all";
  const quiet = +$("quiet").value, { changes, pick, none } = LOOK[findWhat], places = JSON.stringify([rec.name, related, quiet, rec.heat?.times[0]]), key = JSON.stringify([places, findWhat, !!changes && findFrom]);
  for (const b of document.querySelectorAll("[data-find]")) { b.ariaPressed = b.dataset.find === findWhat; b.disabled = !can(b.dataset.find); }
  off("find-from", !changes); $("find-since").textContent = `${findFrom.toFixed(1)} s`;
  if (!changes && base?.key !== places) {
    base = { key: places, list: findAll({ sound: rec.sound, heat: rec.heat, align: related, quiet }) };
    for (const f of base.list) if (f.layer === "sound") { // its strongest tone in the chosen band, when it was loudest
      const { aimed, fs } = rec.sound, v = spectrum(aimed.subarray(Math.max(0, Math.floor((f.t - 0.06) * fs)), Math.floor((f.t + 0.06) * fs)), 0, Infinity);
      if (v) { const k = fs / 2 / (v.length - 1); let top = Math.ceil(band[0] / k); for (let i = top; i <= band[1] / k; i++) if (v[i] > v[top]) top = i; f.tone = top * k; }
      const { mic } = rec.sound, from = clamp(f.t - 1.05, 0, Math.max(0, rec.duration - 2.1)); // two seconds around it
      f.beat = rhythm(mic.subarray(Math.floor(from * fs), Math.floor((from + 2.1) * fs)), fs, ...band);
    }
  }
  if (finds?.key !== key) finds = { key, list: changes ? changes() : pick(base.list) };
  const passing = !!changes && finds.list.length > 1 && finds.list.every(f => f.passed);
  $("found").replaceChildren(...finds.list.map((f, n) => {
    const b = document.createElement("button"), mark = document.createElement("i"), [name, [c, d]] = FOUND[f.kind], line = (text, cls = "") => { const e = document.createElement(cls === "name" ? "strong" : "span"); e.textContent = text; if (cls) e.className = cls; return e; };
    b.className = "find"; mark.textContent = n + 1; mark.style.background = `linear-gradient(90deg, ${c} 50%, ${d} 50%)`;
    const { lines: told, doubts } = describe(f, n, finds.list, findWhat, passing), lines = [line(changes ? told.shift() : name, "name"), ...told.map(t => line(t))];
    if (doubts.length) lines.push(line(doubts.join(" "), "doubt"));
    b.append(mark, ...lines);
    b.onclick = () => { play(false); selected = null; seek(f.t); stage.go("front", true); stage.zoomTo(f.u, f.v, f.layer, 0.5); markView(""); dirty = true; };
    return b;
  }));
  if (passing) { const p = document.createElement("span"); p.className = "doubt"; p.textContent = "All of these went back again, so something probably just moved through the picture."; $("found").prepend(p); }
  if (!finds.list.length) $("found").textContent = none;
}
document.querySelectorAll("[data-find]").forEach(b => { b.onclick = () => { if (!LOOK[findWhat].changes) findFrom = 0; findWhat = b.dataset.find; lookAround(); dirty = true; }; });
$("find-now").onclick = () => { findFrom = now; lookAround(); dirty = true; };

// ---------- drawing and moving shapes by hand ----------
const here = e => { const r = $("view").getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
function hit(q, near) {
  if (fromTop()) return; // the shapes are not seen
  const list = shapes.toReversed();
  for (const s of list.includes(selected) ? [selected, ...list] : list) {
    const c = cache.get(s);
    if (!c?.line) continue;
    if (s === selected && s.type !== "point") { const e = c.ends.findIndex(p => Math.hypot(p.x - q.x, p.y - q.y) < near + 4); if (e >= 0) return { s, part: "ab"[e] }; }
    for (let i = 0; i < c.line.length; i++) {
      const p = c.line[i], o = c.line[i + 1] || p, dx = o.x - p.x, dy = o.y - p.y, t = clamp(((q.x - p.x) * dx + (q.y - p.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      if (Math.hypot(p.x + dx * t - q.x, p.y + dy * t - q.y) < near) return { s, part: "all" };
    }
  }
  return null;
}
// The corner of a true circle, as large as the pointer asks for: a layer is 4 wide and 3 high.
function round(from, to) {
  const du = to.u - from.u, dv = to.v - from.v, su = du < 0 ? -1 : 1, sv = dv < 0 ? -1 : 1;
  const size = Math.min(Math.max(Math.abs(du) * 4, Math.abs(dv) * 3), (su > 0 ? 0.999 - from.u : from.u) * 4, (sv > 0 ? 0.999 - from.v : from.v) * 3);
  return { u: from.u + su * size / 4, v: from.v + sv * size / 3 };
}
const SLOTS = [1, 2, 3, 4, 5, 6, 7], NAMES = { point: "Point", line: "Line", box: "Box", ellipse: "Circle" };
let newest = null;
// A place on the screen, on the picture in front or, beside it, on the other one. A shape can stand anywhere on either.
const other = layer => layer === "heat" ? "sound" : "heat";
function reached(q) {
  for (const layer of couple() ? [rec.kind, other(rec.kind)] : [rec.kind]) { const p = stage.pick(q.x, q.y, layer === rec.kind ? undefined : layer); if (p) return { ...p, layer }; }
  return null;
}
// The same place in the numbers of one layer, or null where that layer does not reach.
const placeOn = (q, layer) => onto(stage.pick(q.x, q.y), rec.kind, layer) ?? (couple() ? stage.pick(q.x, q.y, layer) : null);
// Pulled out of the picture it was drawn on: from now on it lies on the other one.
function rehome(s, to) {
  const go = A.bridge(related, to === "heat", true), a = go(s.a.u, s.a.v), b = go(s.b.u, s.b.v);
  if (!a || !b) return false;
  Object.assign(s, { a, b, layer: to }); cache.delete(s);
  if (grab?.p) grab.p = go(grab.p.u, grab.p.v);
  return true;
}
function addShape(type, { layer = rec.kind, ...a }) {
  const free = SLOTS.find(n => !shapes.some(s => s.slot === n));
  if (!free) { say("Seven shapes is the most. Delete one first."); return null; }
  const s = { type, a: { ...a }, b: { ...a }, layer, name: `${NAMES[type]} ${++made}`, slot: free, ...nowAt({ layer }), marks: { ...P.MARKS }, alarm: { ...P.NONE }, follow: false };
  shapes.push(s); selected = seenAs = s; newest = { s, t: performance.now() }; lanes = null; dirty = true;
  return s;
}
function removeShape(s) { if (!shapes.includes(s)) return; letGo(s); shapes.splice(shapes.indexOf(s), 1); if (selected === s) selected = null; if (opened === s) opened = null; forget(s); syncAlarm(); keep(); }
function pickTool(t) {
  if (t && film.on) return;
  if (t && small()) pop(null);
  tool = tool === t ? null : t;
  if (tool && fromTop()) view("3d"); // there must be a picture to draw on
  document.querySelectorAll("[data-tool]").forEach(b => { b.ariaPressed = b.dataset.tool === tool; });
  $("view").classList.toggle("drawing", !!tool);
  if (tool && small()) say(tool === "point" || tool === "mic" ? "Tap a place" : "Drag to draw"); // the menu with the chosen tool is closed there
}
// Where a moving place is now is where it is, so that it can be changed by hand.
function settle(s) {
  const on = moves(s), q = on ? shapeThen(s, now) : s, seen = q.seen !== false, a = { ...q.a }, b = { ...q.b }, turn = q.turn || 0;
  if (on) { Object.assign(s, { a, b }); if (turn) s.turn = turn; else delete s.turn; }
  Object.assign(s, nowAt(s)); return { a, b, seen };
}
// What rides on p stays where it is now.
function letGo(p) { if (isRide(p)) for (const s of shapes.filter(s => carrier(s)?.p === p)) settle(s); }
// The frame of a platform was changed by hand: this counts from now on. Put on another place, what is inside goes with it.
function putRight(p, was) {
  const now = drawnAt(p), mid = x => [(x.a.u + x.b.u) / 2, (x.a.v + x.b.v) / 2], [m, n] = [mid(was), mid(p)], far = Math.abs(m[0] - n[0]) > Math.abs(was.a.u - was.b.u) / 2 || Math.abs(m[1] - n[1]) > Math.abs(was.a.v - was.b.v) / 2;
  const fix = { ...nowAt(p), a: { ...p.a }, b: { ...p.b }, ...(p.turn ? { turn: p.turn } : {}), jump: !was.seen || far };
  p.fixes = [...(was.fixes || []).filter(f => Math.abs(drawnAt({ ...f, layer: p.layer }) - now) > 0.05), fix];
}

let down = null, grab = null;
$("view").addEventListener("pointerdown", e => {
  if (grab) return; // a second finger
  down = e.isPrimary && !e.button && !covered() ? [e.clientX, e.clientY, performance.now(), !!selected] : null; dirty = true; // a tap that closes a menu does nothing else
  if (!rec || !count() || aligning || busy || !e.isPrimary || e.button) return;
  if (film.on) { film.play(false); return; }
  const q = here(e), p = reached(q);
  if (tool === "mic") { down = null; if (p) { micAt = { u: p.u, v: p.v, layer: p.layer }; pickTool(null); listed = ""; keep(); } else say("Nothing was measured here."); return; }
  if (tool) { const s = p && addShape(tool, p); if (s) grab = { s, part: "b", p: { u: p.u, v: p.v }, fresh: true }; else if (!p) say(`Nothing was measured here.`); }
  else { const h = hit(q, e.pointerType === "touch" ? 20 : 9); if (h) { selected = h.s; grab = { ...h, p: placeOn(q, h.s.layer), at: q, still: true }; } }
  if (grab || tool) stage.controls.enabled = false;
  if (grab) { grab.id = e.pointerId; $("stage").setPointerCapture(e.pointerId); }
}, true);
$("view").addEventListener("pointermove", e => {
  dirty = true;
  if (grab) {
    if (e.pointerId !== grab.id) return;
    const q = here(e), { s } = grab; let p = placeOn(q, s.layer);
    $("tip").hidden = true;
    if (grab.still) { if (Math.hypot(q.x - grab.at.x, q.y - grab.at.y) < 4) return; { const fixes = isRide(s) && partsOfRide(s); if (fixes) rideOf(s); grab.was = { ...settle(s), fixes }; } grab.still = false; cache.delete(s); } // a click changes nothing
    if (!p && couple() && !isRide(s)) { const to = other(s.layer), there = placeOn(q, to); if (there && rehome(s, to)) p = there; }
    if (!p) return;
    if (s.type === "point") { s.a = { ...p }; s.b = { ...p }; }
    else if (grab.part !== "all") {
      const far = grab.part === "a" ? "b" : "a", o = s.turn ? A.outline({ ...s, type: "box" })[far === "b" ? 26 : 0] : s[far], on = s.type === "ellipse" && !grab.fresh ? 0.5 + Math.SQRT1_2 / 2 : 1; // the handle of a circle lies on it, its corner further out
      const q = p && on < 1 ? { u: clamp(o.u + (p.u - o.u) / on, 0, 1), v: clamp(o.v + (p.v - o.v) / on, 0, 1) } : p;
      [s[far], s[grab.part]] = A.pulled(o, q, s.turn, s.type === "ellipse" && (grab.fresh || !e.shiftKey) ? round : undefined);
    }
    else if (grab.p) {
      const us = [s.a.u, s.b.u], vs = [s.a.v, s.b.v];
      Object.assign(s, A.moved(s, [clamp(p.u - grab.p.u, -Math.min(...us), 1 - Math.max(...us)), clamp(p.v - grab.p.v, -Math.min(...vs), 1 - Math.max(...vs))]));
    }
    grab.p = p;
    cache.delete(s);
    return;
  }
  if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) markView(""); // turned by hand
  if (!rec || e.buttons || e.pointerType === "touch") { $("tip").hidden = true; return; }
  const q = here(e), p = stage.pick(q.x, q.y);
  if (!p && rec.both && !aligning && count()) { // beside heat there is still sound
    const s = stage.pick(q.x, q.y, "sound"), g = grid("sound");
    if (s && !views.sound.quiet) { tip(e, show(g.real(g.get(onWall("sound"))(Math.floor(s.v * g.h) * g.w + Math.floor(s.u * g.w))), "sound")); return; }
  }
  if (!p || aligning || (rec.kind === "sound" && views.sound.quiet) || !count()) { $("tip").hidden = true; return; }
  const g = grid(rec.kind);
  tip(e, show(g.real(g.get(onWall(rec.kind))(Math.floor(p.v * g.h) * g.w + Math.floor(p.u * g.w)))) + also(p) + (blended() ? `, mix ${Math.round(stage.layers.mix.values[Math.floor(p.v * D.TH) * D.TW + Math.floor(p.u * D.TW)] * 100)} %` : ""));
});
$("view").addEventListener("pointerup", e => {
  if (!rec || !count() || grab || tool || aligning || film.on || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6 || performance.now() - down[2] > 500) return;
  if (down[3]) { selected = null; dirty = true; return; }
  const p = reached(here(e));
  if (p && addShape("point", p)) keep();
});
for (const n of ["pointerup", "pointercancel"]) addEventListener(n, e => {
  if (grab && e.pointerId !== grab.id) return;
  down = null;
  if (grab) {
    const { s, fresh, still } = grab;
    if (still) { grab = null; stage.controls.enabled = true; dirty = true; if (!$("p-measure").hidden && opened !== s) openPlace(s); return; } // a click on it shows it in the panel
    if (fresh && s.type !== "point" && Math.hypot(s.a.u - s.b.u, s.a.v - s.b.v) < 0.02) { const u = clamp(s.a.u, 0.1, 0.89), v = clamp(s.a.v, 0.134, 0.865); s.a = { u: u - 0.1, v: v - 0.1333 }; s.b = { u: u + 0.1, v: v + 0.1333 }; } // only a tap
    Object.assign(s, nowAt(s)); if (isRide(s) && grab.was) putRight(s, grab.was);
    if (fresh) { say(""); if (!e.shiftKey) pickTool(null); }
    grab = null;
    forget(s); syncAlarm(); keep();
  }
  if (!gripped) stage.controls.enabled = true;
});
$("view").addEventListener("pointerleave", () => { $("tip").hidden = true; });
$("view").addEventListener("dblclick", e => {
  const p = rec && reached(here(e));
  if (!p) return;
  if (newest && performance.now() - newest.t < 900 && shapes.includes(newest.s)) { made--; removeShape(newest.s); } // the first tap of the two
  stage.zoomTo(p.u, p.v, p.layer); markView(""); dirty = true;
});

menuOn($("view"), (x, y, e) => {
  if (!rec || !count() || aligning || busy || tool) return [];
  if (film.on) return [["keyframe", film.data.keys.includes(film.sel) ? "Another keyframe after this one" : "Add keyframe from this view", () => { film.add(); film.refresh(); }, false, "Keyframe"], ["caption", "Add caption", () => film.caption(), false, "Caption"]];
  const q = here({ clientX: x, clientY: y }), p = reached(q), s = hit(q, e.pointerType === "touch" ? 20 : 9)?.s, make = type => () => { const n = addShape(type, p); if (n && type !== "point") { n.a = { u: clamp(p.u - 0.08, 0, 0.84), v: clamp(p.v - 0.107, 0, 0.78) }; n.b = { u: n.a.u + 0.16, v: n.a.v + 0.213 }; if (type === "line") n.a.v = n.b.v = p.v; } keep(); };
  if (s) { selected = s; dirty = true; return [["find", `Closer to ${s.name}`, () => closeUp(), false, "Closer"], ["measure", `Open ${s.name}`, () => openPlace(s), false, "Open"], ["alarm", `Alarm for ${s.name}`, () => openPlace(s, true), false, "Alarm"], "-", ["trash", `Delete ${s.name}`, () => removeShape(s), false, "Delete"]]; }
  return [...(p ? [["point", "Measure here", make("point"), false, "Point"], ["line", "Line here", make("line"), false, "Line"], ["box", "Box here", make("box"), false, "Box"], ["ellipse", "Circle here", make("ellipse"), false, "Circle"], ["find", "Go closer here", () => { stage.zoomTo(p.u, p.v, p.layer); markView(""); dirty = true; }, false, "Closer"], "-"] : []), ["whole", "Whole picture from the front", () => view("front"), false, "Whole"], ...(rec.live ? [] : momentMenu().slice(1))];
});

// The bar for the selected place: its name, more about it, and away with it. The panel has all of this too.
let barred = null, seenAs = null; // seenAs: what was selected when the panel last looked
function drawBar() {
  const s = selected && shapes.includes(selected) && !film.on && !grab && $("p-measure").hidden ? selected : null;
  $("bar").hidden = !s;
  if (barred === s) return;
  barred = s;
  if (s) { $("s-name").value = s.name; $("s-dot").style.background = colourOf(s); }
}
function rename(s, name) { s.name = name; lanes = null; listed = ""; dirty = true; keep(); }
$("s-name").oninput = e => rename(selected, e.target.value);
$("s-open").onclick = () => openPlace(selected);
$("s-del").onclick = () => removeShape(selected);
function closeUp(size = 0.3) {
  const s = selected && shapeAt(selected, indexNear(now, selected.layer)), main = views.sound.list[0];
  if (s) stage.zoomTo((s.a.u + s.b.u) / 2, (s.a.v + s.b.v) / 2, s.layer, Math.max(0.15, Math.abs(s.a.u - s.b.u), Math.abs(s.a.v - s.b.v)));
  else if (rec.kind === "sound" && main) stage.zoomTo((main.c + 0.5) / D.COLS, (main.r + 0.5) / D.ROWS, "sound", size);
  else if (rec.kind === "heat" && views.heat) stage.zoomTo(views.heat.hot.u, views.heat.hot.v, "heat", size);
  markView(""); dirty = true;
}

// ---------- lining up heat, camera and sound ----------
// Each of them has a place on the wall. `layerOn` is the one that is moved now.
let aligning = false, layerOn = "heat";
const placeNow = (l = layerOn) => ({ ...A.ASIS, ...(l === "heat" ? align : l === "sound" ? tracks.sound?.place : tracks[cameraShown?.id]?.place) });
const ratioOf = l => l === "camera" ? cameraShown?.ratio ?? 0.75 : 0.75;
function putPlace(p, l = layerOn) {
  const place = { x: p.x, y: p.y, size: p.size, angle: p.angle, pull: p.pull?.flat().some(Boolean) ? p.pull : null }, id = l === "camera" ? cameraShown?.id : l;
  if (l === "heat") align = place; else if (id) { const { place: _, ...t } = tracks[id] || {}; tracks = { ...tracks, [id]: JSON.stringify(place) === JSON.stringify(A.ASIS) ? t : { ...t, place } }; }
  placeAll();
}
function aligned(a) {
  putPlace(a, "heat"); // a shape covers other cells of the other layer now
  localStorage.setItem("align", JSON.stringify(align));
  if (rec) rec.aligned = true;
  keep();
}
// A camera picture as it lies on the wall, small: for comparing. Returns its colours, w x h points.
async function wallPicture(s, i, matrix, w, h) {
  const b = await createImageBitmap(new Blob([s.pictures[i]], { type: "image/jpeg" })), W = 320, H = Math.round(W * s.ratio), c = new OffscreenCanvas(W, H), g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(b, 0, 0, W, H); b.close();
  const d = g.getImageData(0, 0, W, H).data, out = new Uint8ClampedArray(w * h * 4), back = A.turnedBack(matrix);
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
    const q = A.through(back, (x + 0.5) / w - 0.5, ((y + 0.5) / h - 0.5) * 0.75); if (!q) continue;
    const u = Math.floor((q[0] + 0.5) * W), v = Math.floor((q[1] / 0.75 + 0.5) * H); if (u < 0 || v < 0 || u >= W || v >= H) continue;
    const p = (v * W + u) * 4; out[o] = d[p]; out[o + 1] = d[p + 1]; out[o + 2] = d[p + 2]; out[o + 3] = 255;
  }
  return out;
}
const askWorker = data => { const w = new Worker(new URL("./align-worker.js", import.meta.url), { type: "module" }); return new Promise((yes, no) => { w.onmessage = e => yes(e.data); w.onerror = no; w.postMessage(data); }).finally(() => w.terminate()); };
// Finds where video s lies: what it shows against what another video of the same moments shows.
async function matchVideo(s, other) {
  const from = partsOf(s), both = []; let a = Infinity, b = -Infinity;
  for (let t = 0; t < rec.duration; t += 0.2) if (T.inside(from, t) !== null && T.inside(partsOf(other), t) !== null) { a = Math.min(a, t); b = Math.max(b, t); }
  if (b < a) return null;
  const grey = d => { const f = new Float32Array(d.length / 4); for (let p = 0; p < f.length; p++) f[p] = d[4 * p] * 0.3 + d[4 * p + 1] * 0.59 + d[4 * p + 2] * 0.11; return f; };
  const at = (x, t) => clamp(indexAt(x.shots, T.inside(partsOf(x), t) ?? 0), 0, x.shots.length - 1), frame = A.inFrame(s.ratio);
  for (const k of b - a > 1 ? [0.2, 0.5, 0.8] : [0.5]) { const t = a + (b - a) * k; both.push({ a: grey(await wallPicture(other, at(other, t), pictureMatrix(other), 160, 120)), b: grey(await wallPicture(s, at(s, t), frame, 160, 120)) }); }
  const f = await askWorker({ pictures: both });
  if (!(f.fit > 0.22)) return null;
  const m = A.placing(f), flat = A.times(A.placing({ ...A.ASIS, x: f.x, y: f.y, size: f.size, angle: f.angle }), frame), back = A.turnedBack(flat); // pulled at the corners of the frame: now at its own
  return { fit: f.fit, x: f.x, y: f.y, size: f.size, angle: f.angle, pull: f.pull ? A.CORNERS.map(([x, y]) => { const c = A.through(m, ...A.through(frame, x, y)), q = A.through(back, ...c); return [q[0] - x, q[1] - y]; }) : null };
}
// Finds the alignment from something warm that moves: what is warm in the heat picture against what changed in the camera picture.
// What Automatic compares: the whole recording, or in Live the last seconds, taken as they are now.
function alignSource(W, H) {
  const h = rec.heat;
  if (!rec.live) return { h, has: t => !!cameraAt(t + 0.02), picture: t => { const { s, i } = cameraAt(t + 0.02); return wallPicture(s, i, pictureMatrix(s), W, H); } };
  const shots = rec.recent.slice(), s = { pictures: shots.map(x => x.b), ratio: rec.camera }, m = A.pictureAt(null, rec.camera), gone = rec.gone;
  const near = t => { let best = -1, d = 0.12; shots.forEach((x, i) => { const e = Math.abs(x.t - gone - t); if (e < d) { d = e; best = i; } }); return best; };
  return { h: { frames: h.frames.slice(), times: h.times.slice(), frozen: h.frozen.slice(), range: h.range.slice(), hi: h.hi }, has: t => near(t) >= 0, picture: t => wallPicture(s, near(t), m, W, H) };
}
async function autoAlign(quiet = false) {
  const r = rec, W = 160, H = 120, from = alignSource(W, H), h = from.h, mid = D.median(h.range.map(x => x[0])), warm = mid + (h.hi - mid) * 0.5, soft = (h.hi - mid) * 0.18;
  const share = h.frames.map(f => { let k = 0; for (let p = 0; p < f.length; p += 7) if (f[p] > warm) k++; return k / (f.length / 7); });
  const thin = (list, most) => { const step = Math.max(1, Math.ceil(list.length / most)); return list.filter((_, i) => i % step === 0); };
  const all = [...h.frames.keys()].filter(i => from.has(h.times[i])), good = thin(all.filter(i => share[i] > 0.01 && share[i] < 0.35 && !h.frozen[i]), 30);
  if (good.length < 6) { if (!quiet) alignText("Automatic needs something warm that moves, such as a hand."); return; }
  if (!quiet) alignText("Comparing what is warm with what moves in the camera picture...");
  const picture = from.picture;
  const calm = all.filter(i => share[i] < 0.0005), back = [];
  for (const i of thin(calm.length > 20 ? calm : all, 21)) back.push(await picture(h.times[i]));
  const still = new Uint8Array(W * H * 4), v = new Uint8Array(back.length);
  for (let p = 0; p < still.length; p++) { for (let k = 0; k < v.length; k++) v[k] = back[k][p]; v.sort(); still[p] = v[v.length >> 1]; }
  const any = [], skin = [];
  for (const i of good) {
    const d = await picture(h.times[i]), camera = new Float32Array(W * H), tinted = new Float32Array(W * H);
    for (let p = 0, q = 0; p < camera.length; p++, q += 4) if (Math.max(Math.abs(d[q] - still[q]), Math.abs(d[q + 1] - still[q + 1]), Math.abs(d[q + 2] - still[q + 2])) > 28) { camera[p] = 1; if (d[q] > d[q + 2] * 1.12 && d[q] > 60) tinted[p] = 1; }
    const heat = Float32Array.from(h.frames[i], x => clamp((x - warm) / soft + 0.5, 0, 1));
    any.push({ heat, camera }); skin.push({ heat, camera: tinted });
  }
  const found = await askWorker({ sets: [skin, any], start: align, size: { hw: D.TW, hh: D.TH, cw: W, ch: H } });
  if (rec !== r || (quiet ? aligning || r.aligned : !aligning)) return; // set by hand, or cancelled meanwhile
  const match = `${Math.round(found.overlap * 100)} % match`;
  if (!(found.overlap > (quiet ? 0.6 : 0.4))) { if (!quiet) alignText(`No clear result: only ${match}.`); return; }
  if (quiet) { aligned(found); say(`Heat was lined up with the camera automatically, ${match}.`, "good", ["Check", () => setAligning(true)]); return; }
  putPlace(found, "heat"); syncAlign(); alignText(`Automatic: ${match}${found.pull ? ", with the corners pulled" : ""}.`); dirty = true;
}
let unaligned = null, corner = "size", gripped = null; // corner: what dragging a corner does. gripped: what is dragged now
const fingers = new Map(), alignText = text => { $("al-text").textContent = text; };
const WHAT = { heat: "Heat", camera: "Camera", sound: "Sound" }, lies = l => rec?.live && l !== "heat" ? false : l === "camera" ? hasCamera() : l === "heat" ? !!rec?.heat && leans() : !!rec?.streams?.sound;
const howTo = () => "";
function syncAlign() {
  document.querySelectorAll("[data-corner]").forEach(b => { b.ariaPressed = b.dataset.corner === corner; });
  document.querySelectorAll("[data-place]").forEach(b => { b.ariaPressed = b.dataset.place === layerOn; b.disabled = !lies(b.dataset.place); });
  $("al-flat").hidden = !placeNow().pull; $("al-auto").hidden = layerOn === "sound" || !!rec?.live && layerOn !== "heat"; // in Live it compares the last seconds
  document.querySelector("[data-place]").parentElement.hidden = Object.keys(WHAT).filter(lies).length < 2;
}
// Which one is moved. The one under it is seen through it.
function chooseLayer(l) {
  layerOn = l; gripped = null; fingers.clear();
  const { look } = stage, part = $("al-fade").value / 100;
  look.heat = l === "heat" ? part : rec.heat ? 0.5 : 0; look.sound = l === "sound" ? part : 0; // sound lies on the very things that the others are put on
  if (rec.heat && rec.sound) slide(l === "sound" ? 0.5 : 1);
  syncAlign(); alignText(howTo()); dirty = true;
}
function setAligning(on, cancel = false, l = null) {
  if (on) {
    l ||= ["heat", "camera", "sound"].find(lies);
    if (!l || !lies(l)) return;
    unaligned = { align: { ...align }, tracks, style: filter.style, at: stage.at, heat: stage.look.heat, sound: stage.look.sound };
    if (film.on) setFilm(false);
    if (small()) pop(null); say(""); play(false); selected = null; if (tool) pickTool(null);
    mixer.stop();
  }
  aligning = on; fingers.clear(); gripped = null;
  stage.flat(on); $("align-bar").hidden = !on;
  if (on) { $("al-fade").value = 50; $("al-lines").ariaPressed = false; chooseLayer(l); stage.go("front"); markView("front"); }
  else {
    filter.style = unaligned.style; stage.look.heat = unaligned.heat; stage.look.sound = unaligned.sound;
    const moved = JSON.stringify(align) !== JSON.stringify(unaligned.align);
    if (cancel) { align = unaligned.align; tracks = unaligned.tracks; placeAll(); } else { if (moved) aligned(align); else keep(); if (moved) say("The next recordings start with this place for heat."); }
    slide(unaligned.at);
  }
  layout(); resize(true); if (on) stage.go("front"); dirty = true;
}
// The outline of the moved one with its four corners.
const cornerPlaces = () => { const m = A.pictureAt(placeNow(), ratioOf(layerOn)); return A.CORNERS.map(c => A.through(m, ...c) || [0, 0]); };
const cornersNow = () => cornerPlaces().map(([x, y]) => stage.wallOnScreen(x, y));
function drawFrame(g, k) {
  const c = cornersNow(), pull = corner === "pull", ink = pull ? "#ffd24a" : "#fff";
  for (const [w, colour] of [[5, "rgba(0,0,0,.7)"], [2, ink]]) { g.strokeStyle = colour; g.lineWidth = w * k; g.beginPath(); c.forEach(p => g.lineTo(p.x, p.y)); g.closePath(); g.stroke(); }
  for (const p of c) { g.fillStyle = ink; g.strokeStyle = "#0b0e12"; g.lineWidth = 3 * k; g.beginPath(); if (pull) g.rect(p.x - 8 * k, p.y - 8 * k, 16 * k, 16 * k); else g.arc(p.x, p.y, 9 * k, 0, 7); g.fill(); g.stroke(); }
}
const onIt = q => { const { x, y } = stage.onWall(q.x, q.y), p = A.through(A.turnedBack(A.pictureAt(placeNow(), ratioOf(layerOn))), x, y); return !!p && Math.abs(p[0]) <= 0.5 && Math.abs(p[1]) <= 0.375; };
$("view").addEventListener("pointerdown", e => { // before the view itself gets it
  if (!aligning) return;
  const q = here(e);
  if (gripped) { fingers.set(e.pointerId, [q.x, q.y]); return; } // a second finger on it
  const i = cornersNow().findIndex(p => Math.hypot(p.x - q.x, p.y - q.y) < (e.pointerType === "touch" ? 30 : 16));
  if (i < 0 && !onIt(q)) return; // beside it: moves the view
  gripped = { corner: i }; stage.controls.enabled = false; fingers.set(e.pointerId, [q.x, q.y]); $("stage").setPointerCapture(e.pointerId);
}, true);
for (const n of ["pointerup", "pointercancel"]) addEventListener(n, e => { if (fingers.delete(e.pointerId) && !fingers.size) { gripped = null; stage.controls.enabled = true; } });
$("view").addEventListener("pointermove", e => {
  const was = fingers.get(e.pointerId);
  if (!aligning || !gripped || !was) return;
  const p = placeNow(), q = here(e), a = stage.onWall(...was), b = stage.onWall(q.x, q.y), other = [...fingers].find(([id]) => id !== e.pointerId)?.[1], c = other ? stage.onWall(...other) : gripped.corner >= 0 ? p : null;
  fingers.set(e.pointerId, [q.x, q.y]);
  const turnBy = (o, p, q) => { const d = Math.atan2(q.y - o.y, q.x - o.x) - Math.atan2(p.y - o.y, p.x - o.x); return d - 2 * Math.PI * Math.round(d / (2 * Math.PI)); };
  if (gripped.corner >= 0 && !other && corner === "pull") { // this corner goes where the pointer is
    const [x, y] = A.through(A.turnedBack(A.pictureAt({ ...p, pull: null }, ratioOf(layerOn))), b.x, b.y), pull = A.CORNERS.map((o, i) => i === gripped.corner ? [x - o[0], y - o[1]] : p.pull?.[i] || [0, 0]);
    if (A.holds(pull)) p.pull = pull;
  } else if (c) {
    const k = Math.hypot(b.x - c.x, b.y - c.y) / Math.max(1e-3, Math.hypot(a.x - c.x, a.y - c.y));
    p.size = clamp(p.size * k, 0.1, 4);
    p.angle += turnBy(c, a, b);
    if (other) { p.x += (b.x - a.x) / 2; p.y += (b.y - a.y) / 2; }
  } else if (e.shiftKey) p.angle += turnBy(p, a, b);
  else { p.x += b.x - a.x; p.y += b.y - a.y; }
  putPlace(p); syncAlign(); dirty = true;
});
document.querySelectorAll("[data-place]").forEach(b => { b.onclick = () => chooseLayer(b.dataset.place); });
$("align-2").onclick = () => setAligning(true);
$("done").onclick = () => setAligning(false);
$("cancel").onclick = () => setAligning(false, true);
$("al-auto").onclick = async () => {
  if (rec.live ? !rec.recent?.length : !hasCamera()) { alignText(rec.live ? "Automatic needs the camera picture." : "Automatic needs the camera picture in the recording."); return; }
  $("al-auto").disabled = true;
  try {
    if (layerOn === "heat") await autoAlign();
    else {
      const s = cameraShown, other = videos().find(x => x !== s && x.id === "video") || videos().find(x => x !== s);
      if (!other) { alignText("Automatic needs a second video to compare with."); return; }
      alignText(`Comparing it with ${nameOf(other)}...`);
      const f = await matchVideo(s, other);
      if (!aligning || layerOn !== "camera" || cameraShown !== s) return;
      if (!f) alignText("No clear result: the two cameras saw it too differently."); else { putPlace(f); syncAlign(); alignText("Automatic"); }
    }
  } catch (e) { alignText(`Could not align: ${e.message}`); } finally { $("al-auto").disabled = false; }
};
document.querySelectorAll("[data-corner]").forEach(b => { b.onclick = () => { corner = b.dataset.corner; syncAlign(); alignText(howTo()); dirty = true; }; });
$("al-fade").oninput = e => { const part = e.target.value / 100; if (layerOn === "sound") stage.look.sound = part; else stage.look.heat = part; dirty = true; };
$("al-lines").onclick = () => { const on = filter.style !== 2; filter.style = on ? 2 : 0; $("al-lines").ariaPressed = on; dirty = true; };
$("al-flat").onclick = () => { putPlace({ ...placeNow(), pull: null }); syncAlign(); dirty = true; };

// ---------- sound and heat as one picture ----------
$("m-how").replaceChildren(new Option("One over the other", "layers"), ...Object.entries(FORMULAS).map(([k, f]) => new Option(f.duo ? f.name : `${f.name}: ${f.text}`, k)), new Option("Own formula", "own"));

const keepMix = () => { localStorage.setItem("blend", JSON.stringify(mix)); dirty = true; };
function syncMix() {
  const own = mix.how === "own", wrong = own && ownFormula().wrong, t = $("m-text"), dot = c => { const i = document.createElement("i"); i.style.background = c; return i; };
  $("m-how").value = mix.how; $("m-own").hidden = !own; stage.mixing = mix.how !== "layers"; off("c-mix", !couple());
  if (own && document.activeElement !== $("m-own")) $("m-own").value = mix.own;
  $("m-own").setCustomValidity(wrong || "");
  if (!stage.mixing) t.textContent = "";
  else if (recipe().duo) { const [w, l] = fromHex(pairOf()); t.replaceChildren(dot(pairOf()[0]), "warm", dot(pairOf()[1]), "loud", dot(`rgb(${w.map((x, i) => Math.min(255, x + l[i]))})`), "both"); }
  else t.textContent = wrong ? wrong[0].toUpperCase() + wrong.slice(1) + "." : "h: how warm, s: how loud, each from 0 to 1 in its own colours.";
  keepMix();
}
$("m-how").onchange = e => { mix.how = e.target.value; if (stage.at < 0.2 || stage.at > 0.8) slide(0.5); syncMix(); syncColours(); layout(); e.target.blur(); if (mix.how === "own") $("m-own").focus(); };
$("m-own").oninput = e => { mix.own = e.target.value; syncMix(); };
// Every place of the picture by how warm (to the right) and how loud (up) it is now, over the colours it gets.
const mapBack = new OffscreenCanvas(48, 48);
function drawMixMap() {
  if ($("mixmap").hidden) return;
  const [g, W, H] = fit($("mixmap")), S = Math.min(W - 32, H - 32), x0 = 22, y0 = 10, { f, duo } = recipe(), [warm, noisy] = fromHex(pairOf()), t = mapBack.getContext("2d"), px = t.createImageData(48, 48), lut = paint.mix, pair = stage.layers.mix.pair.image.data;
  g.fillStyle = alpha(theme().pane, 0.88); g.beginPath(); g.roundRect(0, 0, W, H, 8); g.fill();
  for (let p = 0; p < 2304; p++) {
    const h = (p % 48) / 47, s = 1 - Math.floor(p / 48) / 47, q = Math.round(tidy(f(h, s)) * (SIZE - 1)) * 4, c = duo ? warm.map((x, i) => h * x + s * noisy[i]) : [lut[q], lut[q + 1], lut[q + 2]];
    px.data.set([...c.map(x => Math.min(255, x) * 0.62), 255], p * 4);
  }
  t.putImageData(px, 0, 0); g.drawImage(mapBack, x0, y0, S, S);
  g.fillStyle = "rgba(255,255,255,.55)";
  for (let p = 0; p < pair.length; p += 26) { const h = pair[p] / 255, s = pair[p + 1] / 255; if (h + s > 0.02) g.fillRect(x0 + h * S - 0.75, y0 + (1 - s) * S - 0.75, 1.5, 1.5); }
  const m = views.mix;
  if (m) { const i = (Math.floor(m.v * D.TH) * D.TW + Math.floor(m.u * D.TW)) * 2; g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(x0 + pair[i] / 255 * S, y0 + (1 - pair[i + 1] / 255) * S, 5, 0, 7); g.stroke(); }
  g.fillStyle = SOFT; g.textAlign = "center"; g.fillText("warmer →", x0 + S / 2, y0 + S + 12);
  g.save(); g.translate(11, y0 + S / 2); g.rotate(-Math.PI / 2); g.fillText("louder →", 0, 0); g.restore();
}
$("stage").addEventListener("wheel", () => { dirty = true; if (!aligning) markView(""); }, { passive: true });

// ---------- flat instruments ----------
function fit(canvas) {
  const r = devicePixelRatio || 1, w = Math.round(canvas.clientWidth * r), h = Math.round(canvas.clientHeight * r);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const g = canvas.getContext("2d");
  g.setTransform(r, 0, 0, r, 0, 0);
  g.clearRect(0, 0, w, h);
  g.font = FONT; g.textBaseline = "middle"; g.lineWidth = 1;
  return [g, canvas.clientWidth, canvas.clientHeight];
}
const drag = (id, start, move, end) => {
  const c = $(id);
  let state = null;
  c.onpointerdown = e => { if (rec && !e.button) { c.setPointerCapture(e.pointerId); state = start(e.offsetY, c.clientHeight, e) ?? null; if (state) move(state, e.offsetY, c.clientHeight, e); dirty = true; } };
  c.onpointermove = e => { if (state) { move(state, e.offsetY, c.clientHeight, e); dirty = true; } };
  c.onpointerup = c.onpointercancel = () => { if (state) { state = null; end?.(); dirty = true; } };
};
function grip(g, x, y, w) {
  g.fillStyle = INK; g.fillRect(x, y - 1, w, 2);
  g.beginPath(); g.roundRect(x + w / 2 - 13, y - 5, 26, 10, 5); g.fill();
}

// Spectrum now, 0 Hz at the bottom. The bright part is the chosen band.
const PAD = 16;
const pitchEnd = () => (apart() ? rec.streams[heard].fs : rec.sound.fs) / 2;
const yOf = (hz, H) => H - PAD - hz / pitchEnd() * (H - 2 * PAD);
const hzAt = (y, H) => clamp((H - PAD - y) / (H - 2 * PAD), 0, 1) * pitchEnd();
function setBand(lo, hi) {
  const min = rec?.live ? 4000 : 1000, low = rec?.live && !rec.sound?.alone ? 2000 : 0, high = Math.min(rec?.live ? 50000 : 100000, rec?.sound ? pitchEnd() : Infinity);
  lo = clamp(Math.round(lo / 100) * 100, low, high - min);
  band = [lo, clamp(Math.round(hi / 100) * 100, lo + min, high)];
  dirty = true;
}
function drawFreq() {
  const [g, W, H] = fit($("freq"));
  if (!rec || !W) return;
  if (!rec.sound) { g.fillStyle = SOFT; g.textAlign = "center"; g.fillText("No sound", W / 2 + 12, H / 2 - 9); g.fillText("recorded", W / 2 + 12, H / 2 + 9); return; }
  const s = apart() ? voice() : rec.sound, both = s.mic ? [[s.mic, SERIES[0]], ...(s.alone ? [] : [[s.aimed, SERIES[1]]])] : [[s.x, SERIES[0]]], most = pitchEnd() / 1000, at = Math.floor(now * s.fs), half = s.fs / 10, narrow = W < 90, left = narrow ? 4 : 34;
  const from = rec.live ? s.n - s.fs / 5 : at - half, to = rec.live ? s.n : at + half;
  const a = yOf(band[1], H), b = yOf(band[0], H);
  g.fillStyle = PLATE(); g.beginPath(); g.roundRect(left, PAD - 8, W - left, H - 2 * PAD + 16, 8); g.fill();
  g.fillStyle = "rgba(51,140,237,.28)"; g.fillRect(left, a, W - left, b - a);
  for (let k = 0; k <= most; k += most > 60 ? 25 : most > 30 ? 10 : 6) {
    const y = yOf(k * 1000, H);
    g.strokeStyle = LINE; g.beginPath(); g.moveTo(left, y); g.lineTo(W, y); g.stroke();
    if (!narrow) { g.fillStyle = SOFT; g.textAlign = "right"; g.fillText(k, left - 6, y); if (k + 6 > most || k === 100) g.fillText("kHz", left - 6, y + 16); }
  }
  let best = null;
  for (const [x, c] of both) {
    const v = spectrum(x.subarray(Math.max(0, from), Math.max(0, to)), 0, Infinity);
    if (!v) continue;
    g.strokeStyle = c; g.lineWidth = 1.5; g.beginPath();
    for (let i = 0; i < v.length; i += 2) g.lineTo(left + 4 + clamp((Math.max(v[i], v[i + 1] || 0) - 30) / 100, 0, 1) * (W - left - 8), yOf(i / (v.length - 1) * pitchEnd(), H));
    g.stroke();
    if (c === SERIES[0]) { const i0 = Math.ceil(band[0] / pitchEnd() * (v.length - 1)), part = v.subarray(i0, Math.floor(band[1] / pitchEnd() * (v.length - 1)) + 1); best = (i0 + part.indexOf(Math.max(...part))) / (v.length - 1) * pitchEnd(); }
  }
  grip(g, left, a, W - left); grip(g, left, b, W - left);
  g.fillStyle = INK; g.textAlign = "center";
  const mid = (left + W) / 2;
  g.fillText(`${(band[1] / 1000).toFixed(1)}`, mid, Math.max(8, a - 14)); g.fillText(`${(band[0] / 1000).toFixed(1)}`, mid, Math.min(H - 8, b + 14));
  if (best !== null) { const y = yOf(best, H); g.fillStyle = INK; g.beginPath(); g.moveTo(W, y - 6); g.lineTo(W, y + 6); g.lineTo(W - 9, y); g.fill(); rec.tone = best; }
}
drag("freq", (y, H, e) => {
  const a = yOf(band[1], H), b = yOf(band[0], H), near = e.pointerType === "touch" ? 22 : 12, hz = hzAt(y, H);
  if (Math.abs(y - a) < near && Math.abs(y - a) <= Math.abs(y - b)) return { edge: 1 };
  if (Math.abs(y - b) < near) return { edge: 0 };
  if (y > a && y < b) return { grab: hz - band[0], width: band[1] - band[0] };
  return { new: hz };
}, (s, y, H) => {
  const hz = hzAt(y, H);
  if (s.edge === 1) setBand(band[0], Math.max(hz, band[0] + 1000));
  else if (s.edge === 0) setBand(Math.min(hz, band[1] - 1000), band[1]);
  else if (s.grab !== undefined) { const lo = clamp(hz - s.grab, 0, pitchEnd() - s.width); setBand(lo, lo + s.width); }
  else if (s.going ||= Math.abs(yOf(s.new, H) - y) > 6) setBand(Math.min(s.new, hz), Math.max(s.new, hz)); // a tap is no band
}, bandDone);
function bandDone() { if (rec.live) sendBand(); else startSound(); keep(); }
// The strongest tone near this pitch, or in the whole spectrum shown now.
function toneNear(hz = null, reach = 5000) {
  const s = apart() ? voice() : { x: rec.sound.mic, fs: rec.sound.fs, n: rec.sound.n }, half = s.fs / 10, at = rec.live ? s.n - half : Math.floor(now * s.fs), v = spectrum(s.x.subarray(Math.max(0, at - half), at + half), 0, Infinity);
  if (!v) return null;
  const per = pitchEnd() / (v.length - 1), a = Math.ceil(Math.max(2000, hz === null ? 0 : hz - reach) / per), b = Math.floor(Math.min(pitchEnd(), hz === null ? pitchEnd() : hz + reach) / per);
  let best = a;
  for (let i = a; i <= b; i++) if (v[i] > v[best]) best = i;
  return best * per;
}
function aroundTone(hz) {
  if (hz === null) return;
  const wide = rec.live ? 2500 : pitchEnd() < 50000 ? 800 : 1500;
  setBand(hz - wide, hz + wide); bandDone();
  say("");
}
$("freq").ondblclick = e => { if (rec?.sound && !busy) aroundTone(toneNear(hzAt(e.offsetY, $("freq").clientHeight))); };
menuOn($("freq"), () => {
  if (!rec?.sound || busy) return [];
  const loudest = toneNear(), part = (icon, words, lo, hi, short) => [icon, words, () => { setBand(lo, hi); bandDone(); }, Math.abs(band[0] - lo) < 200 && Math.abs(band[1] - hi) < 200, short];
  return [loudest !== null && ["loudest", `Around the strongest, ${(loudest / 1000).toFixed(1)} kHz`, () => aroundTone(loudest), false, `${(loudest / 1000).toFixed(1)} kHz`],
    part("loud", "Low, 2 to 10 kHz", 2000, 10000, "2 to 10"), part("loud", "Middle, 10 to 20 kHz", 10000, 20000, "10 to 20"), part("loud", "High, 20 to 50 kHz", 20000, 50000, "20 to 50"), part("sound", "Everything from 2 kHz up", 2000, rec.live ? 50000 : pitchEnd(), "All"),
    !$("listen").hidden && ["ear", listening ? "Stop listening" : "Listen to this band", () => $("listen").click(), listening, "Listen"]];
});

// Colour scale. Sound: 0 to -30 dB with one grip. Heat: share of the picture at each temperature, with two grips.
const ALARM = "#ff5a4f", SPLIT = "#ffd24a", SEEN = "#5fe0c0";
function colourBar(g, name, x, y, w, h) { // high end at the top
  const c = g.createLinearGradient(0, y + h, 0, y), t = paint[name], n = 255;
  for (let i = 0; i <= n; i++) { const p = Math.round(i / n * (SIZE - 1)) * 4; c.addColorStop(i / n, `rgb(${t[p]},${t[p + 1]},${t[p + 2]})`); }
  g.fillStyle = c; g.fillRect(x, y, w, h);
}
// The lines on the heat scale that can be dragged, besides its two ends.
const aimed = () => selected && shapes.includes(selected) ? selected.alarm : alarm; // the limits on the scale: of the selected place, or of the whole picture
const scaleLines = () => rec.zero ? [] : [["flo", filter.lo, SEEN], ["fhi", filter.hi, SEEN], ["hi", aimed().hi, ALARM], ["lo", aimed().lo, ALARM], ["split", tone.dual ? tone.split : null, SPLIT]].filter(x => x[1] !== null);
// Both colour scales show while sound and heat are both in the picture, each in its own colours. The other one, or null.
const second = () => { const n = rec.kind === "sound" ? "heat" : "sound"; return stage.blend === 0 && rec[n] && count(n) && stage.shown(n) > 0.05 ? n : null; };
function drawScale() {
  const [g, W, H] = fit($("scale"));
  if (!rec || !W || !count()) return;
  const narrow = W < 90, right = narrow ? W - 4 : W - 52, x = right - 22, sound = rec.kind === "sound", y0 = PAD, y1 = H - PAD, other = narrow ? null : second(), thin = x - 15; // the other scale: a thin bar beside this one, only to read
  const a = sound ? y0 : heatY(span()[1], H), b = sound ? y0 + range / 30 * (y1 - y0) : heatY(span()[0], H);
  g.fillStyle = PLATE(); g.beginPath(); g.roundRect(sound && !other ? x - 4 : 4, y0 - 8, right - (sound && !other ? x - 4 : 4) + 4, y1 - y0 + 16, 8); g.fill();
  colourBar(g, sound ? "sound" : "heat", x, a, 22, b - a);
  g.textAlign = narrow ? "right" : "left";
  const otherBar = () => {
    const warm = other === "heat", [lo, hi] = warm ? span() : [-range, 0], top = warm ? heatY(hi, H) : y0, low = warm ? heatY(lo, H) : y0 + range / 30 * (y1 - y0);
    colourBar(g, other, thin, top, 9, low - top);
    g.save(); g.textAlign = "right"; g.lineWidth = 4; g.lineJoin = "round"; g.strokeStyle = PLATE(); g.fillStyle = SOFT;
    for (const [v, y] of [[hi, top], [lo, low]]) { const t = warm ? `${sign(v, "heat")}${v.toFixed(0)}°` : `${v}`; g.strokeText(t, thin - 4, y); g.fillText(t, thin - 4, y); if (!warm && !v) g.fillText("dB", thin - 4, y + 15); }
    g.restore();
  };
  const text = (t, y) => { if (narrow) g.fillText(t, x - 8, y); else g.fillText(t, right + 8, y); };
  g.fillStyle = SOFT;
  if (sound) { text("0 dB", a); if (b < y1 - 22) text("-30", y1); g.fillStyle = INK; text(`-${range}`, b); grip(g, x, b, 22); if (other) otherBar(); return; }
  const f = heatShown(frameNow()), z = rec.zero, bins = new Uint32Array(80), [lo, hi] = limits(), { slope, offset } = rec.heat, per = 80 / (hi - lo);
  for (let p = 0; p < f.length; p += 2) bins[clamp(Math.floor(((z ? (f[p] - z[p]) * slope : f[p] * slope + offset) - lo) * per), 0, 79)]++;
  const most = Math.max(...bins);
  const low = y0 + range / 30 * (y1 - y0); // the number at the end of the other scale stays readable
  g.fillStyle = veil(0.55);
  bins.forEach((n, i) => { const edge = other ? thin : x, w = Math.sqrt(n / most) * (edge - 12), y = y1 - (i + 1) / 80 * (y1 - y0); if (!other || Math.abs(y - low) > 10) g.fillRect(edge - 4 - w, y, w, (y1 - y0) / 80 + 0.5); });
  if (other) otherBar();
  for (const [, v, c] of scaleLines()) { const y = heatY(v, H); g.fillStyle = c; g.fillRect(4, y - 1, right - 4, 2); g.beginPath(); g.roundRect(4, y - 6, 14, 12, 4); g.fill(); if (Math.abs(y - a) > 14 && Math.abs(y - b) > 14) { g.fillStyle = INK; text(`${v.toFixed(1)}°`, y); } }
  for (const [v, y] of [[span()[1], a], [span()[0], b]]) { g.fillStyle = INK; text(`${sign(v)}${v.toFixed(1)}°`, y); grip(g, x, y, 22); }
}
// The same scale for videos: only the bar with its ends and middle.
// In a video that shows sound and heat, both scales stay where they are all the time.
function scaleFor(g, box, k, kind = null) {
  if (!kind && (film.on && film.mixes() && !stage.mixing || second())) { const h = (box.h - 8 * k) / 2; scaleFor(g, { ...box, h }, k, "heat"); scaleFor(g, { ...box, y: box.y + h + 8 * k, h }, k, "sound"); return; }
  const sound = (kind ?? rec.kind) === "sound", [lo, hi] = sound ? [-range, 0] : span(), w = 18 * k, x = box.x + box.w - w - 10 * k, y = box.y + 14 * k, h = box.h - 28 * k;
  g.fillStyle = "rgba(9,11,14,.72)"; g.beginPath(); g.roundRect(box.x, box.y, box.w, box.h, 10 * k); g.fill();
  colourBar(g, sound ? "sound" : "heat", x, y, w, h);
  g.font = `${14 * k}px ${FAMILY}`; g.textAlign = "right"; g.textBaseline = "middle"; g.fillStyle = PALE;
  for (const [v, at] of [[hi, y + 6 * k], [(lo + hi) / 2, y + h / 2], [lo, y + h - 6 * k]]) g.fillText(sound ? `${Math.round(v)} dB` : `${sign(v, "heat")}${v.toFixed(1)} °C`, x - 7 * k, at);
}
const heatY = (c, H) => { const [lo, hi] = limits(); return H - PAD - clamp((c - lo) / (hi - lo), 0, 1) * (H - 2 * PAD); };
drag("scale", (y, H, e) => {
  if (rec.kind === "sound") { if (fixed.on) { say(LOCKED); return null; } return {}; }
  const line = e.offsetX < Math.max(26, $("scale").clientWidth - 78) && scaleLines().find(([, v]) => Math.abs(heatY(v, H) - y) < 12);
  if (line) return { line: line[0] };
  if (fixed.on && !rec.zero) { say(LOCKED); return null; }
  return { edge: Math.abs(y - heatY(span()[1], H)) < Math.abs(y - heatY(span()[0], H)) ? 1 : 0 };
}, (s, y, H) => {
  if (rec.kind === "sound") { range = clamp(Math.round((y - PAD) / (H - 2 * PAD) * 30), 3, 30); return; }
  const [lo, hi] = limits(), c = lo + clamp((H - PAD - y) / (H - 2 * PAD), 0, 1) * (hi - lo), gap = 0.5;
  if (s.line) { if (s.line === "split") tone.split = c; else if (s.line[0] === "f") { filter[s.line.slice(1)] = Math.round(c * 10) / 10; syncFilter(); } else { aimed()[s.line] = Math.round(c * 10) / 10; syncAlarm(); } return; }
  const at = [...span()];
  at[s.edge] = s.edge ? Math.max(c, at[0] + gap) : Math.min(c, at[1] - gap);
  rec.span = at;
}, () => { storeTone(); keep(); layout(); });
// Double click: heat fits the recording again, sound steps through four useful ranges.
const STEPS = [6, 12, 20, 30], LOCKED = "The colours are locked.";
$("scale").ondblclick = () => {
  if (!rec || busy) return;
  if (fixed.on && !rec.zero) { say(LOCKED); return; }
  if (rec.kind === "heat") { rec.span = null; say(""); } else { range = STEPS.find(x => x > range) ?? STEPS[0]; say(""); }
  dirty = true; keep();
};
function fitNow() { // the colours from the coldest to the hottest place of this moment
  const l = stage.layers.heat.values, c = Float32Array.from(rec.zero ? Float32Array.from(heatShown(frameNow()), (v, p) => (v - rec.zero[p]) * rec.heat.slope) : l).sort(), [lo, hi] = limits();
  rec.span = [Math.max(lo, c[Math.floor(c.length * 0.002)]), Math.min(hi, c[Math.ceil(c.length * 0.998) - 1])]; if (rec.span[1] - rec.span[0] < 0.5) rec.span[1] = rec.span[0] + 0.5;
  dirty = true; keep();
}
const lockItem = () => ["lock", fixed.on ? "Let the colours fit each recording" : "Lock the colours", () => lockScale(!fixed.on), fixed.on, "Lock"];
menuOn($("scale"), (x, y) => {
  if (!rec || busy || !count()) return [];
  const free = !fixed.on;
  if (rec.kind === "sound") return [...(free ? STEPS.map(n => ["loud", `Colours for the loudest ${n} dB`, () => { range = n; dirty = true; keep(); }, range === n, `${n} dB`]) : []), lockItem()];
  const r = $("scale").getBoundingClientRect(), [lo, hi] = limits(), c = Math.round((lo + clamp((r.bottom - PAD - y) / (r.height - 2 * PAD), 0, 1) * (hi - lo)) * 2) / 2, a = aimed(), who = a === alarm ? "" : `${selected.name}: `, W = who ? "warn" : "Warn", warn = (n, v) => () => { a[n] = v; alarmChanged(); };
  if (rec.zero) return [["fit", "Fit the recording", () => { rec.span = null; dirty = true; }, false, "All"], ["fit", "Fit this moment", fitNow, false, "Now"], ["compare", "Temperatures again", compare, true, "Compare"]];
  return [...(free ? [["fit", "Fit the colours to the whole recording", () => { rec.span = null; dirty = true; keep(); }, !rec.span, "All"], ["fit", "Fit the colours to this moment", fitNow, false, "Now"]] : []), lockItem(), "-",
    ["alarm", `${who}${W} above ${c.toFixed(1)} °C`, warn("hi", c), false, `> ${c.toFixed(1)}°`], ["alarm", `${who}${W} below ${c.toFixed(1)} °C`, warn("lo", c), false, `< ${c.toFixed(1)}°`], (a.hi !== null || a.lo !== null) && ["close", who ? `${who}no warnings` : "No warnings", () => { a.hi = a.lo = null; alarmChanged(); }, false, "No alarm"]];
});
menuOn($("lock"), () => !rec || busy ? [] : [lockItem(), fixed.on && ["fit", "Lock to the range of this recording", () => $("k-fit").click(), false, "This one"], rec.zero && ["compare", "Temperatures again", compare, true, "Compare"]]);

// ---------- time line ----------
const EDGE = 10;
const xOf = (t, W) => EDGE + t / rec.duration * (W - 2 * EDGE);
// Every line on the time line: the layer itself, then its shapes.
function lines(kind = rec.kind) {
  const sound = kind === "sound", h = rec.heat;
  const first = sound ? { name: rec.sound.alone ? "Loudness" : "Loudest point", at: i => rec.sound.peak[i] > 0 ? dB(rec.sound.peak[i] / loud()) : NaN } : { name: "Hottest pixel", at: i => celsius(h.range[i][1]) };
  const list = shapes.filter(s => s !== grab?.s).map(s => { const v = series(s, kind)[stat(s, kind)], { real } = grid(kind); return { name: s.name, colour: colourOf(s), at: i => real(v[i]) }; });
  return [...(rec.zero && !sound ? [] : [{ ...first, colour: SERIES[0], main: true }]), ...list]; // a change needs a fixed place, so only shapes have one
}
let kept = null;
function allLines(kind = rec.kind) { // as arrays, for the charts
  const key = `${rec.name} ${kind} ${count(kind)} ${rec.zeroAt}`;
  if (kept?.key !== key || kept.lanes !== lanes) { const x = Array.from({ length: count(kind) }, (_, i) => timeOf(i, kind)); kept = { key, lanes, list: lines(kind).map(l => ({ name: l.name, colour: l.colour, x, y: x.map((_, i) => l.at(i)) })) }; }
  return kept.list;
}
const graph = (kind = rec.kind) => ({ series: allLines(kind), from: since(), to: until(), unit: unit(kind), spans: alarms(kind), still: kind === "heat" ? stood() : [], low: kind === "sound" ? -40 : null });

function drawLanes(W, H) {
  const c = new OffscreenCanvas(Math.round(W * devicePixelRatio), Math.round(H * devicePixelRatio)), g = c.getContext("2d"), low = H - 20, mid = Math.round(low / 2);
  g.scale(devicePixelRatio, devicePixelRatio);
  g.font = FONT; g.textBaseline = "middle";
  if (editing) { /* only the seconds: every stream has its own line below */ } else if (rec.both && !film.on) { drawLane(g, "heat", W, 0, mid - 2); drawLane(g, "sound", W, mid + 1, low); } else drawLane(g, rec.kind, W, 0, low);
  const step = [1, 2, 5, 10, 30, 60].find(s => rec.duration / s <= W / 60) || 300;
  g.textAlign = "center"; g.fillStyle = SOFT;
  for (let t = 0; t <= rec.duration; t += step) g.fillText(`${t} s`, clamp(xOf(t, W), 30, W - 30), H - 9);
  return c;
}
function drawLane(g, kind, W, top, low) { // one layer between these heights
  const sound = kind === "sound", n = count(kind), sets = lines(kind).map(l => ({ ...l, y: Array.from({ length: n }, (_, i) => l.at(i)) })), main = rec.both && !sound ? "240,130,40" : "51,140,237", red = alarms(kind);
  g.fillStyle = LANE; g.beginPath(); g.roundRect(0, top, W, low - top, 8); g.fill();
  if (sound || red.length) {
    g.fillStyle = armed(kind) ? "rgba(255,70,60,.34)" : veil(0.09);
    for (const [a, b] of armed(kind) ? red : rec.events) g.fillRect(xOf(a, W) - 1, top, Math.max(3, xOf(b, W) - xOf(a, W) + 2), low - top);
  }
  if (!sound && stood().length) { // hatched: no new picture
    g.save(); g.beginPath(); for (const [a, b] of stood()) g.rect(xOf(a, W), top, xOf(b, W) - xOf(a, W), low - top); g.clip();
    g.strokeStyle = veil(0.22); g.lineWidth = 2; g.beginPath(); for (let x = -low; x < W; x += 9) { g.moveTo(x, low); g.lineTo(x + low, 0); } g.stroke(); g.restore();
  }
  const all = sets.flatMap(l => l.y).filter(Number.isFinite);
  if (!all.length) return;
  const min = all.reduce((a, v) => Math.min(a, v), Infinity), hi = all.reduce((a, v) => Math.max(a, v), -Infinity), lo = sound ? Math.max(-60, min) : min;
  const y = v => low - 4 - (clamp(v, lo, hi) - lo) / (hi - lo || 1) * (low - top - 10);
  g.lineJoin = "round";
  for (const l of sets) {
    const path = new Path2D(); let pen = false, x0 = null, x1 = 0;
    l.y.forEach((v, i) => { if (Number.isFinite(v)) { const x = xOf(timeOf(i, kind), W); path[pen ? "lineTo" : "moveTo"](x, y(v)); x0 ??= x; x1 = x; } pen = Number.isFinite(v); });
    if (l.main && x0 !== null) { const fill = new Path2D(path); fill.lineTo(x1, low); fill.lineTo(x0, low); const c = g.createLinearGradient(0, top, 0, low); c.addColorStop(0, `rgba(${main},.5)`); c.addColorStop(1, `rgba(${main},.04)`); g.fillStyle = c; g.fill(fill); }
    g.strokeStyle = l.main ? `rgb(${main})` : l.colour; g.lineWidth = 2; g.stroke(path);
  }
  const text = `${sets.length > 1 || rec.both ? (sound ? "Loudness" : "Temperature") : sets[0].name}, ${lo.toFixed(sound ? 0 : 1)} to ${hi.toFixed(sound ? 0 : 1)} ${unit(kind)}`;
  g.textAlign = "left"; g.fillStyle = alpha(LANE, 0.82); g.fillRect(6, top + 3, g.measureText(text).width + 12, 18); g.fillStyle = SOFT; g.fillText(text, 12, top + 12);
}

// Nothing open: the time line as it will be, empty.
function emptyTime(g, W, H) {
  const low = H - 20, mid = Math.round(low / 2);
  g.globalAlpha = 0.5; g.font = FONT; g.textBaseline = "middle"; g.textAlign = "left";
  for (const [top, end, name] of [[0, mid - 2, "Temperature"], [mid + 1, low, "Loudness"]]) { g.fillStyle = LANE; g.beginPath(); g.roundRect(0, top, W, end - top, 8); g.fill(); g.fillStyle = SOFT; g.fillText(name, 12, top + 12); }
  g.globalAlpha = 1;
}
function drawTime() {
  if (document.body.classList.contains("sheeted")) return; // under a tool on a phone
  const [g, W, H] = fit($("time"));
  if (W < 60) return;
  if (!rec) { emptyTime(g, W, H); return; }
  const key = `${W}x${H}x${devicePixelRatio}x${LANE}${FONT}x${rec.live ? count() >> 2 : 0}x${JSON.stringify(alarm)}x${stage.focus}x${film.on}x${editing}`;
  if (lanes?.key !== key) lanes = { key, canvas: drawLanes(W, H) };
  g.drawImage(lanes.canvas, 0, 0, W, H);
  if (hover !== null) { g.fillStyle = veil(0.4); g.fillRect(xOf(hover, W), 0, 1, H - 20); }
  if (!film.on && !rec.live) { // the part that counts, between two handles
    const a = xOf(since(), W), b = xOf(until(), W);
    if (trimmed) { g.fillStyle = alpha(LANE, 0.72); g.fillRect(0, 0, a, H - 20); g.fillRect(b, 0, W - b, H - 20); g.fillStyle = PICK; g.fillRect(a, H - 20, b - a, 2); }
    for (const [x, way] of [[a, 1], [b, -1]]) { g.fillStyle = trimmed ? PICK : SOFT; g.beginPath(); g.roundRect(x - (way > 0 ? 8 : 0), H - 18, 8, 17, way > 0 ? [5, 0, 0, 5] : [0, 5, 5, 0]); g.fill(); g.fillStyle = LANE; g.fillRect(x - 4 * way - 0.5, H - 13, 1, 7); }
  }
  placeMoments();
  for (const m of moments) { g.fillStyle = MOMENT[m.kind]; g.fillRect(xOf(m.t, W) - 1, 0, 2, 7); }
  const key1 = film.on ? film.data.keys.indexOf(film.sel) : -1;
  if (film.on) film.data.keys.forEach((k, i) => { if (i === key1) return; const x = xOf(k.t, W); g.fillStyle = alpha(LANE, 0.8); g.fillRect(x - 6, 0, 12, 12); g.fillStyle = INK; g.beginPath(); g.moveTo(x, 1); g.lineTo(x + 5, 6); g.lineTo(x, 11); g.lineTo(x - 5, 6); g.fill(); });
  g.fillStyle = rec.live ? LIVE : key1 >= 0 ? PICK : HEAD;
  const x = xOf(now, W);
  if (key1 >= 0) { const t = `Keyframe ${key1 + 1}`, w = g.measureText(t).width + 12, a = Math.min(x, W - w); g.beginPath(); g.roundRect(a, 0, w, 17, 3); g.fill(); g.fillStyle = LANE; g.textAlign = "left"; g.fillText(t, a + 6, 9); g.fillStyle = PICK; }
  g.fillRect(x - 1, 0, 2, H - 20);
  g.beginPath(); g.arc(x, H - 20, 5, 0, 7); g.fill();
}
const timeAt = e => clamp((e.offsetX - EDGE) / ($("time").clientWidth - 2 * EDGE), 0, 1) * rec.duration;
// The two handles below the time line: 0 the start, 1 the end of what counts.
let ended = null;
const endAt = e => {
  const t = $("time"), W = t.clientWidth, touch = e.pointerType === "touch";
  if (!rec || rec.live || busy || film.on || e.offsetY < t.clientHeight - (touch ? 24 : 15)) return null;
  const d = [xOf(since(), W) - 4, xOf(until(), W) + 4].map(x => Math.abs(e.offsetX - x)), i = d[0] < d[1] ? 0 : 1;
  return d[i] <= (touch ? 22 : 9) ? i : null;
};
$("time").onpointerup = $("time").onpointercancel = () => { if (ended !== null) { ended = null; $("tip").hidden = true; keep(); } };
$("time").onpointerdown = e => { ended = e.button ? null : endAt(e); if (ended !== null) { play(false); $("time").setPointerCapture(e.pointerId); return; } if (rec && !rec.live && !busy) { film.play(false); $("time").setPointerCapture(e.pointerId); seek(timeAt(e)); } };
$("time").onpointermove = e => {
  if (!rec) return;
  if (ended !== null) { // the picture shows where it will begin or end
    const t = timeAt(e); hover = null; setTrim(ended ? since() : Math.min(t, until() - T.SHORT), ended ? Math.max(t, since() + T.SHORT) : until()); seek(ended ? until() : since());
    tip(e, `${since().toFixed(2)} to ${until().toFixed(2)} s, ${(until() - since()).toFixed(2)} s long`); return;
  }
  $("time").style.cursor = endAt(e) === null ? "" : "ew-resize";
  hover = timeAt(e); dirty = true;
  if (e.buttons && !rec.live) seek(hover);
  const i = indexNear(hover), near = notes.filter(n => Math.abs(n.t - hover) / rec.duration * $("time").clientWidth < 8).map(n => n.text);
  tip(e, [`${hover.toFixed(2)} s`, ...lines().map(l => `${l.name}: ${show(count() ? l.at(i) : NaN)}`), ...(rec.both ? lines("sound").map(l => `${l.name}: ${show(l.at(indexNear(hover, "sound")), "sound")}`) : []), ...near].join("\n"));
};
$("time").ondblclick = e => { if (endAt(e) !== null) { setTrim(0, rec.duration); keep(); return; } const m = moments.reduce((a, x) => !a || Math.abs(x.t - now) < Math.abs(a.t - now) ? x : a, null); if (m) { visit(m); tellMoment(m, { pointerType: "touch" }); } };
const momentMenu = () => [["note", "Write a note here", () => PRESS.n(), false, "Note"], rec.heat && ["compare", rec.zero ? "Temperatures again" : "Compare with this moment", compare, !!rec.zero, "Compare"], rec.heat && ["first", "What warmed first from here", () => { if ($("p-find").hidden) pop("r-find"); findWhat = "first"; findFrom = now; lookAround(); dirty = true; }, false, "Warmed"], ["camera", "Save this picture", () => $("photo").click(), false, "Picture"],
  ["start", "The recording starts here", () => { setTrim(now, Math.max(until(), now + T.SHORT)); keep(); }, false, "Start here"], ["end", "The recording ends here", () => { setTrim(Math.min(since(), now - T.SHORT), now); keep(); }, false, "End here"], trimmed && ["whole", "The whole recording again", () => { setTrim(0, rec.duration); keep(); }, false, "All of it"]];
menuOn($("time"), () => { if (!rec || rec.live || busy) return []; play(false); return momentMenu(); });
menuOn($("film"), () => {
  if (!rec || busy) return [];
  const { data, sel } = film, key = data.keys.includes(sel), cap = data.captions.includes(sel), done = f => () => { f(); film.refresh(); };
  if (cap) return [["caption", "Change the words", () => $("f-text").select(), false, "Words"], ["trash", "Delete this caption", done(() => film.remove()), false, "Delete"]];
  if (key) return [["keyframe", "Another one after it", done(() => film.add()), false, "Another"], ["trash", "Delete this keyframe", done(() => film.remove()), false, "Delete"]];
  return [["keyframe", "Add keyframe here", done(() => film.add()), false, "Keyframe"], ["caption", "Add caption here", () => film.caption(), false, "Caption"], data.keys.length > 0 && ["trash", "Empty this video", () => film.preset("none"), false, "Empty"]];
});
$("time").onpointerleave = () => { hover = null; $("tip").hidden = true; dirty = true; };
function tip(e, text) {
  const t = $("tip");
  t.hidden = false; t.textContent = text;
  t.style.left = Math.min(e.clientX + 16, innerWidth - t.offsetWidth - 6) + "px";
  t.style.top = Math.max(6, e.clientY - t.offsetHeight - 12) + "px";
}

// ---------- notes ----------
function changeNotes(list) { notes = list.sort((a, b) => a.t - b.t); listNotes(); keep(); dirty = true; }
$("note").onsubmit = e => {
  e.preventDefault();
  if (!rec || rec.live) return;
  changeNotes([...notes, { t: now, text: $("text").value.trim() || "Note" }]);
  $("text").value = "";
};
function listNotes() {
  $("notes").replaceChildren(...notes.map(n => {
    const d = document.createElement("div"), go = document.createElement("button"), x = document.createElement("button");
    d.className = "item";
    go.className = "go"; go.innerHTML = "<small></small><span></span>"; go.firstChild.textContent = `${n.t.toFixed(2)} s`; go.lastChild.textContent = n.text; go.onclick = () => seek(n.t); d.note = n;
    x.className = "round"; x.ariaLabel = x.title = "Delete this note"; x.innerHTML = '<svg aria-hidden="true"><use href="#i-trash"/></svg>'; x.onclick = () => changeNotes(notes.filter(o => o !== n));
    d.append(go, x);
    return d;
  }));
}

// ---------- listening ----------
let audio = null, node = null, moved = null, volume = null; // moved: the sound as it is played, made audible
// Towards the heat end of the slider the sound gets as faint as it looks, down to nothing.
const loudness = () => volume?.gain.setTargetAtTime(Math.min(1, 2 - 2 * stage.at), audio.currentTime, 0.02);
function startSound() {
  if (node) { node.stop(); node = null; }
  if (!playing || !listening || !rec?.sound || rec.live) return;
  const s = voice(), low = Math.max(band[0], 100), high = Math.min(band[1], low + 16000, s.fs / 2 - 100), key = [rec.name, s.key, low, high].join();
  audio ??= new AudioContext();
  audio.resume();
  if (moved?.key !== key) {
    const d = shiftDown(s.x, s.fs, low, high), buffer = audio.createBuffer(1, d.samples.length, d.rate);
    buffer.copyToChannel(d.samples, 0);
    moved = { key, buffer };
  }
  node = audio.createBufferSource();
  node.buffer = moved.buffer;
  node.playbackRate.value = speed;
  if (!volume) { volume = audio.createGain(); volume.connect(audio.destination); }
  loudness(); node.connect(volume);
  node.start(0, now);
}

// ---------- live ----------
const post = async (path, body = {}) => {
  if (!phone) return toPc(path, body);
  const what = path.split("/").pop(), wrong = phone.live(what, JSON.stringify(body)); // the app itself records there
  return wrong ? new Response(wrong, { status: 400 }) : what === "start" ? fetch("api/live/stream") : new Response("");
};
const toPc = (path, body) => fetch(path, { method: "POST", headers: { "Content-Type": "application/json", "X-Stethotherm": "1" }, body: JSON.stringify(body) });
let live = null, picking = false, was = null, asked = 0; // live: what comes now. picking: the bar for a new recording is open. was: what was open before it
// What can be recorded with: every camera and microphone that the PC lists, whatever its maker. One of them is enough.
let there = [];
let noted = "";
const note = (text, wait = false, act) => { $("n-text").classList.toggle("wait", wait); if (text) say(text, "bad", act); else if (noted && $("toast").textContent.includes(noted)) say(""); noted = text; }; // a spinner in the bar; what went wrong stands where all messages do
async function lookForDevices() {
  const kept = read("sources", {});
  $("n-again").disabled = $("n-go").disabled = true; note("", true);
  let wrong = "";
  try { const r = await fetch("api/devices"); if (!r.ok) throw new Error(await r.text()); there = await r.json(); } catch (e) { there = []; wrong = e.message; }
  const of = k => there.filter(d => d.kind === k), lists = { sound: of("sound"), heat: of("heat"), camera: [...of("sound").map(d => ({ id: d.id, name: "In the sound camera" })), ...of("camera")] };
  for (const [k, l] of Object.entries(lists)) {
    const e = $("n-" + k);
    e.replaceChildren(...l.map(d => new Option(d.name, d.id)), new Option("Off", "")); e.disabled = !l.length; e.parentElement.classList.toggle("none", !l.length);
    if (k !== "camera") meet(k, l.map(d => d.name)); else meet(k, of("camera").map(d => d.name)); // the camera in the sound camera has no name of its own
    e.value = kept[k] === "" ? "" : (k === "camera" && l.some(d => d.id === kept[k]) && !of("camera").some(d => d.id === kept[k]) ? kept[k] : pickFirst(k, k === "camera" ? of("camera") : l)?.id) ?? (l.some(d => d.id === kept[k]) ? kept[k] : l[0]?.id ?? "");
  }
  const mics = of("mic"), chosen = mics.filter(d => kept.mics?.includes(d.id)), first = pickFirst("mic", mics); meet("mic", mics.map(d => d.name));
  const on = kept.mics && (chosen.length || !kept.mics.length) ? chosen : lists.sound.length ? [] : first ? [first] : mics.slice(0, 1); // with a sound camera no microphone, unless chosen
  $("n-mics").replaceChildren(...mics.map(d => { const l = document.createElement("label"), s = document.createElement("span"), i = document.createElement("input"); l.className = "check"; i.type = "checkbox"; i.value = d.id; i.checked = on.includes(d); s.textContent = s.title = d.name; l.append(i, s); return l; }));
  $("n-again").disabled = false; nameMics();
  if (!picking) return;
  if (there.length) await showLive(); else note(wrong ? sentence(wrong) : "No camera or microphone found.", false, exampleHidden() ? null : ["Open the example", async () => { await shutBar(); openExample(); }]);
}
const sources = () => ({ sound: $("n-sound").value, heat: $("n-heat").value, camera: $("n-camera").value, mics: [...$("n-mics").querySelectorAll("input:checked")].map(i => i.value) });
function nameMics() {
  const all = [...$("n-mics").querySelectorAll("input")], on = all.filter(i => i.checked);
  $("n-mic").disabled = !all.length; $("n-mic").children[1].textContent = on.length > 1 ? `${on.length} microphones` : on[0]?.nextSibling.textContent || "Off"; for (const k of ["sound", "heat", "camera", "mic"]) { const e = $("n-" + k); (k === "mic" ? e : e.parentElement).classList.toggle("off", k === "mic" ? !on.length : !e.value); }
  for (const i of all) i.disabled = !i.checked && on.length >= 4;
  if (!on.length) $("n-mic").style.setProperty("--level", level = 0);
}
function openMics(on) { $("n-mics").hidden = !on; $("n-mic").ariaExpanded = on; }
$("n-mic").onclick = () => openMics($("n-mics").hidden);
addEventListener("pointerdown", e => { if (!e.target.closest?.("#n-mic-of")) openMics(false); }, true);
$("n-mic-of").onkeydown = e => { if (e.key === "Escape" && !$("n-mics").hidden) { e.stopPropagation(); openMics(false); $("n-mic").focus(); } };
const sentence = t => t[0].toUpperCase() + t.slice(1).replace(/\.?$/, ".");
// A device that gave nothing: almost always another app has it. over: the others are shown, so it stands at the top.
function busyScreen(part, over = false) {
  $("busy").hidden = !part; $("busy-again").disabled = false; $("busy-again").textContent = "Try again"; if (!part) return;
  $("busy-what").textContent = `${{ heat: "The heat camera", camera: "The camera", mic: "The microphone" }[part] || "A device"} is busy`;
  $("busy").querySelector("use").setAttribute("href", `#i-${{ heat: "heat", camera: "camera", mic: "mic" }[part] || "live"}`); $("busy").classList.toggle("over", over);
}
$("busy-again").onclick = () => { $("busy-again").disabled = true; $("busy-again").textContent = "Trying..."; if (picking) lookForDevices(); }; // the screen stays until it is known
$("n-again").onclick = lookForDevices;
// Something was plugged in or pulled out while the bar is open.
let plugging = 0;
function plugged() {
  clearTimeout(plugging);
  plugging = setTimeout(async () => {
    if (!picking || live?.saving) return;
    const now = await fetch("api/devices").then(r => r.ok ? r.json() : null).catch(() => null), ids = l => l.map(d => d.id).sort().join();
    if (now && picking && !live?.saving && ids(now) !== ids(there)) lookForDevices();
  }, 900);
}
if (!follows) navigator.mediaDevices?.addEventListener("devicechange", plugged);
// How many seconds before Record are kept too, and whether an alarm may press Record.
const prepare = () => post("api/live/prepare", { past: +$("n-past").value, watching: alarm.record });
$("rec-bar").onchange = e => {
  if (e.target.id === "n-past") { localStorage.setItem("sources", JSON.stringify({ ...read("sources", {}), past: +e.target.value })); prepare(); return; }
  const use = sources(), seen = Object.entries(use).filter(([k]) => k === "mics" || !$("n-" + k).disabled);
  localStorage.setItem("sources", JSON.stringify({ ...read("sources", {}), ...Object.fromEntries(seen) }));
  const named = (k, id) => there.find(d => d.kind === k && d.id === id)?.name; // what was chosen comes first next time
  for (const k of ["sound", "heat", "camera"]) if (e.target.id === "n-" + k && named(k, use[k])) prefer(k, [named(k, use[k])]);
  if (e.target.closest("#n-mics")) prefer("mic", use.mics.map(id => named("mic", id)).filter(Boolean));
  nameMics(); showLive();
};
// Opens the bar. What was open makes room for the live picture and comes back if nothing is recorded.
function newRecording() {
  if (picking || live) return;
  if (busy) { say("Wait until saving is done, or stop it.", "bad"); return; }
  $("library").close();
  if (!rec || rec.name === EXAMPLE || items.some(x => x.name === rec.name)) { openBar(); return; } // it comes back when the bar is closed
  say(`This closes ${$("name").textContent}.`, "ask", ["Live", openBar]);
}
function openBar() {
  if (picking || live || busy) return;
  was = rec?.name || null;
  clear(); picking = true; layout(); resize();
  Object.assign(guard, { ready: true, since: 0, last: 0, made: 0 }); $("n-past").value = String(read("sources", {}).past ?? 0);
  lookForDevices();
}
$("record").onclick = $("new").onclick = newRecording;
// Nothing is open any more.
function clear() {
  if (film.on) setFilm(false); if (editing) setEdit(false); if (aligning) setAligning(false, true); if (twin) setPair(false);
  opening++; mixer.stop(); play(false); sending?.(); pop(null); pickTool(null); say("");
  for (const n of ["sound", "heat", "mix", "floor"]) stage.remove(n);
  stage.setPicture(null); cameraShown = null; held = null;
  paths.sweep(new Set()); rec = null; shapes = []; micAt = null; selected = null; notes = []; tracks = {}; heard = ""; trimmed = null; lanes = null;
  over(); fit($("time")); $("moments").replaceChildren(); $("bar").hidden = true; $("loading").hidden = true;
  $("name").textContent = "File"; history.replaceState(null, "", location.pathname);
  layout(); resize();
}
async function shutBar() { // also when a recording is opened instead
  busyScreen(null); picking = false; openMics(false); asked++; note("");
  await endLive(); if (rec?.live) clear(); layout(); resize();
}
$("n-close").onclick = async () => {
  const name = was; await shutBar();
  const item = items.find(x => x.name === name);
  if (item) openServed(item); else if (name === EXAMPLE) openExample();
};
async function endLive() { const l = live; if (!l) return; l.left = true; if (l.answered) post("api/live/stop"); await l.ended; }
// (Re)starts the live picture with the chosen devices. Nothing is kept yet.
async function showLive() {
  const me = ++asked, use = sources();
  $("n-go").disabled = true; note("", true);
  await endLive();
  if (me !== asked || !picking) return;
  if (!use.sound && !use.heat && !use.camera && !use.mics.length) { busyScreen(null); if (rec) { clear(); picking = true; layout(); } note(""); return; }
  goLive(use);
}
$("n-go").onclick = async () => {
  if (!live || $("n-go").disabled) return;
  $("n-go").disabled = true;
  const r = await post("api/live/record", { seconds: 60 });
  if (!r.ok) { note(await r.text()); $("n-go").disabled = false; }
};
async function goLive(use) {
  let end = null, wrong = "", over;
  const me = live = { saving: false, left: false, answered: false, ended: new Promise(yes => { over = yes; }) };
  try {
    const [a, b] = bandFor === "array" ? band : bandOf.array || [10000, 45000], low = clamp(a, 2000, 46000); await prepare(); const r = await post("api/live/start", { use, band: [low, clamp(b, low + 4000, 50000)] });
    if (!r.ok) throw new Error((await r.text()) || `the server answered ${r.status}`);
    me.answered = true; if (me.left) post("api/live/stop");
    const reader = r.body.getReader();
    let buffer = new Uint8Array(0);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      { const t = performance.now(); perf.reads++; if (perf.read) perf.gap = Math.max(perf.gap, t - perf.read); perf.read = t; }
      const joined = new Uint8Array(buffer.length + value.length);
      joined.set(buffer); joined.set(value, buffer.length); buffer = joined;
      let at = 0;
      while (at + 5 <= buffer.length) {
        const size = new DataView(buffer.buffer, at + 1, 4).getUint32(0, true);
        if (at + 5 + size > buffer.length) break;
        const body = buffer.subarray(at + 5, at + 5 + size);
        if (buffer[at] === 4) end = JSON.parse(new TextDecoder().decode(body));
        else if (!me.left) liveFrame(buffer[at], body);
        at += 5 + size;
      }
      buffer = buffer.slice(at);
    }
    if (!end) throw new Error("the connection stopped early");
    if (end.error) { wrong = end.error; if (end.busy) busyScreen(end.busy); throw new Error(end.error); }
  } catch (e) { wrong = e.message; }
  live = null; over();
  if (me.left) return;
  if (me.guard && end?.name && !wrong) { await caught(end.name); return; }
  if (!me.saving) { if (!end?.busy) busyScreen(null); const busy = !$("busy").hidden; clear(); picking = true; layout(); resize(); if (!busy) note(wrong && sentence(wrong), false, ["Try again", lookForDevices]); return; }
  if (wrong) say(`Recording stopped: ${wrong}`, "bad");
  if (rec?.live && aligning) setAligning(false);
  const front = rec?.live ? stage.at : null, drawn = rec?.live && (rec.aligned || shapes.length || alarm.hi !== null || alarm.lo !== null || alarm.clear !== null) ? { shapes: landed(shapes), made, alarm: { ...alarm }, align: rec.aligned ? { ...align } : undefined } : null;
  if (rec?.live) { rec.live = false; layout(); lanes = null; dirty = true; }
  await list();
  const item = end?.name && items.find(x => x.name === end.name);
  if (item && !end.error) { say("Processing...", "wait"); await openServed(item, drawn, true); if (front !== null && !silent()) slide(front); }
}
// An alarm can press Record while everything is only shown. It looks at what comes, not at what is drawn, so it also works behind other windows.
const guard = { ready: true, since: 0, last: 0, made: 0, at: 0 }, MOST = 10; // recordings made by themselves, then a person has to look
function watchOver() {
  const t = performance.now();
  if (!alarm.record || !live || !rec?.live || t - guard.at < 80) return;
  guard.at = t;
  const bad = ["heat", "sound"].filter(k => armed(k) && count(k)).map(k => broken(count(k) - 1, k)).filter(Boolean).join(", ");
  if (bad) { guard.since ||= t; guard.last = t; } else guard.since = 0;
  if (!rec.look) { if (live.guard && !live.told && t - guard.last > 5000) { live.told = true; post("api/live/stop"); } return; }
  if (!bad && t - guard.last > 1000) guard.ready = true;
  if (!bad || !guard.ready || t - guard.since < 200 || $("n-go").disabled || document.activeElement?.matches("#p-measure input[type=number]")) return; // a number is just being typed
  guard.ready = false; guard.why = bad; live.guard = true; $("n-go").click();
}
async function caught(name) { // what it recorded is in the list, and it goes on
  const body = JSON.stringify({ version: 1, shapes: landed(shapes), made, alarm, notes: [{ t: Math.max(0.01, caughtAt), text: `Alarm: ${guard.why}`.slice(0, 200) }] });
  await list(); if (phone) phone.keep(name, body); else await fetch(place(name), { method: "POST", headers: { "Content-Type": "application/json", "X-Stethotherm": "1" }, body }).catch(() => {});
  const item = items.find(x => x.name === name);
  if (!rec?.live) return;
  rec.look = true; picking = true; layout(); resize();
  say(++guard.made < MOST ? `Alarm. Recorded as ${name.split("/").pop()}.` : `Alarm. ${MOST} recordings were made by themselves. The next one is yours.`, "good", item && ["Open", () => openServed(item)]);
  if (guard.made >= MOST) { alarm.record = false; syncAlarm(); }
  await showLive();
}
let caughtAt = 0; // seconds kept before Record, for the label of the alarm
const AHEAD = 20, STEP = 1; // seconds that are seen before Record is pressed. Then the first one is forgotten, again and again
function rollOn() {
  for (const x of [rec.sound, rec.heat, rec.gram]) x?.drop(STEP);
  if (rec.rows) { const n = STEP * 25 * D.TW; rec.rows.copyWithin(0, n); rec.rows.fill(0, rec.rows.length - n); }
  if (rec.sound) rec.top = rec.sound.peak.reduce((a, v) => Math.max(a, v), 0);
  rec.gone += STEP; now -= STEP; cache = new WeakMap(); shown = ""; lanes = null; stage.layers.floor.texture.needsUpdate = true;
}
function liveFrame(kind, body) {
  if (kind === 1) {
    if (aligning) setAligning(false); // what was moved so far is kept
    const info = JSON.parse(new TextDecoder().decode(body)), keeping = info.recording, before = keeping && info.before || 0, seen = rec?.live ? { ...film.app.snapshot(), view: standing(), both: couple(), shapes, made, alarm, aligned: rec.aligned } : null;
    const has = x => info.parts.includes(x), max = keeping ? info.seconds_max : AHEAD, room = max + 2, mic = info.streams?.length;
    if (keeping && info.band) info.band = band; // it may have been moved since
    begin("live", info, has("sound") ? new D.SoundStream(info, Math.ceil(room * info.sample_rate / 200) * 200) : mic ? new D.MicStream(RATE, room * RATE) : has("heat") ? null : D.noSound(RATE, room), has("heat") ? new D.HeatStream() : null, max);
    Object.assign(rec, { live: true, look: !keeping, gone: 0, begun: performance.now(), loading: false }); emissive(rec.heat);
    if (seen) { ({ shapes, made, alarm } = seen); rec.aligned = seen.aligned; film.app.apply({ ...seen, t: 0, at: seen.both === couple() ? seen.at : stage.at }); markView(seen.view); }
    $("name").textContent = keeping ? "Recording" : "Live";
    if (keeping) { caughtAt = before; rec.before = before; live.saving = true; picking = false; openMics(false); }
    busyScreen(!keeping && info.busy, true); if (keeping || info.busy) note(""); else note(info.missing ? sentence(info.missing) : ""); $("n-go").disabled = false; syncSteps(); layout(); resize();
    return;
  }
  if (!rec?.live) return;
  if (kind === 6 && rec.look) showLevel(body);
  if (kind === 2 || kind === 6 && rec.sound?.alone && !rec.sound.none && !body[0]) { // without a sound camera the first microphone is shown. All are kept
    const s = rec.sound, before = s.peak.length;
    s.feed(kind === 6 ? body.slice(1) : body);
    rec.lead = Math.min(rec.lead ?? Infinity, (performance.now() - rec.begun) / 1000 - rec.gone - s.time);
    if (!s.alone && s.maps.length) paths.feed("sound", moment(s.mapTime.at(-1)), () => ({ f: s.maps.at(-1), clear: s.contrast.at(-1) >= +$("quiet").value }));
    for (let i = before; i < s.peak.length; i++) rec.top = Math.max(rec.top, s.peak[i]);
    now = Math.min(s.time, rec.duration);
    if (rec.gram.update(s.mic, s.n) && rec.kind === "sound") stage.layers.floor.texture.needsUpdate = true;
  } else if (kind === 5 && rec.heat) {
    const view = new DataView(body.buffer, body.byteOffset, body.byteLength), t = view.getFloat64(0, true) - rec.gone;
    { const lag = (performance.now() - rec.begun) / 1000 - rec.gone - t; perf.low = Math.min(perf.low, lag); rec.low = Math.min(rec.low ?? Infinity, lag); perf.lag = Math.max(perf.lag, lag - perf.low); } // later than the quickest one
    rec.heat.push(view, 8, 8 + 2 * D.TW * D.TH, t);
    heatRow(rec.heat.frames.length - 1);
    paths.feed("heat", moment(t), () => ({ f: rec.heat.frames.at(-1).slice(), w: D.TW, h: D.TH }));
    if (!rec.sound) now = clamp(t, 0, rec.duration);
    if (rec.kind === "heat") stage.layers.floor.texture.needsUpdate = true;
  } else if (kind === 3) {
    const r = rec;
    const at = (performance.now() - r.begun) / 1000 - (Number.isFinite(r.low) ? r.low : 0), shots = r.recent ||= []; // for Automatic: the heat picture's time
    if (!shots.length || at - shots.at(-1).t >= 0.1) { shots.push({ t: at, when: performance.now() / 1000, b: body.slice() }); while (shots[0].t < at - 12) shots.shift(); }
    createImageBitmap(new Blob([body.slice()], { type: "image/jpeg" })).then(b => { if (r.newest && r.newest !== held) r.newest.close(); r.newest = b; dirty = true; }, () => {});
    paths.feed("camera", performance.now() / 1000, () => ({ jpeg: body.slice() }));
    if (r.sound?.none) now = Math.min(r.sound.until((performance.now() - r.begun) / 1000 - r.gone).time, r.duration);
  }
  if (rec.look && now >= AHEAD - 0.1) rollOn();
  watchOver();
  dirty = true;
}
let level = 0; // the loudest microphone, on its button
function showLevel(body) {
  const v = new DataView(body.buffer, body.byteOffset + 1, body.byteLength - 1); let top = 0;
  for (let i = 0; i + 1 < v.byteLength; i += 8) top = Math.max(top, Math.abs(v.getInt16(i, true)));
  level = Math.max(level * 0.85, clamp(1 + Math.log10(Math.max(top, 1) / 32768) / 3, 0, 1)); $("n-mic").style.setProperty("--level", level.toFixed(2));
}
const sendBand = () => rec.sound?.alone || post("api/live/band", { band }).then(async r => { if (!r.ok) say(await r.text(), "bad"); }, () => {});

// ---------- controls ----------
function seek(t) {
  if (!rec || rec.live) return;
  now = clamp(t, 0, rec.duration); if (editing) editor.refresh();
  if (playing) { startSound(); last = 0; }
  dirty = true;
}
function play(on) {
  if (on) film.play(false);
  if (on && (!rec || rec.live)) return;
  if (on && (now >= until() - 0.05 || now < since())) now = since();
  playing = on;
  startSound();
  last = 0; dirty = true;
  layout();
}
function layout() {
  const is = rec?.live ? "stop" : playing || film.playing ? "pause" : "play", live = !!rec?.live, still = !rec || live, both = !!(rec?.sound && rec.heat), heard = !!rec?.sound && !silent() && stage.at < 1, saving = !!rec?.live && !rec.look;
  $("play").querySelector("use").setAttribute("href", `#i-${is}`);
  $("play").ariaLabel = { stop: "Stop recording", pause: "Pause", play: "Play" }[is];
  for (const id of ["before", "after"]) $(id).disabled = still || !count();
  off("hear", still || film.on || !heard); off("speed", still || film.on);
  // The column at the right: always as wide, so that the picture stays where it is.
  $("freq").hidden = !rec || film.on || silent() || (small() || low()) && !heard; off("freq", !heard);
  $("scale").hidden = $("under").hidden = !rec || film.on || silent(); $("zero").hidden = $("m-zero").hidden = rec?.kind !== "sound" && !rec?.both; $("m-mic").hidden = !rec?.sound?.alone || rec.live || !(rec.heat || rec.pictures.length); $("trust").hidden = rec?.kind !== "heat"; document.documentElement.style.setProperty("--under", rec?.both ? "124px" : "84px");
  // The tools stay in their places too.
  $("rail").hidden = small() && aligning; off("rail", aligning);
  for (const id of ["r-measure", "r-show", "r-colours", "r-graphs"]) $(id).disabled = !rec;
  for (const id of ["r-find", "r-notes"]) $(id).disabled = still;
  if (twin) for (const id of ["r-find", "r-graphs", "r-notes"]) $(id).disabled = true; // they are about one recording
  for (const id of ["pair-bar", "time-b"]) $(id).hidden = !twin;
  $("r-measure").disabled ||= film.on; $("csv").disabled = $("report").disabled = silent();
  if (silent()) for (const id of ["r-find", "r-measure", "r-colours", "r-graphs"]) $(id).disabled = true;
  $("mode-of").hidden = still || aligning; document.querySelectorAll("[data-film]").forEach(b => {
    const on = b.dataset.film === (film.on ? "1" : editing ? "edit" : twin ? "pair" : ""); b.ariaChecked = on;
    if (on) for (const i of [0, 1]) $("mode-open").children[i].innerHTML = b.children[i].innerHTML;
  });
  if ($("mode-of").hidden) openModes(false);
  $("grip").hidden = !rec || film.on || aligning;
  $("film").hidden = $("film-side").hidden = $("film-add").hidden = !film.on; $("tracks").hidden = $("edit-do").hidden = !editing;
  $("focus").hidden = silent(); off("play", !rec); document.querySelectorAll("[data-focus]").forEach(b => { const k = b.dataset.focus; b.disabled = aligning || (k === "mix" ? !both : !rec?.[k]); b.title = b.title.replace(/ \(not recorded\)$/, "") + (k !== "mix" && rec && !rec[k] ? " (not recorded)" : ""); }); $("align-2").disabled = !rec || !["heat", "camera"].some(lies);
  $("record").hidden = !records() || saving; $("new").hidden = !records() || live || film.on || editing || aligning; $("rec-bar").hidden = !picking; $("transport").hidden = picking; $("pack").disabled = !served || !rec || !isServed(rec.name); $("pack").querySelector("small").textContent = phone ? "Only in the PC program" : rec && !live && !isServed(rec.name) ? "Only for recordings in the list" : ".zip";
  off("saves", still || !count()); $("saves-of").textContent = rec && !live ? `Save ${rec.name.split("/").pop()}` : "Save";
  $("zoom").hidden = !rec; $("rec").hidden = !saving; document.body.classList.toggle("live", saving);
  document.body.classList.toggle("mixed", blended() && !film.on); $("mixmap").hidden = !blended() || film.on || aligning || !!twin;
  syncSteps(); syncFixed(); syncFocus(); reframe();
}
$("play").onclick = () => { if (rec?.live) { if (live?.saving) post("api/live/stop"); } else if (film.on) film.play(!film.playing); else if (rec) play(!playing); else $("library").showModal(); };
$("after").onclick = () => step(1); $("before").onclick = () => step(-1);
// The strongest moment, seen from the front and close.
function toBest() {
  if (!rec || rec.live || film.on || !count()) return;
  play(false); seek(film.app.best() ?? now); selected = null;
  stage.go("front", true); film.app.update(1); closeUp(0.45);
}
$("speed").onchange = e => { speed = +e.target.value; startSound(); last = 0; e.target.blur(); };
for (const [id, k] of [["z-in", 1.35], ["z-out", 1 / 1.35]]) $(id).onclick = () => { stage.zoomBy(k); markView(""); dirty = true; };
$("listen").onclick = () => { listening = !listening; $("listen").ariaPressed = listening; if (listening && band[1] - band[0] > 16000) say(`You hear ${(band[0] / 1000).toFixed(0)} to ${(band[0] / 1000 + 16).toFixed(0)} kHz.`); if (listening && !playing) play(true); else { startSound(); last = 0; } };
$("which").onchange = e => { hearThis(e.target.value); startSound(); last = 0; e.target.blur(); };
$("turn").onclick = () => { stage.setTurn((stage.turn + 1) % 4); dirty = true; };
document.querySelectorAll("[data-view]").forEach(b => { b.onclick = () => view(b.dataset.view); });
const fromTop = () => { const e = stage.pose.from; return e[1] / Math.hypot(...e) > 0.9; };
let seenFrom = "3d", stands = "3d";
const standing = () => stands; // "" when turned or zoomed by hand
const pressView = v => { if (seenFrom === v && pressed === v) return; seenFrom = pressed = v; document.querySelectorAll("[data-view]").forEach(b => { b.ariaPressed = b.dataset.view === v; }); };
let pressed = "";
const markView = v => { stands = v; if (v) pressView(v); };
// Turned by hand, or moved by a video: the button tells which of the three it is now.
const nameView = () => { if (!stands && !stage.move) pressView(fromTop() ? "top" : stage.raise < 0.02 ? "front" : "3d"); };
$("z-all").onclick = () => view(seenFrom); // the whole picture again
$("open").onclick = () => { $("library").showModal(); };
document.querySelectorAll("dialog").forEach(d => {
  d.autofocus = true; d.tabIndex = -1; // nothing in it starts with a frame around it
  d.querySelector("[data-close]").onclick = () => d.close();
  d.addEventListener("close", () => document.activeElement?.blur());
  d.addEventListener("click", e => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); } });
});
for (const b of document.querySelectorAll("#saves button")) b.addEventListener("click", () => $("library").close());
document.querySelectorAll("#p-show select, #p-show input, #under select").forEach(e => e.addEventListener("input", () => { dirty = true; }));
const UNITS = { quiet: " dB" };
for (const id of Object.keys(UNITS)) {
  const update = () => { $(id).nextElementSibling.textContent = $(id).value + UNITS[id]; };
  $(id).addEventListener("input", update);
  update();
}
// ---------- layers, colours, enhancing, comparing, alarm ----------
const LAYERS = ["picture", "floor"], faded = { ...stage.look };
function syncLayers() {
  for (const n of LAYERS) {
    const on = stage.look[n] > 0.01;
    $("fade-" + n).value = on ? Math.round(stage.look[n] * 100) : 0;
  }
  for (const n of ["heat", "sound"]) { const no = rec && (!rec[n] || n === "sound" && silent()); off("show-" + n, no); $("why-" + n).textContent = no ? "not recorded" : ""; }
  $("spread").value = Math.round(stage.look.spread * 100); $("height").value = Math.round(stage.height * 100);
}
const blink = n => fade(n, stage.look[n] > 0.01 ? 0 : faded[n]); // off, and back as it was
function fade(n, v) { stage.look[n] = clamp(v, 0, 1); if (v > 0.01) faded[n] = stage.look[n]; syncLayers(); dirty = true; }
for (const n of LAYERS) {
  $("fade-" + n).oninput = e => fade(n, e.target.value / 100);
}
$("spread").oninput = e => { stage.look.spread = e.target.value / 100; dirty = true; };
$("height").oninput = e => { stage.height = e.target.value / 100; dirty = true; };

const storeTone = () => localStorage.setItem("tone", JSON.stringify(tone));
let target = "heat"; // which palette the swatches set
const BACK = ", reversed"; // the end of the name of a palette turned round
const chip = (text, f) => { const b = document.createElement("button"); b.className = "chip"; b.textContent = text; b.onclick = () => { f(); storeTone(); syncColours(); dirty = true; }; return b; };
function syncColours() {
  const heat = rec?.kind === "heat" && !blended();
  if (blended()) target = "mix"; else if (target !== "second" || !tone.dual || !heat) target = rec?.kind || "heat";
  const duo = target === "mix" && !!recipe().duo, part = duo ? "pair" : target, back = !duo && tone[part].endsWith(BACK), plain = back ? tone[part].slice(0, -BACK.length) : tone[part], add = (a, b) => { const [x, y] = fromHex([a, b]); return `linear-gradient(90deg, ${a} 25%, rgb(${x.map((v, i) => Math.min(255, v + y[i]))}) 42% 58%, ${b} 75%)`; };
  $("swatches").replaceChildren(...["Your own", ...Object.keys(duo ? PAIRS : PALETTES).filter(n => !n.endsWith(BACK))].map(n => {
    const b = document.createElement("button");
    b.className = "swatch"; b.title = b.ariaLabel = n; b.style.background = duo ? add(...(n === "Your own" ? tone.pairOwn : PAIRS[n])) : gradient(stopsOf(n === "Your own" || !back ? n : n + BACK)); b.ariaPressed = plain === n;
    b.onclick = () => { tone[part] = duo || n === "Your own" || !back ? n : n + BACK; storeTone(); syncColours(); syncMix(); dirty = true; };
    return b;
  }));
  $("c-name").textContent = plain; off("c-turn", duo); $("c-back").checked = back;
  $("c-back").onchange = e => { if (tone[part] === "Your own") { tone.own.reverse(); e.target.checked = false; } else tone[part] = plain + (e.target.checked ? BACK : ""); storeTone(); syncColours(); dirty = true; };
  $("c-own").hidden = tone[part] !== "Your own";
  if (duo) $("c-own").replaceChildren(...["Warm", "Loud"].map((word, i) => { const l = document.createElement("label"), e = document.createElement("input"); e.type = "color"; e.value = tone.pairOwn[i]; e.oninput = () => { tone.pairOwn[i] = e.value; storeTone(); syncMix(); dirty = true; }; l.className = "check"; l.append(e, word); return l; }));
  else $("c-own").replaceChildren(...tone.own.map((c, i) => { const e = document.createElement("input"); e.type = "color"; e.value = c; e.ariaLabel = `Colour ${i + 1}`; e.oninput = () => { tone.own[i] = e.value; storeTone(); dirty = true; }; return e; }),
    ...(tone.own.length < 7 ? [chip("Add", () => tone.own.push("#ffffff"))] : []), ...(tone.own.length > 2 ? [chip("Remove", () => tone.own.pop())] : []));
  $("c-steps").value = tone.steps; $("c-bend").value = tone.bend * 100; $("c-dual").checked = tone.dual;
  off("c-two", !heat); off("c-part", !tone.dual); off("c-flat", duo);
  $("c-what").textContent = { heat: "Heat", sound: "Sound", mix: duo ? "Warm and loud" : "Mix", second: "Heat, above the line" }[target];
  document.querySelectorAll("[data-part]").forEach(b => { b.ariaPressed = (b.dataset.part === "second") === (target === "second"); });
}
$("c-steps").oninput = e => { tone.steps = +e.target.value < 2 ? 0 : +e.target.value; storeTone(); dirty = true; };
$("c-bend").oninput = e => { tone.bend = e.target.value / 100; storeTone(); dirty = true; };
$("c-dual").onchange = e => { tone.dual = e.target.checked; tone.split = null; target = tone.dual ? "second" : "heat"; storeTone(); syncColours(); dirty = true; };
document.querySelectorAll("[data-part]").forEach(b => { b.onclick = () => { target = b.dataset.part === "second" ? "second" : "heat"; syncColours(); }; });

function enhance() {
  better = (better + 1) % BETTER.length;
  $("r-better").ariaPressed = better > 0; $("r-better").lastElementChild.textContent = better ? `Sharpen: ${BETTER[better].name}` : "Sharpen";
  say(better ? "Less noise, sharper edges. Values still come from the recorded pixels." : "Recorded pixels."); dirty = true;
}
// Shows what changed since this moment: the average of up to five frames becomes zero.
function compare() {
  if (!rec?.heat?.frames.length) return;
  if (rec.zero) { rec.zero = rec.zeroAt = null; say(""); }
  else {
    const i = frameNow(), from = Math.max(0, i - 4), z = new Float32Array(D.TW * D.TH);
    for (let k = from; k <= i; k++) { const f = rec.heat.frames[k]; for (let p = 0; p < z.length; p++) z[p] += f[p] / (i - from + 1); }
    rec.zero = z; rec.zeroAt = now;
    if (rec.kind !== "heat") focus("heat");
  }
  rezero();
}
function rezero() {
  $("r-compare").ariaPressed = !!rec.zero; $("r-before").value = typeof rec.zeroAt === "string" ? rec.zeroAt : ""; syncFixed();
  rec.span = null; cache = new WeakMap(); lanes = null; dirty = true;
}
const changedSince = () => typeof rec.zeroAt === "string" ? `Change from ${rec.zeroAt.split("/").pop()}` : `Change since ${rec.zeroAt.toFixed(1)} s`;
// Before and after: the average of another recording becomes zero.
async function earlier(name) {
  const mine = rec, item = items.find(x => x.name === name);
  if (!item) { if (rec.zero) compare(); return; }
  say("Reading the other recording...");
  try {
    const part = async p => { const r = await fetch(`api/file/${name.split("/").map(encodeURIComponent).join("/")}/${p}`); if (!r.ok) throw new Error(`the answer was ${r.status}`); return new Uint8Array(await r.arrayBuffer()); };
    const h = D.decodeHeat(await part("thermal"));
    if (rec !== mine) return;
    if (!h.frames.length) throw new Error("it has no heat pictures");
    const real = f => f.map(v => v * h.slope + h.offset), old = real(A.mean(h.frames, h.frozen)), { slope, offset } = rec.heat, own = A.mean(rec.heat.frames, rec.heat.frozen).map(v => v * slope + offset);
    const { dx, dy, fit } = A.movedBy(old, own, D.TW, D.TH), alike = fit >= ALIKE, zero = alike && (dx || dy) ? A.shifted(old, D.TW, D.TH, dx, dy) : old;
    rec.zero = zero.map(v => (v - offset) / slope); rec.zeroAt = name;
    if (rec.kind !== "heat") focus("heat");
    say(alike ? `Change from the average of ${name.split("/").pop()}.${dx || dy ? ` That one was moved by ${Math.round(Math.hypot(dx, dy))} pixels to fit.` : ""} Each recording can be 2 °C off, so small differences mean nothing.` : "These two do not look alike: the camera stood elsewhere, or much has changed. The differences may mean nothing.", alike ? "" : "bad");
  } catch (e) { console.error(e); say(`Could not compare: ${e.message}`, "bad"); }
  if (rec === mine) rezero();
}
const ALIKE = 0.5; // how well the edges of two recordings must fit on each other
$("r-before").onchange = e => earlier(e.target.value);
function syncBefore() { // the others that have heat
  const others = rec?.heat && !rec.live ? items.filter(x => x.name !== rec.name && x.parts.includes("thermal")) : [], s = $("r-before");
  s.replaceChildren(...[["", "No recording"], ...others.map(x => [x.name, x.name.split("/").pop()])].map(([v, t]) => { const o = document.createElement("option"); o.value = v; o.textContent = t; return o; }));
  s.value = typeof rec?.zeroAt === "string" ? rec.zeroAt : ""; s.parentElement.hidden = !others.length;
}

// Who watches a layer: null is the whole picture, then every place with a limit. A microphone cannot tell one place from another.
const alarmOf = s => s ? s.alarm : alarm;
const watchers = kind => !rec?.[kind] || kind === "heat" && rec.zero ? [] : [null, ...shapes].filter(s => kind === "heat" ? alarmOf(s).hi !== null || alarmOf(s).lo !== null : alarmOf(s).clear !== null && !(s && rec.sound.alone));
const sets = n => +n.toFixed(1); // a limit without needless zeros
const latest = (i, n) => rec.live && i >= n && i - n < 25 ? n - 1 : i; // in Live a moving place is measured a moment later
// Is the alarm of one of them broken at frame i? Returns what to say, or "".
function brokenBy(s, i, kind) {
  const a = alarmOf(s), name = s ? `${s.name} ` : "";
  if (s && s === grab?.s) return ""; // being changed
  if (kind === "sound") {
    if (!s) return (rec.sound.over || rec.sound.contrast)[i] >= a.clear ? `Sound ${a.clear} dB above ${rec.sound.over ? "usual" : "the rest"} or more` : "";
    const { max } = series(s, "sound"); i = latest(i, max.length);
    return dB(max[i] / rec.sound.peak[i]) + rec.sound.contrast[i] >= a.clear ? `${name}${a.clear} dB above the rest or more` : "";
  }
  const c = s && series(s, "heat"); if (c) i = latest(i, c.max.length);
  const [lo, hi] = c ? [c.min[i], c.max[i]] : rec.heat.range[i];
  return a.hi !== null && celsius(hi) > a.hi ? `${name}over ${sets(a.hi)} °C` : a.lo !== null && celsius(lo) < a.lo ? `${name}under ${sets(a.lo)} °C` : "";
}
// Both layers are watched, whichever is in front.
const broken = (i, kind = rec.kind) => watchers(kind).map(s => brokenBy(s, i, kind)).filter(Boolean).join(", ");
const armed = (kind = rec.kind) => watchers(kind).length > 0;
const alarms = (kind = rec.kind) => armed(kind) ? A.periods(count(kind), i => timeOf(i, kind), i => broken(i, kind)) : [];
let beeped = 0, ringing = "";
const rings = new Set(); // whose alarm is broken now; null: of the whole picture
// The bell: how many times an alarm was broken, red while it is. Every stretch is worked out again at most twice a second.
const rung = { key: "", at: 0, list: [] };
function rungNow(t) {
  const key = JSON.stringify([rec.name, alarm, !!rec.zero, shapes.map(s => [s.name, s.alarm])]);
  if (key === rung.key && t - rung.at < 500) return rung.list;
  rung.key = key; rung.at = t;
  rung.list = ["heat", "sound"].filter(k => armed(k) && count(k)).flatMap(k => watchers(k).flatMap(s => A.periods(count(k), i => timeOf(i, k), i => brokenBy(s, i, k)).map(([a, b]) => ({ a, b, kind: k, text: brokenBy(s, indexNear(a, k), k) })))).sort((x, y) => x.a - y.a);
  return rung.list;
}
function watch(t) {
  const on = !!rec && ["heat", "sound"].some(k => armed(k) && count(k)), bell = $("alert");
  rings.clear();
  const text = on ? ["heat", "sound"].filter(k => count(k)).flatMap(k => watchers(k).map(s => { const told = brokenBy(s, indexNear(now, k), k); if (told) rings.add(s); return told; })).filter(Boolean).join(", ") : "";
  if (text && text !== ringing) $("alert-say").textContent = `Alarm: ${text}`;
  ringing = text;
  bell.hidden = !on;
  if (!on) return;
  const n = rungNow(t).length, label = text ? `Alarm now: ${text}. Broken ${n} ${n === 1 ? "time" : "times"}` : `Alarm: broken ${n} ${n === 1 ? "time" : "times"}`;
  bell.classList.toggle("now", !!text);
  if (bell.lastChild.textContent !== (n ? String(n) : "")) bell.lastChild.textContent = n ? n : "";
  if (bell.ariaLabel !== label) { bell.ariaLabel = label; bell.title = label; }
  if (!text) return;
  if (alarm.beep && (playing || rec.live) && t - beeped > 700) {
    beeped = t; audio ??= new AudioContext();
    const o = audio.createOscillator(), v = audio.createGain();
    o.frequency.value = 880; v.gain.setValueAtTime(0.12, audio.currentTime); v.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.18);
    o.connect(v).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.2);
  }
}
// A tap on the bell lists every time it was broken, the newest first. In a recording a line goes there.
$("alert").onclick = e => {
  if (!rec) return;
  const list = rungNow(performance.now()).slice(-30).reverse(), end = Math.max(...["heat", "sound"].filter(k => count(k)).map(k => timeOf(count(k) - 1, k)));
  const when = ({ a, b }) => rec.live ? (end - b < 0.5 ? "Now" : `${Math.round(end - a)} s ago`) : b - a >= 0.3 ? `${a.toFixed(1)} to ${b.toFixed(1)} s` : `At ${a.toFixed(1)} s`;
  const r = $("alert").getBoundingClientRect();
  openHere(r.left + r.width / 2, r.bottom + 4, [...(list.length ? list.map(x => ["alarm", `${when(x)}: ${x.text.replace(/^./, c => c.toUpperCase())}`, () => { if (!rec.live) { play(false); seek(x.a); } }, rec.live ? end - x.b < 0.5 : now >= x.a && now <= x.b + 0.2]) : [["alarm", "Not broken yet", () => {}]]), "-",
    ["measure", "Alarm settings", () => openPlace(null, true)]], !e.detail, false);
};

// ---------- labels on the time line ----------
// The strongest moment of the strongest second. Sound without a clear place does not count.
function strongest(kind) {
  const s = rec.sound, [t, v] = kind === "sound" ? [s.mapTime, Array.from(s.peak, (x, i) => s.alone || s.contrast[i] >= +$("quiet").value ? x : 0)] : [rec.heat.times, rec.heat.range.map(x => x[1])], n = Math.min(25, v.length);
  let sum = 0, top = -Infinity, at = 0;
  v.forEach((x, i) => { sum += x - (i >= n ? v[i - n] : 0); if (i >= n - 1 && sum > top && t[i] >= since() && t[i] <= until()) { top = sum; at = i; } });
  for (let k = at, i = Math.max(0, at - n + 1); i <= k; i++) if (v[i] > v[at]) at = i;
  return kind === "sound" && !v[at] ? null : t[at];
}
let moments = [], placedFor = "";
function findMoments() { // the most important first
  const out = [], add = (t, text, kind, focus = null, icon = kind) => { if (Number.isFinite(t)) out.push({ t, text, kind, focus, icon }); };
  for (const n of notes) add(n.t, n.text, "note");
  for (const kind of ["heat", "sound"]) if (armed(kind) && count(kind)) for (const [a] of alarms(kind)) add(a, kind === "sound" ? "Sound alarm" : "Heat alarm", "alarm", kind);
  if (rec.heat?.frames.length) {
    const h = rec.heat, cold = h.range.reduce((a, x, i) => x[0] < h.range[a][0] ? i : a, 0), hot = strongest("heat");
    add(hot, `Hottest, ${celsius(h.range[indexAt(h.times, hot)][1]).toFixed(1)} °C`, "heat", "heat", "hottest");
    add(h.times[cold], `Coldest, ${celsius(h.range[cold][0]).toFixed(1)} °C`, "cold", "heat", "coldest");
  }
  if (rec.sound?.peak.length && !silent()) {
    const best = strongest("sound"), s = rec.sound;
    add(best ?? NaN, "Loudest", "sound", "sound", "loudest");
    for (const [a, b] of rec.events) {
      let top = -1;
      for (let i = Math.max(0, indexAt(s.mapTime, a)); i < s.peak.length && s.mapTime[i] <= b; i++) if (top < 0 || s.peak[i] > s.peak[top]) top = i;
      if (top >= 0 && !(Math.abs(s.mapTime[top] - best) < 0.3)) add(s.mapTime[top], `Loud, ${dB(rec.top / s.peak[top]).toFixed(0)} dB below the loudest`, "sound", "sound", "loud");
    }
  }
  return out.filter(m => m.t >= since() && m.t <= until()).sort((a, b) => (b.kind === "note") - (a.kind === "note") || (b.focus === rec.kind) - (a.focus === rec.kind)); // the layer in front gets its place first
}
// What a label says, above it. On a touch screen for a moment after the tap.
function tellMoment(m, e) {
  const t = $("tip"), r = m.b.getBoundingClientRect();
  t.hidden = false; t.textContent = `${m.text}\n${m.t.toFixed(1)} s`;
  t.style.left = clamp(r.left + r.width / 2 - t.offsetWidth / 2, 6, innerWidth - t.offsetWidth - 6) + "px"; t.style.top = r.top - t.offsetHeight - 8 + "px";
  clearTimeout(toldAt); if (e?.pointerType === "touch") toldAt = setTimeout(() => { t.hidden = true; }, 2200);
}
let toldAt = 0;
// An icon for each label, notes with their words. What does not fit beside the ones before it becomes a dot.
function placeMoments() {
  const host = $("moments"), W = host.clientWidth, off = !rec || rec.live || film.on || editing || !count(), key = off ? "" : JSON.stringify([rec.name, W, FONT, MOMENT.sound, trimmed, rec.heat?.times[0], notes, alarm, !rec.zero, shapes.map(s => s.alarm), $("quiet").value]);
  if (key !== placedFor) {
    placedFor = key; moments = off ? [] : findMoments();
    host.replaceChildren(...moments.map(m => {
      const b = m.b = document.createElement("button");
      b.innerHTML = `<svg aria-hidden="true"><use href="#i-${m.icon}"/></svg>`; b.ariaLabel = `${m.text}, ${m.t.toFixed(1)} s`; b.style.setProperty("--c", MOMENT[m.kind]);
      if (m.kind === "note") { m.note = notes.find(n => n.t === m.t && n.text === m.text); b.append(m.text.length > 26 ? m.text.slice(0, 25) + "…" : m.text); }
      b.onclick = e => { visit(m); tellMoment(m, e); }; b.ondblclick = () => lookAt(m);
      b.onpointerenter = b.onfocus = () => tellMoment(m); b.onpointerleave = b.onblur = e => { if (e.pointerType !== "touch") $("tip").hidden = true; };
      return b;
    }));
    const taken = [], free = (a, b) => taken.every(([c, d]) => b < c || a > d);
    for (const m of moments) {
      const x = xOf(m.t, W), w = m.b.offsetWidth, left = clamp(x - 15, 0, Math.max(0, W - w)), dot = clamp(x - 9, 0, W - 18);
      if (free(left, left + w + 4)) { m.b.style.left = left + "px"; taken.push([left, left + w + 4]); }
      else if (free(dot, dot + 18)) { m.b.className = "dot"; m.b.textContent = ""; m.b.style.left = dot + "px"; taken.push([dot, dot + 18]); }
      else m.b.hidden = true;
    }
    moments.sort((a, b) => a.t - b.t);
  }
  for (const m of moments) m.b.ariaCurrent = Math.abs(m.t - now) < 0.03;
}
function visit(m) {
  if (busy) return;
  play(false);
  if (m.focus && stage.shown(m.focus) < 0.05) glide(0.5);
  seek(m.t);
}
// A double click on a label: a note is shown in the list, the others bring the place itself close.
function lookAt(m) {
  if (busy) return;
  if (m.kind === "note") {
    if ($("p-notes").hidden) pop("r-notes");
    const d = [...$("notes").children].find(x => x.note === m.note);
    d?.scrollIntoView({ block: "nearest" }); d?.animate([{ background: "var(--veil2)" }, { background: "var(--veil2)", offset: 0.6 }, { background: "transparent" }], 1800);
    return;
  }
  selected = null; $("tip").hidden = true;
  if (m.focus && rec.kind !== m.focus && !(rec.both && m.focus === "sound")) focus(m.focus);
  stage.go("front", true); film.app.update(1);
  const loud = views.sound.list[0], spot = m.focus === "heat" ? views.heat?.[m.kind === "cold" ? "cold" : "hot"] : loud && { u: (loud.c + 0.5) / D.COLS, v: (loud.r + 0.5) / D.ROWS };
  if (spot) stage.zoomTo(spot.u, spot.v, m.focus, 0.45);
  markView(""); dirty = true;
}
const step = way => { if (film.on) { film.jump(way); return; } const m = way > 0 ? moments.find(x => x.t > now + 0.05) : moments.findLast(x => x.t < now - 0.05); if (m) visit(m); };

const usual = n => { const [lo, hi] = rec?.heat?.frames.length ? absolute() : [15, 40]; return Math.round({ hi: lo + (hi - lo) * 0.8, lo: lo + (hi - lo) * 0.05, clear: 10 }[n]); }; // a first value for an alarm
const goal = () => opened && opened !== "whole" ? opened.alarm : alarm; // whose limits the panel shows
function syncAlarm() {
  const a = goal(), place = a !== alarm;
  for (const n of ["hi", "lo", "clear"]) { $("a-" + n).checked = a[n] !== null; if (document.activeElement !== $("v-" + n)) $("v-" + n).value = a[n] ?? ""; $("v-" + n).placeholder = usual(n); }
  $("a-beep").checked = alarm.beep; $("a-record").checked = alarm.record; $("a-record-of").hidden = !records();
  off("a-heat", !rec?.heat); off("a-sound", !rec?.sound); $("a-sound").hidden = place && !!rec?.sound?.alone;
  $("a-title").textContent = place ? "Alarm for this place" : "Alarm for the whole picture";
}
const alarmChanged = () => { lanes = null; dirty = true; syncAlarm(); layout(); keep(); };
for (const n of ["hi", "lo", "clear"]) {
  $("a-" + n).onchange = e => { goal()[n] = e.target.checked ? usual(n) : null; alarmChanged(); };
  $("v-" + n).oninput = e => { if (Number.isFinite(e.target.valueAsNumber)) { goal()[n] = e.target.valueAsNumber; alarmChanged(); } };
}
$("a-beep").onchange = e => { alarm.beep = e.target.checked; keep(); };
$("a-record").onchange = e => { alarm.record = e.target.checked; keep(); if (live) prepare(); };

// ---------- filters and the fixed scale ----------
const first = n => { const [lo, hi] = absolute(); return Math.round(n === "lo" ? (lo + hi) / 2 : hi); };
function syncFilter() {
  for (const n of ["lo", "hi"]) { $("g-" + n).checked = filter[n] !== null; if (document.activeElement !== $("h-" + n)) $("h-" + n).value = filter[n] ?? ""; if (rec?.heat?.frames.length) $("h-" + n).placeholder = first(n); }
  $("g-moved").checked = filter.moved; $("g-inside").checked = filter.inside; $("g-cut").checked = filter.cut;
  document.querySelectorAll("[data-style]").forEach(b => { b.ariaPressed = +b.dataset.style === filter.style; });
  $("r-show").ariaPressed = filter.lo !== null || filter.hi !== null || filter.moved || filter.inside || filter.style > 0;
}
const filtered = () => { syncFilter(); dirty = true; };
for (const n of ["lo", "hi"]) {
  $("g-" + n).onchange = e => { filter[n] = e.target.checked ? first(n) : null; filtered(); };
  $("h-" + n).oninput = e => { if (Number.isFinite(e.target.valueAsNumber)) { filter[n] = e.target.valueAsNumber; filtered(); } };
}
$("g-moved").onchange = e => { filter.moved = e.target.checked; filtered(); };
$("g-inside").onchange = e => { filter.inside = e.target.checked; if (filter.inside && !shapes.some(s => !flatType(s))) say("No boxes or circles yet. The whole picture shows until there is one."); filtered(); };
$("g-cut").onchange = e => { filter.cut = e.target.checked; filtered(); };
document.querySelectorAll("[data-style]").forEach(b => { b.onclick = () => { filter.style = +b.dataset.style; filtered(); }; });
const only = (lo, hi) => { Object.assign(filter, { lo, hi }); filtered(); };
$("g-skin").onclick = () => only(29, 38);
$("g-hot").onclick = () => { const [lo, hi] = absolute(); only(Math.round((lo + (hi - lo) * 0.85) * 10) / 10, null); };
$("g-cold").onclick = () => { const [lo, hi] = absolute(); only(null, Math.round((lo + (hi - lo) * 0.12) * 10) / 10); };
$("g-all").onclick = () => { Object.assign(filter, { lo: null, hi: null, moved: false, inside: false, style: 0 }); filtered(); };

function syncFixed() {
  $("m-zero").textContent = !rec?.sound ? "" : fixed.on && fixed.sound ? "0 dB: the level at which the colours were locked" : "0 dB: the loudest sound of this recording";
  $("lock").ariaPressed = $("k-on").checked = fixed.on;
  $("lock-text").textContent = twin ? "Same colours for both" : rec?.zero && rec.kind === "heat" ? changedSince() : !fixed.on ? "Colours: automatic" : rec?.kind === "sound" ? (fixed.sound ? "Sound colours locked" : "Colours: automatic") : `Locked ${fixed.lo} to ${fixed.hi} °C`;
  off("k-set", !fixed.on || rec && !rec.heat);
  off("trail", !rec?.heat || rec.live);
  for (const n of ["lo", "hi"]) if (document.activeElement !== $("k-" + n)) $("k-" + n).value = fixed[n];
  off("lock", !!twin); if (!twin) localStorage.setItem("scale", JSON.stringify(fixed)); lanes = null; dirty = true;
}
function takeLoud() { Object.assign(fixed, { sound: rec.top, shown: loudShown() }); } // for values, and for colours
function takeRange() {
  if (rec?.heat?.frames.length && !rec.zero) { const [lo, hi] = rec.span || absolute(); Object.assign(fixed, { lo: Math.floor(lo), hi: Math.ceil(hi), set: true }); }
  if (rec?.sound && rec.top) takeLoud();
}
$("k-fit").onclick = () => { takeRange(); syncFixed(); };
function lockScale(on) {
  if (on && !fixed.set) takeRange(); // the first time. Later the same range comes back
  if (on) fixed.range = range;
  if (on && !fixed.sound && rec?.sound && rec.top) takeLoud();
  fixed.on = on;
  if (rec) rec.span = null;
  syncFixed();
}
$("lock").onclick = () => rec?.zero && rec.kind === "heat" ? compare() : lockScale(!fixed.on); // while comparing it leads back
$("k-on").onchange = e => lockScale(e.target.checked);
for (const n of ["lo", "hi"]) $("k-" + n).oninput = e => { const v = e.target.valueAsNumber; if (Number.isFinite(v) && (n === "lo" ? v < fixed.hi : v > fixed.lo)) { fixed[n] = v; syncFixed(); } };

const POPS = { "r-find": "p-find", "r-measure": "p-measure", "r-show": "p-show", "r-colours": "p-colours", "r-graphs": "p-graphs", "r-notes": "p-notes", "looks-open": "looks" };
const popped = () => Object.values(POPS).some(p => !$(p).hidden), covered = () => small() && popped() && !finding(); // on a phone a panel lies on the picture
function pop(id) { // opens the panel of this tool, or closes it
  for (const [b, p] of Object.entries(POPS)) { const on = b === id && $(p).hidden; $(p).hidden = !on; $(b).ariaExpanded = on; }
  document.body.classList.toggle("popped", popped());
  if (id) { syncLayers(); syncColours(); syncAlarm(); syncFilter(); syncFixed(); listed = ""; }
  if (id === "r-notes") listNotes();
  if (id === "looks-open") showStyle();
  if (id === "r-find" && finding()) lookAround();
  resize(); dirty = true;
}
for (const b of Object.keys(POPS)) $(b).onclick = () => pop(b);
document.querySelectorAll("[data-shut]").forEach(b => { b.onclick = () => pop(null); });
$("view").addEventListener("pointerdown", () => { if (covered()) pop(null); });
document.querySelectorAll("[data-tool]").forEach(b => { b.onclick = () => pickTool(b.dataset.tool); });
// What you do: a small list under one button.
function openModes(on) {
  if ($("mode-list").hidden === !on) return;
  $("mode-list").hidden = !on; $("mode-open").ariaExpanded = on;
  if (on) document.querySelector('[data-film][aria-checked="true"]')?.focus(); else if ($("mode-list").contains(document.activeElement)) $("mode-open").focus();
}
$("mode-open").onclick = () => openModes($("mode-list").hidden);
addEventListener("pointerdown", e => { if (!$("mode-of").contains(e.target)) openModes(false); }, true);
$("mode-of").onkeydown = e => {
  const all = [...document.querySelectorAll("[data-film]")], i = all.indexOf(document.activeElement), step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (e.key === "Escape" && !$("mode-list").hidden) openModes(false); else if (step) { openModes(true); all[(i + step + all.length) % all.length].focus(); } else return;
  e.preventDefault(); e.stopPropagation();
};
// How high the time line is: one height for the curves, one for the tracks. Kept on this device.
const HIGH = { time: [52, 420], tracks: [96, 640] }, highs = read("heights", {}), highOf = () => editing ? "tracks" : "time";
function setHigh(v) {
  const k = highOf(), [lo, hi] = HIGH[k];
  if (v === null) delete highs[k]; else highs[k] = Math.round(clamp(v, lo, Math.max(lo, Math.min(hi, innerHeight * 0.6))));
  localStorage.setItem("heights", JSON.stringify(highs)); wearHigh(); lanes = null; resize(false); dirty = true;
}
function wearHigh() { for (const k in HIGH) if (highs[k]) document.documentElement.style.setProperty(`--${k}-high`, Math.min(highs[k], innerHeight * 0.6) + "px"); else document.documentElement.style.removeProperty(`--${k}-high`); editor.refresh(true); }
{
  const g = $("grip"), size = () => $(highOf()).offsetHeight; let from = null;
  g.onpointerdown = e => { if (e.button) return; from = [e.clientY, size()]; g.setPointerCapture(e.pointerId); e.preventDefault(); };
  g.onpointermove = e => { if (from) setHigh(from[1] + from[0] - e.clientY); };
  g.onpointerup = g.onpointercancel = () => { from = null; };
  g.ondblclick = () => setHigh(null);
  g.onkeydown = e => { const d = { ArrowUp: 16, ArrowDown: -16 }[e.key]; if (d) { setHigh(size() + d); e.preventDefault(); e.stopPropagation(); } };
}
document.querySelectorAll("[data-film]").forEach(b => { b.onclick = () => { openModes(false); if ($("toast-do").hidden) say(""); if (b.dataset.film === "pair") setPair(true); else if (twin && !b.dataset.film) setPair(false); else if (b.dataset.film === "edit") setEdit(true); else if (b.dataset.film) setFilm(true); else if (film.on) setFilm(false); else setEdit(false); }; });
$("r-better").onclick = enhance; $("r-compare").onclick = compare;
// ---------- the Places panel ----------
let listed = "";
const measured = (s, k) => { if (!s || !rec[k] || !count(k)) return NaN; const i = indexNear(now, k); return cellsOn(s, i, k).length ? statsAt(s, i, k)?.[stat(s, k)] ?? NaN : NaN; };
// How loud the microphone is now, against the loudest of the recording.
const micLevel = () => { const v = rec.sound.peak[indexNear(now, "sound")]; return v > 0 ? show(dB(v / loud()), "sound") : "quiet"; };
const icon = n => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const make = (tag, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const put = (e, text) => { if (e.textContent !== text) e.textContent = text; };
const MARK = { hot: ["hottest", "Hottest"], cold: ["coldest", "Coldest"], avg: ["values", "Average"], loud: ["loud", "Loudest"] };
const marksOf = s => s === "whole" ? whole : s.marks, called = s => s === "whole" ? "Whole picture" : s.name;
// What can be marked: heat where there is heat, loud where a sound has a place. A point has one temperature.
const canMark = (s, k) => k === "loud" ? !!rec.sound && !rec.sound.alone : !!rec.heat && (k === "hot" || s === "whole" ? k !== "avg" : s.type !== "point");
function mark(s, k) {
  const m = marksOf(s); m[k] = !m[k];
  if (s === "whole") localStorage.setItem("whole", JSON.stringify(whole)); else { lanes = null; keep(); }
  dirty = true;
}
// s: a place, "whole" or null for the list. alarm: at its alarm.
function openPlace(s, alarm = false) {
  opened = s; selected = seenAs = s === "whole" ? null : s; listed = "";
  if ($("p-measure").hidden) pop("r-measure");
  listShapes(); resize();
  const fold = $(s ? "pl-alarm" : "alarms"); if (alarm) fold.open = true;
  if (alarm) fold.scrollIntoView({ block: "nearest" }); else $("p-measure").scrollTop = 0;
  dirty = true;
}
function placeRow(s) {
  const d = make("div", "pl"), go = make("button", "go"), dot = make("i", s === "whole" ? "whole" : ""), n = make("span"), name = make("span", "", called(s)), marks = make("span", "tg");
  if (s !== "whole") dot.style.background = colourOf(s);
  name.insertAdjacentHTML("beforeend", icon("alarm")); n.append(name, make("small")); go.append(dot, n); go.onclick = () => openPlace(s);
  for (const k of ["hot", "cold", "loud"]) {
    const b = make("button"); b.dataset.mark = k; b.innerHTML = icon(MARK[k][0]); b.ariaLabel = b.title = `${MARK[k][1]}: ${called(s)}`; b.hidden = !shownMark(k); b.classList.toggle("none", !canMark(s, k));
    b.onclick = () => mark(s, k); marks.append(b);
  }
  d.append(go, marks); return d;
}
const shownMark = k => k === "loud" ? !!rec.sound && !rec.sound.alone : !!rec.heat; // a column of the list
function micItem() {
  const d = make("div", "pl"), go = make("div", "go"), n = make("span"), x = make("button", "round");
  n.append(make("span", "", "Microphone"), make("small")); go.append(make("i", "mic"), n);
  x.ariaLabel = x.title = "Remove the microphone"; x.innerHTML = icon("trash"); x.onclick = () => { micAt = null; listed = ""; keep(); dirty = true; };
  d.append(go, x); return d;
}
const lineOf = s => { // the values in the list
  if (twin?.ready && s !== "whole") return ["heat", "sound"].filter(k => rec[k] && count(k)).map(k => against(measured(s, k), twin.other.measured(shapes.indexOf(s), k), unit(k))).filter(Boolean).join("\n") || "no value now";
  const v = valuesOf(s), m = marksOf(s), heat = s.type === "point" ? v.hot : s === "whole" || m.hot && m.cold ? v.hot && `${v.cold.replace(/ °C$/, "")} to ${v.hot}` : v[m.hot ? "hot" : m.cold ? "cold" : m.avg ? "avg" : "hot"];
  return [heat, v.loud].filter(Boolean).join(", ") || s !== "whole" && lostNow(s) || "no value now";
};
function listShapes() {
  if ($("p-measure").hidden || !rec) return;
  if (opened && opened !== "whole" && !shapes.includes(opened)) opened = null;
  if (selected !== seenAs) { seenAs = selected; if (selected) opened = selected; else if (opened !== "whole") opened = null; } // tapped on the picture
  const all = ["whole", ...shapes], key = JSON.stringify([rec.name, opened === "whole" || shapes.indexOf(opened), shapes.map(s => [s.name, s.slot, s.type]), !!micAt, !!rec.heat, !!rec.sound?.alone, P.watches(alarm), shapes.map(s => P.limits(s.alarm)), P.limits(alarm)]), fresh = key !== listed;
  if (fresh) {
    listed = key;
    const was = $("place").hidden;
    $("places").hidden = !!opened; $("place").hidden = !opened;
    if (opened) placePage(); else {
      $("shapes").replaceChildren(...all.map(placeRow), ...micAt ? [micItem()] : []);
      for (const h of document.querySelectorAll("#pl-heads [data-head]")) h.hidden = !shownMark(h.dataset.head);
      listAlarms();
    }
    syncAlarm();
    if (was !== $("place").hidden && small()) resize(false);
  }
  if (opened) { showPage(); return; }
  if (micAt) put($("shapes").lastChild.querySelector("small"), micLevel());
  all.forEach((s, n) => {
    const d = $("shapes").children[n], m = marksOf(s), bell = d.querySelector(".go svg"), a = s === "whole" ? alarm : s.alarm;
    put(d.querySelector("small"), lineOf(s));
    for (const b of d.querySelectorAll("[data-mark]")) b.ariaPressed = m[b.dataset.mark];
    bell.classList.toggle("on", P.watches(a)); bell.classList.toggle("now", rings.has(s === "whole" ? null : s));
  });
  for (const b of $("alarm-list").querySelectorAll("button")) b.classList.toggle("now", rings.has(b.of));
}
// Every alarm that is set, in the list.
function listAlarms() {
  $("alarm-list").replaceChildren(...[null, ...shapes].filter(s => P.watches(alarmOf(s))).map(s => {
    const b = make("button", "al"), n = make("span"); b.of = s; b.innerHTML = icon("alarm");
    n.append(make("span", "", called(s || "whole")), make("small", "", P.limits(alarmOf(s), !s && rec.sound?.over ? "usual" : "the rest"))); b.append(n, make("em", "", "Now"));
    b.onclick = () => openPlace(s || "whole", true); return b;
  }));
}
// One place, or the whole picture.
function placePage() {
  const s = opened, area = s !== "whole", point = s.type === "point";
  $("pl-dot").hidden = !area; if (area) $("pl-dot").style.background = colourOf(s);
  $("pl-name").readOnly = !area; if (document.activeElement !== $("pl-name")) $("pl-name").value = called(s);
  $("pl-zoom").hidden = $("pl-del").hidden = !area; $("pl-follow-of").hidden = !area || flatType(s); $("pl-follow").checked = !!s.follow;
  for (const b of $("pl-vals").children) {
    const k = b.dataset.mark, heat = k !== "loud";
    b.hidden = heat ? !rec.heat || point && k !== "hot" : !rec.sound || area && !!rec.sound.alone;
    b.disabled = !canMark(s, k); b.querySelector("small").textContent = point ? heat ? "Temperature" : "Loudness" : MARK[k][1];
  }
}
function showPage() {
  const on = opened !== "whole" && carrier(opened), by = opened !== "whole" && isRide(opened) && rideOf(opened).by, lost = opened !== "whole" && lostNow(opened);
  const text = [on ? `Moves with ${on.p.name}` : by ? { camera: "Goes by the camera picture", heat: "Goes by the heat picture", sound: "Goes by the loudest place", none: "Nothing to go by here" }[by.kind] || "" : "", lost && by?.kind !== "none" ? sentence(lost) : ""].filter(Boolean).join(". ");
  $("pl-by").hidden = !text; put($("pl-by"), text);
  const v = valuesOf(opened), m = marksOf(opened);
  for (const b of $("pl-vals").children) { const k = b.dataset.mark; put(b.querySelector("b"), v[k] || "none"); b.ariaPressed = !b.disabled && !!m[k]; }
  $("pl-bell").classList.toggle("on", P.watches(goal())); $("pl-bell").classList.toggle("now", rings.has(opened === "whole" ? null : opened));
}
for (const b of $("pl-vals").children) b.onclick = () => mark(opened, b.dataset.mark);
$("pl-back").onclick = () => openPlace(null);
$("pl-name").oninput = e => { if (opened !== "whole") rename(opened, e.target.value); };
$("pl-zoom").onclick = () => { selected = seenAs = opened; closeUp(); };
$("pl-del").onclick = () => { removeShape(opened); openPlace(null); };
$("pl-follow").onchange = e => { const s = opened, on = e.target.checked; if (!on) letGo(s); settle(s); s.follow = on; delete s.fixes; if (on) putRight(s, { ...s, seen: true }); forget(); keep(); };
$("p-measure").addEventListener("toggle", () => { if (small()) resize(false); }, true); // a part that opens makes the sheet higher
// The same two bars by keyboard: up and down move, with Shift they widen or narrow.
const bar = (id, change) => { $(id).onkeydown = e => { const way = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (!way || !rec || busy) return; e.preventDefault(); e.stopPropagation(); change(way, e.shiftKey); dirty = true; }; };
bar("freq", (way, wide) => { const w = band[1] - band[0]; if (wide) setBand(band[0], band[1] + way * 1000); else { const lo = clamp(band[0] + way * 1000, 0, pitchEnd() - w); setBand(lo, lo + w); } if (rec.live) sendBand(); else startSound(); });
bar("scale", (way, wide) => {
  if (fixed.on && !rec.zero) { say(LOCKED); return; }
  if (rec.kind === "sound") { range = clamp(range + way, 3, 30); keep(); return; }
  const [a, b] = span(), [lo, hi] = limits(), d = way * 0.5, at = wide ? [a - d, b + d] : [a + d, b + d];
  if (at[0] >= lo - 1e-6 && at[1] <= hi + 1e-6 && at[1] - at[0] >= 0.5) { rec.span = at; keep(); }
});

$("keys-open").onclick = () => $("keys").showModal();

// ---------- keys ----------
const view = v => { if (v === "top" && stage.look.floor < 0.02) fade("floor", faded.floor); stage.go(v); markView(v); dirty = true; };
const HOLD = { a: ["side", -1], d: ["side", 1], w: ["up", 1], s: ["up", -1], q: ["turn", -1], e: ["turn", 1], r: ["tilt", 1], f: ["tilt", -1], "+": ["zoom", 1], "=": ["zoom", 1], "-": ["zoom", -1] };
const spreadBy = d => { stage.look.spread = clamp(stage.look.spread + d, 0, 1.5); syncLayers(); }, raiseBy = d => { stage.height = clamp(stage.height + d, 0, 3); syncLayers(); };
const PRESS = {
  " ": () => $("play").click(), 1: () => view("front"), 2: () => view("3d"), 3: () => view("top"),
  4: () => blink("picture"), 5: () => blink("floor"), 7: () => blink("floor"),
  x: () => couple() && glide(stage.at < 0.5 ? 1 : 0), z: () => closeUp(), "[": () => spreadBy(-0.1), "]": () => spreadBy(0.1),
  ",": () => nudge(-1), ".": () => nudge(1), ";": () => raiseBy(-0.15), "'": () => raiseBy(0.15),
  p: () => pickTool("point"), l: () => pickTool("line"), b: () => pickTool("box"), o: () => pickTool("ellipse"),
  u: () => rec.heat && enhance(), g: () => rec.heat && pop("r-show"), t: () => lockScale(!fixed.on), c: () => twin ? twin.flip() : compare(), v: () => setFilm(!film.on), k: () => film.on ? $("f-add").click() : step(1),
  h: () => toBest(), i: () => !rec.live && pop("r-find"), m: () => !$("hear").inert && $("listen").click(), n: () => { if (!rec.live) { if ($("p-notes").hidden) pop("r-notes"); $("text").focus(); } },
  Delete: () => { if (film.on) { film.remove(); film.refresh(); } else if (selected) removeShape(selected); },
  j: () => step(-1), y: () => couple() && glide(0.5),
  Escape: () => { if (aligning) setAligning(false, true); else if (tool) pickTool(null); else if (selected) selected = null; else if (film.on && (film.sel || film.pane)) { film.sel = null; film.pane = ""; film.refresh(); } else if (popped()) pop(null); },
  "?": () => $("keys").showModal(),
};
const typing = e => e.target.matches?.("input:not([type=range]):not([type=checkbox]), select") || document.querySelector("dialog[open]") || ((e.ctrlKey || e.metaKey || e.altKey) && !e.getModifierState?.("AltGraph"));
// A screen without a pointer that can hover (a phone) keeps :hover on the last button tapped, so it looked chosen: there, hover never matches.
if (matchMedia("(hover: none)").matches) (function noHover(rules) { for (const r of rules) { if (r.selectorText?.includes(":hover")) r.selectorText = r.selectorText.replaceAll(":hover", ":not(*)"); else if (r.cssRules) noHover(r.cssRules); } })([...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch { return []; } }));
for (const [n, on] of [["pointerdown", true], ["keydown", false]]) addEventListener(n, e => { if (on || e.key === "Tab" || e.key.startsWith("Arrow")) document.body.classList.toggle("mouse", on); }, true); // the frame around a button is for the keyboard
addEventListener("keydown", e => {
  closeHere();
  const again = (e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || e.key.toLowerCase() === "z" && e.shiftKey);
  if ((again || (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") && !e.target.matches?.("input:not([type=range]):not([type=checkbox])") && !document.querySelector("dialog[open]")) { e.preventDefault(); (again ? redo : undo)(); return; }
  if (e.key === "Escape" && !document.querySelector("dialog[open]")) e.target.blur?.(); // also out of a field
  if ((e.key !== "Escape" || document.querySelector("dialog[open]")) && typing(e) || busy) return;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key === "Backspace" ? "Delete" : e.key, step = e.shiftKey ? 1 : 0.04;
  if (aligning) { // only what helps to align
    const by = e.shiftKey ? 0.01 : 0.002, d = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[key];
    if (d && e.target.matches?.("input")) return;
    if (d) { const p = placeNow(); putPlace({ ...p, x: p.x + d[0], y: p.y + d[1] }); } else if (key === "Enter" && !e.target.matches?.("button")) setAligning(false); else if (key === "Escape") setAligning(false, true); else if ("+=-".includes(key)) stage.zoomBy(key === "-" ? 1 / 1.2 : 1.2); else return;
    e.preventDefault(); dirty = true; return;
  }
  if (HOLD[key]) { film.play(false); stage.held[HOLD[key][0]] = HOLD[key][1]; markView(""); dirty = true; }
  else if (key === "ArrowRight" || key === "ArrowLeft") { if (e.target.matches?.("input")) return; film.play(false); seek(now + (key === "ArrowRight" ? step : -step)); }
  else if (editing && key === "c") { editor.split(); dirty = true; }
  else if (editing && key === "Delete" && editor.picked()) { editor.remove(); dirty = true; }
  else if (editing && key === "Escape" && editor.pick) { editor.pick = null; editor.refresh(); dirty = true; }
  else if (rec && PRESS[key]) { if (key === " " && e.target.matches?.("button, summary, input[type=checkbox]")) return; PRESS[key](); dirty = true; }
  else return;
  e.preventDefault();
});
addEventListener("click", e => { if (e.detail) e.target.closest?.("button, summary, label")?.ownerDocument.activeElement?.matches("button, summary, input[type=checkbox]") && document.activeElement.blur(); }); // so that Space plays after a click
addEventListener("keyup", e => { const h = HOLD[e.key.toLowerCase()]; if (h) stage.held[h[0]] = 0; });
addEventListener("blur", () => { stage.held = {}; });
async function save(blob, ending) {
  const place = await saveFile(blob, rec.name.replace(/[^\w-]+/g, "_") + ending).catch(e => { say(why(e), e.message === NOT ? "" : "bad"); throw e; });
  if (place) say(`Saved in ${place}.`, "good", ["Share", () => phone.share()]);
}
$("pack").onclick = () => { // the whole recording with what you drew, as one file
  if (!rec || rec.live || !isServed(rec.name)) return;
  sending?.();
  const a = document.createElement("a"); a.href = place(rec.name).replace("session", "pack"); a.download = ""; const end = downloaded(a.href); a.click();
  const all = "";
  if (asks) end.then(() => say("Saved.", "good"), e => say(why(e), e.message === NOT ? "" : "bad")); else say("Saving...", "good");
};
function over() { // the marks canvas, as large as the scene
  const c = $("over"), w = $("stage").width, h = $("stage").height;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = c.getContext("2d"), k = w / stage.w;
  g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, stage.w, stage.h);
  return g;
}
function pictureNow(size = 1, spot = null, bare = false) { // the scene with its marks, and a ring around one place
  stage.render(0);
  const s = $("stage"), c = document.createElement("canvas"), g = c.getContext("2d"), k = s.width / stage.w;
  c.width = s.width; c.height = s.height;
  g.drawImage(s, 0, 0); g.scale(k, k);
  if (bare) return c;
  if (film.on) film.over(g, stage.w, stage.h); else drawMarks(g, size);
  if (spot) { const p = stage.onScreen(spot.u, spot.v, spot.layer); for (const [w, ink] of [[9, "#000"], [4, "#fff"]]) { g.strokeStyle = ink; g.lineWidth = w * size / 2; g.beginPath(); g.arc(p.x, p.y, 46 * size / 2, 0, 7); g.stroke(); } }
  return c;
}
$("photo").onclick = () => { if (rec) (twin?.ready ? twin.picture(pictureNow, g => { const k = $("stage").width / stage.w; g.scale(k, k); drawMarks(g); }, FAMILY, { back: theme().scene, ink: INK }) : pictureNow()).toBlob(b => save(b, `_${now.toFixed(2)}s.png`).catch(() => {})); };
// A page with what stands out, a close picture of each place, the measurements and how far to trust them.
$("report").onclick = async () => {
  if (!rec || rec.live || !count() || busy) return;
  if (film.on) setFilm(false);
  const page = window.open("", "", "width=900,height=1000");
  if (!page) { say("The report window was blocked.", "bad"); return; }
  page.document.body.textContent = "Writing the report...";
  const back = film.app.snapshot(), chosen = selected, jpeg = c => c.toDataURL("image/jpeg", 0.88), still = stood(), app = film.app, what = findWhat;
  try {
    play(false); await paths.ready(); findWhat = "all"; lookAround();
    const { list } = finds;
    if (now < 0.05 && list.length) { now = list[0].t; await app.picture(); } // nothing chosen yet: show the first find
    const places = [], table = [["At " + now.toFixed(2) + " s", "Highest", "Lowest", "Average"], ...shapes.flatMap(s => ["heat", "sound"].filter(k => rec[k]).map(k => { const v = statsAt(s, indexNear(now, k), k); return [`${s.name}, ${k}`, ...(s.type === "point" ? [v.max] : [v.max, v.min, v.avg]).map(x => show(x, k)), ...(s.type === "point" ? ["", ""] : [])]; }))];
    const closer = clamp(stage.w / stage.h * 0.75, 0.45, 1), { look: to, from } = stage.pose; // a tall phone looks from further away
    busy = true; selected = null; stage.resize(960, 720, 0, 0, 0, 0, 1, true); // the same shape from a window and from a phone
    if (standing()) stage.go(standing(), true); else stage.pose = { look: to, from: from.map(v => v * closer) };
    app.update(1); app.update(1);
    const picture = jpeg(pictureNow()), caption = `At ${now.toFixed(2)} s`;
    const graphs = ["sound", "heat"].filter(k => rec[k]).map(kind => { const g = document.createElement("canvas").getContext("2d"); g.canvas.width = 1400; g.canvas.height = 380; g.fillStyle = "#12161b"; g.fillRect(0, 0, 1400, 380); plot(g, { x: 0, y: 0, w: 1400, h: 380 }, { ...graph(kind), font: FAMILY, k: 1.6 }); return jpeg(g.canvas); });
    if (couple()) slide(0.5); // both are seen at every find
    for (const [n, f] of list.entries()) {
      now = clamp(f.t, 0, rec.duration); stage.go("front", true); await app.picture(); app.update(1);
      stage.zoomTo(f.u, f.v, f.layer, 0.55); stage.render(2); app.update(0.1);
      places.push({ title: `${n + 1}. ${FOUND[f.kind][0]}, at ${f.t.toFixed(1)} s`, ...describe(f, n, list), picture: jpeg(pictureNow(2.4, f)) });
    }
    writeReport(page.document, { name: rec.name.split("/").pop(), facts: [rec.info.example && "computed example, not measured", `${rec.duration.toFixed(1)} s`, [rec.sound && "sound", rec.heat && "heat", rec.pictures.length && "camera"].filter(Boolean).join(", "), rec.zero && `heat: ${changedSince().replace("C", "c")}`, rec.sound && `sound band ${(band[0] / 1000).toFixed(1)} to ${(band[1] / 1000).toFixed(1)} kHz`, `written ${new Date().toLocaleString()}`].filter(Boolean).join(" | "), picture, caption, finds: places, table, graphs, notes: notes.map(n => `${n.t.toFixed(2)} s: ${n.text}`), limits: [
      "This page shows places to look at. It is not a diagnosis.",
      rec.heat && "Temperatures are estimates, about 2 °C either way. Shiny metal can look colder than it is.",
      still.length && `The heat camera sent no new picture at ${still.map(([a, b]) => `${a.toFixed(1)} to ${b.toFixed(1)} s`).join(", ")}. Readings before the first of these can be too high.`,
      rec.sound && "Sound levels compare within this recording. They are not sound pressure levels.",
      micAt && "The microphone stood at the place marked on the pictures. Its sound has loudness and pitch, but no direction.",
      rec.sound && rec.heat && "Heat and sound only line up at the distance they were aligned for.",
      rec.info.pretend && "This is a recording played back for a test, not from the device."].filter(Boolean) });
    say("");
  } catch (e) { console.error(e); page.close(); say(`Could not write the report: ${e.message}`, "bad"); }
  busy = false; findWhat = what; resize(false); app.apply(back); lookAround(); selected = chosen; dirty = true;
};
const csv = text => new Blob([text], { type: "text/csv" });
$("csv").onclick = async () => { // a row for each picture of the layer in front, with what the other layer had at that time
  if (!rec || !count()) return;
  if (paths.busy) { const r = rec; say("Finding the path of what moves...", "wait"); await paths.ready(); if (rec !== r) return; say(""); }
  const cell = t => `"${t.replaceAll('"', '""')}"`, f = v => Number.isFinite(v) ? v.toFixed(2) : "", kinds = [rec.kind, rec.kind === "heat" ? "sound" : "heat"].filter(k => rec[k] && count(k));
  const columns = kinds.flatMap(k => {
    const at = i => k === rec.kind ? i : indexNear(timeOf(i), k), { real } = grid(k);
    return [...lines(k).filter(x => x.main).map(x => [`${x.name} (${unit(k)})`, i => x.at(at(i))]),
      ...shapes.flatMap(s => { const c = series(s, k); return (s.type === "point" ? [["", c.max]] : [[" max", c.max], [" min", c.min], [" average", c.avg]]).map(([n, v]) => [`${s.name}${n} (${unit(k)}${k === "heat" && rec.zero ? " change" : ""})`, i => real(v[at(i)])]); })];
  });
  const rows = [["time_s", ...columns.map(c => cell(c[0]))].join(",")];
  for (let i = 0; i < count(); i++) if (timeOf(i) >= since() && timeOf(i) <= until()) rows.push([timeOf(i).toFixed(3), ...columns.map(c => f(c[1](i)))].join(","));
  save(csv(rows.join("\n")), ".csv").catch(() => {}); // it has told already
};
$("frame").onclick = () => {
  if (!rec || !count()) return;
  const g = grid(rec.kind), get = g.get(g.frames[indexNear(now)]);
  save(csv(A.gridCsv(Float32Array.from({ length: g.w * g.h }, (_, p) => get(p)), g.w, g.h, g.real)), `_${rec.kind}_${now.toFixed(2)}s.csv`).catch(() => {});
};
$("mat").onclick = () => {
  if (!rec || rec.live) return;
  const vars = [];
  for (const layer of ["heat", "sound"]) if (rec[layer]) {
    const { w, h, frames } = grid(layer), all = new Float32Array(w * h * frames.length), heat = layer === "heat"; // sound: relative power, as the device sends it
    frames.forEach((f, i) => A.turned(f, w, h, all, i * w * h, heat ? celsius : v => v));
    vars.push({ name: heat ? "heat_celsius" : "sound_power", dims: [h, w, frames.length], data: all }, { name: layer + "_time", dims: [frames.length, 1], data: Float64Array.from(heat ? rec.heat.times : rec.sound.mapTime) });
  }
  save(new Blob(A.matFile(vars)), ".mat").then(() => say("Saved every frame: row, column, frame."), () => {});
};

$("model").onclick = async () => {
  if (!rec?.heat || rec.live) { say("This needs a recording with heat."); return; }
  const r = rec;
  try {
    const files = await modelFiles(r, { still: stood(), more: { recording: r.name, recorded_with: r.info.devices || "unknown", camera_to_heat_in_the_picture: r.aligned ? { ...align, holds_for: "one distance only" } : "unknown" } }, x => say(`Writing pictures, ${Math.round(x * 100)} %`, "wait"));
    if (rec !== r) return;
    await save(new Blob(zip(files), { type: "application/zip" }), "_model.zip");
    say(`Saved ${files.filter(f => f.name.startsWith("thermal")).length} heat pictures${r.shots.length ? " with their camera pictures" : ""}.`, "good");
  } catch (e) { say(why(e), e.message === NOT ? "" : "bad"); }
};

// ---------- windows ----------
const flatCanvas = { heat: new OffscreenCanvas(D.TW, D.TH), sound: new OffscreenCanvas(D.COLS, D.ROWS) };
// A canvas cannot distort a picture. So every row of a finer picture is looked up, as the scene does it.
let pulled = null;
function drawPulled(g, c, p) { // heat where the camera sees it
  const m = A.times(A.turnedBack(cameraShown ? pictureMatrix(cameraShown) : A.placing(A.ASIS)), A.placing(align)), w = 960, h = 720, key = JSON.stringify(m);
  if (pulled?.key !== key) { const way = A.bridge({ m }, true), from = new Int32Array(w * h).fill(-1); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const q = way((x + 0.5) / w, (y + 0.5) / h); if (q) from[i] = Math.floor(q.v * D.TH) * D.TW + Math.floor(q.u * D.TW); } pulled = { key, from, canvas: new OffscreenCanvas(w, h) }; }
  const t = pulled.canvas.getContext("2d"), out = t.createImageData(w, h), to = new Uint32Array(out.data.buffer), src = new Uint32Array(c.getContext("2d").getImageData(0, 0, D.TW, D.TH).data.buffer);
  for (let i = 0; i < to.length; i++) if (pulled.from[i] >= 0) to[i] = src[pulled.from[i]];
  t.putImageData(out, 0, 0); g.drawImage(pulled.canvas, ...p);
}
// One layer as a plain picture, as large as fits in the box. Returns where it lies.
function drawFlat(g, layer, box, matched = false, turn = 0) {
  if (turn) { // quarter turns to the right, as the scene shows it
    const odd = turn % 2, w = odd ? box.h : box.w, h = odd ? box.w : box.h;
    g.save(); g.translate(box.x + box.w / 2, box.y + box.h / 2); g.rotate(turn * Math.PI / 2);
    const p = drawFlat(g, layer, { x: -w / 2, y: -h / 2, w, h }, matched); g.restore();
    return p && (odd ? [box.x + (box.w - p[3]) / 2, box.y + (box.h - p[2]) / 2, p[3], p[2]] : [box.x + (box.w - p[2]) / 2, box.y + (box.h - p[3]) / 2, p[2], p[3]]);
  }
  const fitIn = (w, h) => { const k = Math.min(box.w / w, box.h / h); return [box.x + (box.w - w * k) / 2, box.y + (box.h - h * k) / 2, w * k, h * k]; };
  if (layer === "camera") { if (!held) return null; const p = fitIn(held.width, held.height); g.drawImage(held, ...p); return p; }
  const l = stage.layers[layer], lut = paint[layer];
  if (!l || !lut) return null;
  const c = flatCanvas[layer], t = c.getContext("2d"), px = t.createImageData(c.width, c.height), [lo, hi] = layer === "heat" ? span() : [0, 1], seen = matched && layer === "heat" && leans(), p = seen && held ? fitIn(held.width, held.height) : fitIn(4, 3);
  for (let i = 0; i < l.values.length; i++) { const q = Math.round(clamp((l.values[i] - lo) / (hi - lo), 0, 1) * (SIZE - 1)) * 4; px.data[i * 4] = lut[q]; px.data[i * 4 + 1] = lut[q + 1]; px.data[i * 4 + 2] = lut[q + 2]; px.data[i * 4 + 3] = layer === "heat" ? l.mask.image.data[i] : 255; }
  t.putImageData(px, 0, 0);
  g.imageSmoothingEnabled = layer === "sound" || better > 0 || busy; g.imageSmoothingQuality = "high";
  if (seen) { // where the camera sees it
    g.save(); g.beginPath(); g.rect(...p); g.clip();
    if (align.pull || cameraShown && JSON.stringify(pictureMatrix(cameraShown)) !== JSON.stringify(A.placing(A.ASIS))) { drawPulled(g, c, p); g.restore(); return p; }
    g.translate(p[0] + p[2] * (0.5 + align.x), p[1] + p[3] / 2 + p[2] * align.y); g.rotate(align.angle); g.scale(align.size, align.size);
    g.drawImage(c, -p[2] / 2, -p[3] / 2, p[2], p[3]); g.restore();
  } else g.drawImage(c, ...p);
  return p;
}
const write = (g, text) => { g.font = FONT; g.textAlign = "left"; g.textBaseline = "middle"; g.fillStyle = SOFT; g.fillText(text, 14, 24); };
const ready = g => { if (rec && count()) return true; write(g, "Open a recording first."); return false; };
// A chart that shows the values under the pointer.
function chart(g, W, H, p, ask) {
  const box = { x: 0, y: 0, w: W, h: H }, c = plot(g, box, { ...ask, font: FAMILY, inks: [INK, SOFT, LINE] });
  if (!c || !p.hover) return;
  g.clearRect(0, 0, W, H); plot(g, box, { ...ask, font: FAMILY, inks: [INK, SOFT, LINE], cursor: clamp(c.value(p.hover[0]), ask.from, ask.to) });
}
// Two marks, one minus the other. Kept by their number, so a new name or an undo does not lose them.
const pair = [null, null];
const twoMarks = () => {
  const all = shapes.filter(s => s !== grab?.s), one = all.find(s => s.slot === pair[0]) || all.find(s => s.slot !== pair[1]), other = all.find(s => s.slot === pair[1] && s !== one) || all.find(s => s !== one);
  return one && other ? [one, other] : null;
};
// The loudest cell of every sound map, -1 while no place is clearly louder than the rest (the limit set in Layers).
function tops() {
  const limit = +$("quiet").value, n = rec.sound.maps.length;
  if (rec.tops?.limit !== limit || rec.tops.n !== n) rec.tops = { limit, n, list: rec.sound.maps.map((m, i) => { if (!(rec.sound.contrast[i] >= limit)) return -1; let c = -1, top = 0; for (let k = 0; k < m.length; k++) if (m[k] > top) { top = m[k]; c = k; } return c; }) };
  return rec.tops.list;
}
// How much of the time with a clear sound its loudest place is inside a mark.
function shareOf(s) {
  const list = tops(), fixed = moves(s) ? null : new Set(cellsOn(s, 0, "sound"));
  let clear = 0, here = 0;
  list.forEach((c, i) => { if (c >= 0) { clear++; if (fixed ? fixed.has(c) : cellsOn(s, i, "sound").includes(c)) here++; } });
  return clear ? here / clear : NaN;
}
const KINDS = {
  flat: { title: "Flat picture", size: [380, 320], draw(g, W, H, p) {
    if (!ready(g)) return;
    const at = drawFlat(g, rec.kind, { x: 0, y: 0, w: W, h: H }, false, stage.turn);
    if (!at || !p.hover) return;
    const [x, y] = p.hover, a = (x - at[0]) / at[2], b = (y - at[1]) / at[3], [u, v] = [[a, b], [b, 1 - a], [1 - a, 1 - b], [1 - b, a]][stage.turn];
    if (u < 0 || v < 0 || u >= 1 || v >= 1) return;
    const q = grid(rec.kind), value = show(q.real(q.get(onWall(rec.kind))(Math.floor(v * q.h) * q.w + Math.floor(u * q.w))));
    g.fillStyle = "rgba(255,255,255,.8)"; g.fillRect(x - 0.5, at[1], 1, at[3]); g.fillRect(at[0], y - 0.5, at[2], 1);
    g.font = FONT; g.textBaseline = "middle"; g.textAlign = "left";
    const w = g.measureText(value).width + 14, left = Math.min(W - w, x + 8), top = Math.max(2, y - 30);
    g.fillStyle = "rgba(6,9,12,.88)"; g.fillRect(left, top, w, 22); g.fillStyle = PALE; g.fillText(value, left + 7, top + 12);
  } },
  trend: { title: "Graph over time", size: [520, 300], draw(g, W, H, p) { if (ready(g)) chart(g, W, H, p, { ...graph(), cursor: now }); } },
  gap: { title: "Difference of two marks", size: [520, 300], fill(e) {
    const two = rec && twoMarks(), key = JSON.stringify([shapes.map(s => [s.slot, s.name]), two?.map(s => s.slot)]);
    if (e.key === key) return;
    e.key = key; e.hidden = !two;
    if (!two) return;
    const pick = k => { // choosing the mark that the other side has swaps the two
      const s = document.createElement("select"); s.ariaLabel = k ? "Taken away" : "Mark";
      s.append(...shapes.map(x => { const o = document.createElement("option"); o.value = x.slot; o.textContent = x.name; return o; })); s.value = two[k].slot;
      s.onchange = () => { const now = two.map(x => x.slot), to = +s.value; if (to === now[1 - k]) now.reverse(); else now[k] = to; [pair[0], pair[1]] = now; dirty = true; };
      return s;
    };
    e.replaceChildren(pick(0), "minus", pick(1));
  }, draw(g, W, H, p) {
    if (!ready(g)) return;
    const two = twoMarks();
    if (!two) return write(g, "Fewer than two marks");
    const { real } = grid(rec.kind), [a, b] = two.map(s => series(s)[stat(s)]), x = a.map((_, i) => timeOf(i));
    chart(g, W, H, p, { ...graph(), low: null, spans: [], cursor: now, series: [{ name: "Difference", colour: colourOf(two[0]), x, y: x.map((_, i) => real(a[i]) - real(b[i])) }] });
  } },
  profile: { title: "Along a line", more: true, size: [460, 280], draw(g, W, H, p) {
    if (!ready(g)) return;
    const q = grid(rec.kind), get = q.get(q.frames[indexNear(now)]), drawn = shapes.filter(s => s.type === "line"), list = drawn.map(s => [s, cellsOn(s, indexNear(now))]).filter(x => x[1].length > 1);
    if (!list.length) return write(g, drawn.length ? `The line is outside the ${rec.kind} picture.` : "No line");
    chart(g, W, H, p, { series: list.map(([s, c]) => { return { name: s.name, colour: colourOf(s), x: c.map((_, i) => i / (c.length - 1) * 100), y: c.map(i => q.real(get(i))) }; }), from: 0, to: 100, unit: unit(), unitX: "%" });
  } },
  bins: { title: "Share of each value", more: true, size: [420, 260], draw(g, W, H, p) {
    if (!ready(g)) return;
    const q = grid(rec.kind), i = indexNear(now), get = q.get(q.frames[i]), heat = rec.kind === "heat", [lo, hi] = heat ? limits() : [-30, 0], n = heat ? 60 : 30;
    const list = shapes.filter(s => !flatType(s)).map(s => [s.name, colourOf(s), cellsOn(s, i)]).filter(x => x[2].length);
    if (!list.length) list.push(["Whole picture", SERIES[0], [...Array(q.w * q.h).keys()]]);
    chart(g, W, H, p, { from: lo, to: hi, unit: "%", unitX: unit(), low: 0, series: list.map(([name, colour, c]) => {
      const y = new Array(n).fill(0);
      for (const k of c) { const v = q.real(get(k)); if (v >= lo && v <= hi) y[Math.min(n - 1, Math.floor((v - lo) / (hi - lo) * n))] += 100 / c.length; }
      return { name, colour, x: y.map((_, k) => lo + (k + 0.5) / n * (hi - lo)), y };
    }) });
  } },
  table: { title: "Measurements", size: [420, 240], fill(e) {
    const rows = rec && count() ? shapes.map(s => [s, statsAt(s, indexNear(now))]) : [], f = v => Number.isFinite(v) ? v.toFixed(1) : "";
    const loudest = rows.length && rec.kind === "sound" && !rec.live, share = s => { const x = store(s), k = `${$("quiet").value} ${rec.sound.maps.length}`; if (x.share?.k !== k) x.share = { k, v: shareOf(s) }; return Number.isFinite(x.share.v) ? `${Math.round(x.share.v * 100)} %` : ""; };
    const cells = [[rec ? unit() : "", "Max", "Min", "Average", "Range", ...loudest ? ["Loudest here"] : []], ...rows.map(([s, v]) => [s.name, f(v?.max), f(v?.min), f(v?.avg), f(v?.max - v?.min), ...loudest ? [share(s)] : []])], key = JSON.stringify(cells);
    if (e.key === key) return;
    e.key = key;
    if (!rows.length) { e.textContent = "No marks"; return; }
    const t = document.createElement("table");
    t.append(...cells.map((r, i) => { const tr = document.createElement("tr"); tr.append(...r.map((x, k) => { const c = document.createElement(i && k ? "td" : "th"); c.textContent = x; if (k === 5) c.title = "Of the time with a clear sound in this recording: how often its loudest place is inside this mark"; if (i && !k) c.style.borderLeft = `4px solid ${colourOf(rows[i - 1][0])}`; return c; })); return tr; }));
    e.replaceChildren(t);
  } },
};
panels = new Panels($("panels"), KINDS, () => { dirty = true; });
for (const [host, more] of [["w-list", false], ["w-more", true]]) $(host).replaceChildren(...Object.entries(KINDS).filter(([, k]) => !!k.more === more).map(([k, { title }]) => { const b = document.createElement("button"); b.className = "chip"; b.innerHTML = `<svg aria-hidden="true"><use href="#i-${{ graph: "graph", table: "table", flat: "picture" }[k] || "graph"}"/></svg>`; b.append(title); b.onclick = () => { panels.toggle(k); pop(null); }; return b; }));

// ---------- edit ----------
function setEdit(on) {
  if (!rec || rec.live && on || busy || on === editing) return;
  if (on && film.on) setFilm(false); if (on && twin) setPair(false);
  if (on && small()) pop(null);
  editing = on; document.body.classList.toggle("edit", on); lanes = null; hover = null;
  layout(); editor.show(on); resize(true); dirty = true;
}
// Beside a recording in the list it is kept as a file. For any other one it is only here until something else is opened.
async function keepStream(id, ending, blob) {
  const { name } = rec;
  if (!isServed(name)) { (rec.loose ??= {})[id] = blob; return; }
  if (phone) { await phoneStream(name, `${id}.${ending}`, blob); return; }
  const r = await fetch(place(name).replace("session", "stream") + `/${id}.${ending}`, { method: "POST", headers: { "Content-Type": "application/octet-stream", "X-Stethotherm": "1" }, body: blob });
  if (!r.ok) throw new Error(r.status === 413 ? "it is too large" : r.status === 409 ? "there is a file of that name already. Open the recording again" : `the server answered ${r.status}`);
}
// A recording is opened anew when it gets its first sound or loses its only one.
async function again() {
  const { name, loose, streams: left, again: { get, title } } = rec, t = now, { aligned: fits, ...s } = JSON.parse(written()), carry = { ...s, align: fits ? s.align : undefined };
  await list();
  const item = items.find(x => x.name === name);
  if (item) await openServed(item, carry); else await open(name, async p => loose?.[p] ? new Uint8Array(await loose[p].arrayBuffer()) : p in left || !/^([av]\d+|video)$/.test(p) ? get(p) : null, title, carry, false, Object.keys(left).filter(x => /^[av]\d/.test(x)));
  if (rec?.name !== name) return;
  rec.loose = loose; seek(t); setEdit(true);
}
async function streamAdded() {
  if ((!rec.sound || silent()) && Object.values(rec.streams).some(s => s.kind === "audio")) await again(); else if (isServed(rec.name)) await list();
  layout();
}
async function eraseStream(id) {
  const { name } = rec, s = rec.streams[id];
  if (!isServed(name)) { if (rec.loose) delete rec.loose[id]; }
  else if (phone) { if (!phone.streamRemove(name, id)) throw new Error("the phone did not let it be deleted"); }
  else { const r = await post(place(name).replace("session", "remove") + `/${id}`); if (!r.ok) throw new Error((await r.text()) || `the server answered ${r.status}`); }
  delete rec.streams[id];
  if (cameraShown === s) cameraShown = null;
  if (id === "video") { rec.pictures = []; rec.shots = []; }
  tracks = Object.fromEntries(Object.entries(tracks).filter(([k]) => k !== id).map(([k, { pair, ...t }]) => [k, pair && pair !== id ? { ...t, pair } : t]));
  if (heard === id) { const next = rec.streams.sound ? "aimed" : Object.values(rec.streams).find(x => x.kind === "audio")?.id; if (next) hearThis(next); else { heard = ""; keep(); await again(); return; } }
  tracksChanged(); keep(); if (isServed(name)) await list(); layout();
}
// A sound to compare others with, as it lies in the recording. Of a sound camera only what other microphones can hear too.
function reference(not) {
  const o = Object.values(rec.streams).find(x => x.kind === "audio" && !not.includes(x.id));
  if (!rec.streams.sound) return o ? { x: T.lay(o.x, o.fs, partsOf(o), rec.duration), fs: o.fs } : null;
  const { mic, fs } = rec.sound, k = Math.max(1, Math.round(fs / 48000)), x = new Float32Array(Math.floor(mic.length / k));
  for (let i = 0; i < x.length; i++) { let v = 0; for (let j = 0; j < k; j++) v += mic[i * k + j]; x[i] = v / k; }
  return { x, fs: fs / k };
}
// How loud or warm it is, from 0 to 1, in the stream's own time.
const curves = new WeakMap();
function curveOf(id) {
  const heat = id === "heat", s = heat ? rec.heat : rec.sound;
  if (curves.has(s)) return curves.get(s);
  const y = heat ? s.range.map(x => x[1]) : Array.from(s.peak, v => v > 0 ? Math.max(0, 1 + dB(v / rec.top) / 40) : 0), lo = heat ? y.reduce((a, v) => Math.min(a, v), Infinity) : 0, hi = heat ? y.reduce((a, v) => Math.max(a, v), -Infinity) : 1;
  const times = heat ? rec.streams.heat.times : s.mapTime, n = y.length, c = { from: times[0], rate: (n - 1) / Math.max(0.04, times[n - 1] - times[0]), y: y.map(v => 0.08 + 0.92 * (v - lo) / (hi - lo || 1)) };
  curves.set(s, c); return c;
}
editor = new Editor({
  $, phone, fit, seek, say, curve: curveOf, reference, matchVideo, name: nameOf, parts: partsOf, isOn, hear: hearThis, x: xOf, keepStream, added: streamAdded, erase: eraseStream, resize,
  get rec() { return rec; }, get tracks() { return tracks; }, now: () => now, heard: () => heard, trim: () => [since(), until()], served: () => isServed(rec.name), redraw: () => { dirty = true; },
  setTracks(t, quick) { tracks = t; tracksChanged(quick); if (!quick) keep(); },
  time: (x, W, free = false) => { const t = (x - EDGE) / (W - 2 * EDGE) * rec.duration; return free ? t : clamp(t, 0, rec.duration); },
  tip: (e, text) => { if (e) tip(e, text); else $("tip").hidden = true; },
  inks: () => ({ lane: LANE, pick: PICK, head: HEAD, veil, shade: alpha(LANE, 0.72), heat: "rgb(240,130,40)", sound: "rgb(51,140,237)" }),
  videoBefore: id => videos().find(s => s.id === "video") || videos().find(s => s.id !== id) || null,
  align(s) {
    if (s.kind === "video") {
      if (!isOn(s)) editor.change(s, { on: undefined });
      if (T.inside(partsOf(s), now) === null && partsOf(s).length) seek(Math.max(0, partsOf(s)[0].at) + 0.01);
      const top = cameraAt(now)?.s;
      if (top !== s) { say(top ? `${nameOf(top)} lies over it at this moment. Hide that one first.` : "It is not seen at this moment."); return; }
      cameraShown = s; placeCamera();
    }
    setAligning(true, false, s.kind === "video" ? "camera" : s.kind);
  },
});
wearHigh();

// ---------- comparing two recordings ----------
// What both have in common. Each can give it and take it, so it does not matter which of the two was turned or drawn on.
const picks = [...document.querySelectorAll("#under select, #p-show select, #quiet, #p-show input[type=checkbox]")], valueOf = e => e.type === "checkbox" ? e.checked : e.value;
const common = () => ({ turn: stage.turn, pose: stage.pose, at: stage.at, look: stage.look, height: stage.height, tone, mix, band, range, filter, better, fixed, whole, shapes: [shapes, made], tool, picks: picks.map(valueOf) });
const WEAR = {
  turn(v) { stage.turn = v; }, pose(v) { stage.pose = v; if (!follows) markView(""); }, at(v) { mixer.stop(); slide(v); }, look(v) { Object.assign(stage.look, v); syncLayers(); }, height(v) { stage.height = v; syncLayers(); },
  tone(v) { tone = v; syncColours(); }, mix(v) { mix = v; syncMix(); }, band(v) { if (rec.sound) setBand(...v); }, range(v) { range = v; }, filter(v) { Object.assign(filter, v); syncFilter(); }, better(v) { better = v; },
  fixed(v) { fixed = v; rec.span = null; syncFixed(); }, whole(v) { whole = v; }, shapes([list, n]) { selected = null; shapes = list.filter(x => rec[x.layer]); made = n; lanes = null; keep(); }, tool(v) { if (v !== tool) pickTool(v || tool); },
  picks(v) { picks.forEach((e, i) => { if (e.type === "checkbox") e.checked = v[i]; else e.value = v[i]; }); },
};
const wear = v => { for (const k in WEAR) if (k in v) WEAR[k](v[k]); cache = new WeakMap(); dirty = true; };
const facts = () => ({ heat: rec.heat?.frames.length ? absolute() : null, sound: silent() ? 0 : rec.sound?.top ?? rec.top, shown: rec.sound && !silent() ? loudShown() : 0, alone: !!rec.sound?.alone });
const names = () => [...items.map(x => x.name), EXAMPLE];
const side = { // for the page around this one
  drawn: 0, // how often this one was drawn: its time line is copied from here
  common, wear, facts, names, measured: (n, k) => measured(shapes[n], k), canvas: $("time"), picture: bare => pictureNow(1, null, bare), top: 44,
  get ready() { return !!rec && !rec.loading; }, get name() { return $("name").textContent; },
  async open(name) { const x = items.find(i => i.name === name); if (x) await openServed(x); else await openExample(); return rec?.name === (x?.name ?? EXAMPLE) ? "" : `Could not open ${name}.`; },
  at(t) { t = clamp(t, 0, rec.duration); if (t !== now) { now = t; dirty = true; } },
  timeAt: (x, W) => clamp((x - EDGE) / (W - 2 * EDGE), 0, 1) * rec.duration,
  room(top) { if (top !== this.top) { this.top = top; resize(); } }, // the same as the first one leaves free above
  quiet(on) { $("over").style.visibility = on ? "hidden" : ""; },
  size(W, H) { const s = $("time").style; if (s.width !== W + "px" || s.height !== H + "px") { s.width = W + "px"; s.height = H + "px"; dirty = true; } },
};
let alone = null; // the colour scale as it was before
function setPair(on) {
  if (!rec || rec.live && on || busy || on === !!twin) return;
  if (on) {
    if (film.on) setFilm(false); if (editing) setEdit(false); if (aligning) setAligning(false, true);
    play(false); pop(null); if (rec.zero) compare(); say("");
    const all = names().filter(n => n !== rec.name), alike = items.find(x => x.name !== rec.name && ["sound", "thermal"].every(p => x.parts.includes(p) === !!rec[p === "sound" ? "sound" : "heat"])), first = alike?.name || all[0];
    $("pair-pick").replaceChildren(...all.map(n => new Option(n.split("/").pop(), n))); $("pair-pick").value = first;
    alone = { ...fixed };
    twin = new Pair({ $, fit, say, common, wear, facts, now: () => now, range: () => range, name: () => $("name").textContent, stop: () => play(false), redraw: () => { dirty = true; }, resize, tip: under, marks: $("over"), colours(v) { fixed = v ? { ...fixed, ...v } : { ...alone }; rec.span = null; syncFixed(); } });
    twin.show(first);
  } else { twin.close(); twin = null; fixed = alone; rec.span = null; }
  document.body.classList.toggle("twin", on); listed = ""; lanes = null; sized = false;
  layout(); resize(); dirty = true;
}

// ---------- video ----------
let explored = null;
function setFilm(on, suggest = true) {
  if (!rec || rec.live || busy || on === film.on) return;
  if (editing) setEdit(false); if (twin) setPair(false);
  play(false); film.play(false);
  if (on) explored = { ...film.app.snapshot(), view: standing(), aspect: stage.free.w / stage.free.h, part: stage.free.h / stage.h }; // comes back after the video
  if (tool) pickTool(null);
  if (!$("p-measure").hidden || small()) pop(null);
  film.on = on; hover = null; $("tip").hidden = true; film.pane = ""; film.sel = null; selected = null;
  document.body.classList.toggle("film", on); document.body.classList.remove("sheet");
  film.refresh(); layout(); resize(true);
  if (on && suggest && !film.data.keys.length && !film.data.empty) { film.auto(); film.refresh(); } // framed for the shape of the video
  if (on && suggest && film.data.keys.length) film.go(film.v); else if (!on && explored) { film.app.apply(explored); markView(explored.view); }
  if (on) markView("");
  lanes = null; dirty = true;
}
$("layer-video").onclick = () => { if (!rec || rec.live || busy) return; setFilm(true, false); film.ask(true); };
film = new Film({
  $, get font() { return FAMILY; }, inks: () => ({ lane: LANE, ink: INK, soft: SOFT, line: LINE, pick: PICK, veil }), canvas: $("stage"), keep, say, seek, layout, setFilm, resize, graph, marks: drawMarks, scale: scaleFor, flat: (g, part, box, matched) => drawFlat(g, part, box, matched, stage.turn), download: save,
  get rec() { return rec; }, now: () => now, redraw: () => { dirty = true; },
  snapshot: () => ({ t: now, pose: stage.pose, look: { ...stage.look }, height: stage.height, at: stage.at }),
  apply(s) { now = clamp(s.t, 0, rec.duration); slide(s.at); Object.assign(stage.look, s.look); stage.height = s.height; stage.pose = s.pose; syncLayers(); dirty = true; },
  view(v) { stage.go(v, true); this.update(1); }, // straight there, with the marks of this moment
  closeUp() { closeUp(0.45); stage.render(2); },
  update(dt) { updateColours(); if (rec.sound) updateSound(dt); if (rec.heat) updateHeat(dt); if (stage.blend > 0) updateMix(); stage.render(dt); },
  first: since, until, camera: hasCamera, from: () => explored, // how it stood before the video
  reach: aspect => stage.reach(aspect), wall: () => ({ wide: stage.wide, high: stage.high }),
  best: () => strongest(rec.kind),
  bestText: () => { const t = strongest(rec.kind) ?? 0, at = `at ${t.toFixed(1)} s`; return rec.kind === "sound" ? `Loudest ${at}` : `Hottest ${at}, ${celsius(rec.heat.range[indexAt(rec.heat.times, t)][1]).toFixed(1)} °C`; }, // true wherever the caption is moved to
  band() { const low = Math.max(band[0], 100), { x, fs } = voice(); return { x, fs, low, high: Math.min(band[1], low + 16000, fs / 2 - 100) }; },
  async picture() { // waits for the camera picture of this moment
    await cameraPicture(now);
    updateCamera();
  },
  async paths(tell) { if (paths.busy) tell("Finding the path of what moves..."); await paths.ready(); }, // of every place that moves
  busy(on) { busy = on; dirty = true; for (const e of document.querySelectorAll("header, #rail, #view, #zoom, footer, .pop")) e.inert = on; if (!on) layout(); },
  size(w, h) { if (w) stage.resize(w, h, 0, 0, 0, 0, 1, true); else { const was = busy; busy = false; resize(false); busy = was; } },
});
for (const [host, ones] of [["x-parts", ["video", "heat", "sound", "camera"]], ["x-others", ["scene", "graph", "scale"]]]) $(host).replaceChildren(...ones.map(k => [k, PARTS[k]]).map(([k, text]) => { const l = document.createElement("label"), i = document.createElement("input"); l.className = "check"; i.type = "checkbox"; i.id = "x-" + k; i.checked = k === "video"; l.append(i, " " + text); return l; }));

// ---------- frame loop ----------
let sized = false, framed = "", posture = "";
const barHeight = () => { const r = document.querySelector("header").getBoundingClientRect(); return Math.round(r.top + r.bottom); }; // the top row, centred in its bar
// What the controls around the picture leave free, for the flush panels.
const sheet = () => small() && (aligning || popped()); // on a phone an open tool takes the place of the time line
const PANEL = 312, COLUMN = 262; // as wide as in style.css
const frame = () => {
  if (follows) return { left: 0, top: 0, right: 0, bottom: 0 };
  const foot = document.querySelector("footer").offsetHeight + 14, wide = !small() && popped() ? PANEL : 0;
  return { left: ($("rail").hidden ? 8 : $("rail").offsetWidth + (docked() ? 0 : 24)) + wide, top: barHeight(), right: !rec || silent() ? 8 : low() && !film.on && $("freq").hidden ? 136 : COLUMN, bottom: sheet() ? 8 : foot };
};
function reframe() { if (framed !== JSON.stringify(frame())) resize(true); }
// glide: after a change of mode or a tool opened, the picture moves to its new place instead of jumping there,
// and the scales at its sides with it (style.css). When the window itself changes, all of it is there at once.
let snapping = false, gliding = 0, snapped = 0;
function resize(glide = true) {
  if (busy) return;
  glide &&= !snapping && !matchMedia("(prefers-reduced-motion: reduce)").matches && document.body.classList.contains("sheeted") === !!sheet(); // a tool opening or closing on a phone snaps: nothing slides under it
  if (glide) gliding = performance.now() + 480; else { document.querySelectorAll(".side, #zoom, #under, #mixmap, #rail").forEach(e => e.getAnimations().forEach(a => a.finish())); document.body.classList.add("snap"); clearTimeout(snapped); snapped = setTimeout(() => document.body.classList.remove("snap"), 150); }
  const box = $("view"), was = glide && rec && box.getBoundingClientRect();
  const up = small(), way = `${up}${low()}`; if (way !== posture) { sized = false; posture = way; } // a phone was turned: the picture is fitted anew
  const v = $("view").style, width = innerWidth, t = theme(), f = frame(), set = (n, x) => document.documentElement.style.setProperty(n, x + "px");
  framed = JSON.stringify(f);
  const high = !sheet() ? 0 : aligning ? $("align-bar").offsetHeight + 24 : $(Object.values(POPS).find(p => !$(p).hidden)).offsetHeight + 86; // with the row of tools below it
  document.body.classList.toggle("sheeted", high > 0); set("--sheet", high);
  stage.gl.setClearColor(up ? t.page : t.scene); // on a phone the controls lie on the picture
  const w = Math.max(200, width - f.left - f.right), h = Math.max(160, innerHeight - f.top - f.bottom);
  set("--foot", f.bottom); set("--head", f.top); set("--rail", $("rail").hidden ? 0 : $("rail").offsetWidth + (docked() ? 0 : 24)); set("--col", f.right);
  set("--mid", up ? width / 2 : f.left + w / 2); set("--wide", up ? width : w);
  if (sized && standing() && standing() === stage.view && !aligning) sized = false; // a view that was not turned by hand always shows all of the picture
  const room = high ? 0 : aligning || rec?.both ? low() ? 40 : up && !aligning ? 112 : 82 : 0;
  if (follows) { v.width = v.height = "100%"; stage.resize(innerWidth, innerHeight, side.top, 14, 14, 14, undefined, true); dirty = true; return; } // turned by the first one
  if (twin) {
    const all = up ? { x: 0, y: f.top, w: width, h: Math.max(200, innerHeight - f.top - f.bottom - 70) } : { x: f.left, y: f.top, w, h }, half = twin.place(all, up);
    Object.assign(v, { left: all.x + "px", top: half.y + "px", width: half.w + "px", height: half.h + "px" });
    stage.resize(half.w, half.h, half.top, 14, 14, 14, undefined, sized, glide); sized = true;
  } else if (film.on) {
    const x = up ? 8 : f.left + 8, y = up ? 104 : f.top + 8, W = up ? width - 16 : w - 64, H = up ? Math.max(120, innerHeight - y - f.bottom - 70) : h - 16, [a, b] = FORMATS[film.data.format], k = Math.min(W / a, H / b);
    Object.assign(v, { left: x + (W - a * k) / 2 + "px", top: y + (H - b * k) / 2 + "px", width: a * k + "px", height: b * k + "px" });
    stage.resize(a * k, b * k, 0, 0, 0, 0, undefined, true);
  } else if (docked()) {
    Object.assign(v, { left: f.left + "px", top: f.top + "px", width: w + "px", height: h + "px" });
    stage.resize(w, h, 14 + room, 14, 14, 14, undefined, sized, glide);
    sized = true;
  } else {
    Object.assign(v, { left: 0, top: 0, width: width + "px", height: "100%" });
    if (up) stage.resize(width, innerHeight, 112 + room + (aligning ? 10 : 0), high || Math.max(280, f.bottom + (editing ? 14 : 78)), aligning ? 24 : 8, aligning ? 24 : 8, undefined, sized, glide);
    else stage.resize(width, innerHeight, f.top + room, f.bottom, f.left, f.right, undefined, sized, glide);
    sized = true;
  }
  if (glide && was) morph(box, was); else box.getAnimations().forEach(a => a.cancel());
  dirty = true;
}
// The box of the picture grew or shrank: it goes there in a moment, as one piece.
function morph(box, was) {
  const r = box.getBoundingClientRect();
  if (!was.width || !r.width || Math.abs(was.x - r.x) + Math.abs(was.y - r.y) + Math.abs(was.width - r.width) + Math.abs(was.height - r.height) < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  box.animate([{ transformOrigin: "0 0", transform: `translate(${was.x - r.x}px, ${was.y - r.y}px) scale(${was.width / r.width}, ${was.height / r.height})` }, { transformOrigin: "0 0", transform: "none" }], { duration: 420, easing: "cubic-bezier(.45, 0, .55, 1)" });
}
{ const o = new ResizeObserver(() => { if (sheet()) resize(); }); for (const p of ["align-bar", ...Object.values(POPS)]) o.observe($(p)); } // a list in it grew
addEventListener("resize", () => { snapping = true; wearHigh(); layout(); resize(false); panels.fit(); snapping = false; });
addEventListener("hashchange", () => { const x = items.find(i => i.name === decodeURIComponent(location.hash.slice(1))); if (x && x.name !== rec?.name) openServed(x); });
const wearLook = () => { takeLook(); lanes = null; dirty = true; resize(false); panels.dress(dress); if (film.on) film.refresh(); };
onLook(wearLook); wearLook();
function showExample(hide, told = true) {
  if (hide === exampleHidden()) return;
  hideExample(hide); showStyle(); list();
  if (told && hide) say("Example hidden.", "", ["Undo", () => showExample(false)]);
}
startStyle(say, () => pop(null), {
  example: hide => showExample(hide, false),
  reset() { // the page starts again with nothing chosen
    if (picking || live) { say("Close Live first.", "bad"); return; }
    if (busy) { say("Wait until saving is done, or stop it.", "bad"); return; }
    if (!rec || rec.name === EXAMPLE || isServed(rec.name)) { resetAll(); return; } // it opens again by itself
    say(`This closes ${$("name").textContent}.`, "ask", ["Reset", resetAll]);
  },
});
markView("3d");

let before = 0;
// How smooth it runs. On a phone it goes to the log every 2 s while Live or Align is open (Main.java).
const perf = { frames: 0, slow: 0, worst: 0, js: 0, most: 0, since: 0, last: 0, reads: 0, read: 0, gap: 0, low: Infinity, lag: 0 };
function timed(t, ms) {
  const p = perf, gap = p.last ? t - p.last : 0; p.last = t; p.frames++; if (gap > 34) p.slow++; p.worst = Math.max(p.worst, gap); p.js += ms; p.most = Math.max(p.most, ms);
  if (t - p.since < 2000) return;
  if (phone && (rec?.live || aligning)) console.info(`perf ${p.frames} frames in ${((t - p.since) / 1000).toFixed(1)} s, ${p.slow} slow, longest ${p.worst.toFixed(0)} ms; drawing ${(p.js / p.frames).toFixed(1)} ms each, at most ${p.most.toFixed(0)} ms${rec?.live ? `; ${p.reads} reads, longest pause ${p.gap.toFixed(0)} ms, heat late by up to ${p.lag === 0 || p.low === Infinity ? 0 : (p.lag * 1000).toFixed(0)} ms` : ""}${aligning ? ", aligning" : ""}`);
  Object.assign(p, { frames: 0, slow: 0, worst: 0, js: 0, most: 0, since: t, reads: 0, gap: 0, lag: 0 });
}
function tick(t) {
  requestAnimationFrame(tick);
  const a = performance.now();
  try { aFrame(t); } finally { timed(t, performance.now() - a); }
}
function aFrame(t) {
  const dt = Math.min(0.1, (t - before) / 1000);
  before = t;
  if (playing) {
    if (last) now += (t - last) / 1000 * speed;
    last = t; dirty = true;
    if (now >= until()) { now = until(); play(false); }
  }
  if (busy) return;
  if (rec) sweep();
  film.step(dt); twin?.follow();
  if (t < gliding) dirty = true; // the scales at the sides are drawn at each size they pass
  if (!dirty && !stage.move && !Object.values(stage.held).some(Boolean)) return;
  dirty = film.playing;
  if (rec) {
    updateColours();
    if (rec.sound && updateSound(dt)) dirty = true;
    updateCamera();
    if (rec.heat && updateHeat(dt)) dirty = true;
    if (stage.blend > 0) updateMix();
  }
  if (stage.render(dt)) dirty = true;
  nameView();
  if (!rec) drawTime(); // empty
  if (!rec || !count()) return;
  const g = over();
  if (film.on) { film.follow(); film.over(g, stage.w, stage.h); const f = fit($("film")); film.draw(...f); } else drawMarks(g, 1, true);
  drawBar(); drawFreq(); drawScale(); drawMixMap(); drawTime(); twin?.draw(); editor.draw(); side.drawn++; watch(t); listShapes(); panels.draw();
  if (rec.live && !rec.look) $("rec").lastElementChild.textContent = `Recording ${now.toFixed(0)} s`;
  $("clock").textContent = film.on ? `${film.v.toFixed(2)} / ${film.length.toFixed(1)} s` : rec.live ? `${now.toFixed(0)} s of ${rec.duration.toFixed(0)} s${rec.before ? `, and ${rec.before.toFixed(0)} s before` : ""}` : `${now.toFixed(2)} / ${rec.duration.toFixed(1)} s`;
}
requestAnimationFrame(tick);

// ---------- recordings ----------
const records = () => served || !!phone?.live;
let items = [], served = false; // served: there is a PC program behind this page, which can also record
if (phone && !follows) {
  document.body.classList.add("phone"); for (const o of [...$("n-past").options]) if (+o.value > 10) o.remove(); // a phone has less memory
  $("files").parentElement.onclick = e => { e.preventDefault(); phone.add(); };
  onLook(() => { const t = theme(); phone.ground(t.page, !!t.day); }); { const t = theme(); phone.ground(t.page, !!t.day); }
  window.onPhone = async (what, value) => {
    if (what === "away") { play(false); sending?.(); }
    if (what === "plugged") plugged();
    if (what === "here" && picking && !live) lookForDevices(); // it was closed when the app went away
    if (what === "copying") say(`Copying the recording: ${value} MB`, "wait");
    if (what === "failed") say(`Could not copy it: ${value}`, "bad");
    if (what !== "added") return;
    await list();
    const got = value.split("\n"), fresh = items.filter(x => got.includes(x.name)); // also one that was here before
    if (!value) say("There is no recording in it.", "bad");
    else { say(fresh.length === 1 ? "" : "Copied.", "good"); if (fresh.length === 1) { $("library").close(); openServed(fresh[0]); } }
  };
  window.onBack = () => { // closes what was opened last; false: nothing is open, so the app steps aside
    const d = [...document.querySelectorAll("dialog[open]")].at(-1);
    if (d && (d.id !== "library" || rec)) d.close(); else if (d) return false;
    else if (document.querySelector("#here:not([hidden])")) closeHere();
    else if (aligning) setAligning(false, true);
    else if (Object.values(POPS).some(p => !$(p).hidden)) pop(null);
    else if (tool) pickTool(null);
    else if (film.on && document.body.classList.contains("sheet")) film.sheet(false);
    else if (film.on) setFilm(false);
    else if (editing) setEdit(false);
    else if (twin) setPair(false);
    else return false;
    dirty = true; return true;
  };
}
// Asks before something goes away.
function sure(question, more, word, act) {
  $("sure-title").textContent = question; $("sure-more").textContent = more; $("sure-go").textContent = word;
  $("sure-go").onclick = () => { $("sure").close(); act(); };
  $("sure").showModal(); $("sure-keep").focus();
}
// Takes a recording off the phone. The copy on the PC is not touched.
function removeHere(x) {
  phone.remove(x.name, true); list();
  say(`${x.name.split("/")[1]} deleted.`, "", ["Undo", () => { phone.remove(x.name, false); list(); }]);
}
async function list() {
  try { const r = await fetch("api/recordings"); served = r.ok && !phone; items = r.ok ? await r.json() : []; } catch { items = []; served = false; }
  const drawn = [];
  $("cards").replaceChildren(...items.map(x => {
    const b = document.createElement("button"), s = document.createElement("strong"), d = document.createElement("span"), [group, name] = x.name.split("/");
    b.className = "card";
    s.textContent = name;
    d.textContent = [[(x.parts.includes("sound") || x.parts.includes("a1")) && "Sound", x.parts.includes("thermal") && "Heat", x.parts.includes("video") && "Camera"].filter(Boolean).join(" + "), x.seconds && `${x.seconds.toFixed(0)} s`, x.date, group].filter(Boolean).join(", ");
    const words = document.createElement("div");
    words.append(s, d); b.append(words);
    if (x.parts.includes("video")) b.append(thumb(place(x.name).replace("session", "picture"))); else { const i = thumb(""); b.append(i); drawn.push([x, i]); }
    b.onclick = () => { $("library").close(); openServed(x); };
    return phone ? behind(b, "Delete", "trash", `Delete ${name} from this phone`, () => removeHere(x)) : b;
  }));
  const none = !items.length;
  if (none) { const p = document.createElement("div"); p.className = "nothing"; p.innerHTML = '<svg aria-hidden="true"><use href="#i-folder"/></svg><span>No recordings</span>'; $("cards").append(p); }
  if (!exampleHidden()) $("cards").append(exampleCard());
  layout();
  for (const [x, i] of drawn) await drawThumb(x, i).catch(() => {}); // one after the other, when the list is already there
}
function thumb(src) { const i = document.createElement("img"); i.loading = "lazy"; i.alt = ""; if (src) i.src = src; i.onerror = () => i.removeAttribute("src"); return i; }
const thumbs = new Map(); // the drawn ones, in the colours they were drawn with
async function drawThumb(x, img) {
  const key = `${x.name} ${x.date} ${tone.heat} ${tone.sound}`;
  if (!thumbs.has(key)) {
    const r = await fetch(place(x.name).replace("session", "picture")); if (!r.ok) return;
    const c = paintThumb(r.headers.get("Content-Type") || "", new Uint8Array(await r.arrayBuffer()), { heat: stopsOf(tone.heat), sound: stopsOf(tone.sound) });
    if (c) thumbs.set(key, c.toDataURL("image/png"));
  }
  if (thumbs.has(key)) img.src = thumbs.get(key);
}
function exampleCard() {
  const card = document.createElement("button"), words = document.createElement("div"), title = document.createElement("strong"), what = document.createElement("span");
  card.className = "card"; card.id = "example"; title.textContent = "Example"; what.textContent = "Computed, not measured"; words.append(title, what); card.append(words, thumb("example/thumb.jpg"));
  card.onclick = () => { $("library").close(); openExample(); };
  return behind(card, "Hide", "hide", "Hide the example", () => showExample(true));
}
// Slide a recording to the left and what can be done to it shows behind it: Delete on a phone, Hide on the example.
// Both say so afterwards with Undo. The Delete key does the same for the one that has the keyboard.
let swiped = null;
const shut = row => { if (!row) return; row.style.setProperty("--dx", "0px"); row.classList.remove("open"); row.querySelector(".behind").tabIndex = -1; if (swiped === row) swiped = null; };
addEventListener("pointerdown", e => { if (swiped && !swiped.contains(e.target)) shut(swiped); }, true);
function behind(card, word, icon, text, act) {
  const row = document.createElement("div"), back = document.createElement("button"), wide = () => back.offsetWidth;
  row.className = "swipe"; back.className = "behind" + (icon === "trash" ? " danger" : ""); back.tabIndex = -1; back.ariaLabel = text;
  back.innerHTML = `<svg aria-hidden="true"><use href="#i-${icon}"/></svg><span>${word}</span>`;
  back.onclick = () => { shut(row); act(); };
  const open = () => { if (swiped && swiped !== row) shut(swiped); row.style.setProperty("--dx", -wide() + "px"); row.classList.add("open"); back.tabIndex = 0; swiped = row; };
  let start = null, dx = 0, moved = false;
  card.addEventListener("pointerdown", e => { if (e.button || !e.isPrimary) return; start = [e.clientX, e.clientY, row.classList.contains("open") ? -wide() : 0]; moved = false; dx = start[2]; });
  card.addEventListener("pointermove", e => {
    if (!start) return;
    const mx = e.clientX - start[0], my = e.clientY - start[1];
    if (!moved) {
      if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) { start = null; return; } // the list scrolls
      if (Math.abs(mx) < 10) return;
      moved = true; card.setPointerCapture(e.pointerId); row.classList.add("moving"); if (swiped && swiped !== row) shut(swiped);
    }
    dx = Math.min(0, Math.max(-wide() * 1.3, start[2] + mx)); row.style.setProperty("--dx", dx + "px");
  });
  const end = () => { if (!start) return; start = null; row.classList.remove("moving"); if (moved) { if (dx < -wide() / 2) open(); else shut(row); } };
  card.addEventListener("pointerup", end); card.addEventListener("pointercancel", end);
  const go = card.onclick;
  card.onclick = e => { if (moved) { moved = false; return; } if (row.classList.contains("open")) { shut(row); return; } go(e); };
  card.addEventListener("keydown", e => { if (e.key === "Delete") { e.preventDefault(); act(); } });
  row.append(back, card); return row;
}
list().then(async () => {
  if (follows) { window.side = side; return; }
  const want = items.find(x => x.name === decodeURIComponent(location.hash.slice(1)));
  let opens = null;
  if (want) opens = openServed(want); else if (!exampleHidden() && (decodeURIComponent(location.hash.slice(1)) === EXAMPLE || !items.length && !localStorage.getItem("met"))) opens = openExample(); else $("library").showModal(); // the very first start shows what it is for
  localStorage.setItem("met", "true");
  phone?.ready();
  if (putBack) { await opens; say("All settings are reset.", "good", ["Undo", () => bringBack(putBack)]); }
});
layout(); panels.fit(); // windows from last time, perhaps from another screen
