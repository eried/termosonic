// The chosen look: puts it on the page, keeps it, and the panel to change it. What a look is stands in looks.js.
import { ACCENTS, CHOICES, FIRST, FONTS, ICONS, MARKS, NAME, PRESETS, TOOLS, TONES, classes, clean, colours, family, fromFile, iconPath, mark, same, toFile, variables } from "./looks.js";

import { phone, saveFile } from "./phone.js";

const $ = id => document.getElementById(id);
const load = (key, other) => { try { return JSON.parse(localStorage.getItem(key)) ?? other; } catch { return other; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window: lasts until it closes */ } };
if (load("mark", "") !== FIRST.logo) { // the program got a new icon: a look kept from before wears it too, once
  const was = load("look", null);
  if (was) store("look", { ...was, logo: FIRST.logo, plate: FIRST.plate });
  store("mark", FIRST.logo);
}
if (!load("named", false)) { // the tools got room for their names: a look kept from before shows them too, once
  const was = load("look", null);
  if (was) store("look", { ...was, labels: "yes" });
  store("named", true);
}
let look = clean(load("look", FIRST)), own = [load("looks", [])].flat().map(clean), past = [];
const listeners = [];
export const theme = () => ({ ...colours(look), family: family(look.font), size: { small: 14, normal: 15, big: 17 }[look.size], read: look.read, dock: look.panel === "dock", flat: look.panel === "dock" || look.panel === "none" });
export const onLook = f => { listeners.push(f); };

export function dress(doc = document) { // also for graphs in windows of their own
  const root = doc.documentElement;
  for (const [k, v] of Object.entries(variables(look))) root.style.setProperty(k, v);
  root.style.colorScheme = colours(look).day ? "light" : "dark";
  doc.body.classList.remove(...[...doc.body.classList].filter(c => /^(panel|chosen|names|word)-/.test(c)));
  doc.body.classList.add(...classes(look));
}
function wear() {
  dress();
  const c = colours(look);
  document.querySelector("meta[name=theme-color]").content = look.panel === "dock" ? c.pane : c.page; // the installed program colours the window's buttons after it
  $("mark").innerHTML = mark(look, 30);
  $("word").replaceChildren(...NAME.map(t => { const b = document.createElement("b"); b.textContent = t; return b; })); $("word").ariaLabel = NAME.join("");
  for (const k in ICONS) $("i-" + k).innerHTML = `<path d="${iconPath(look, k)}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`;
  document.querySelector("link[rel=icon]").href = "data:image/svg+xml," + encodeURIComponent(mark({ ...look, plate: look.plate === "none" ? "dark" : look.plate }, 64));
  document.fonts.load(`600 15px ${family(look.font)}`).then(() => listeners.forEach(f => f()));
  listeners.forEach(f => f());
}
// step: false while a slider or colour is still moving, so that Undo takes back the whole move.
let moving = false;
function change(next, step = true) {
  if (!moving) { past.push(look); if (past.length > 80) past.shift(); }
  moving = !step;
  look = clean(next); store("look", look); wear(); draw();
}

// ---------- the panel ----------
const el = (tag, props = {}, ...inside) => { const e = Object.assign(document.createElement(tag), props); e.append(...inside); return e; };
const chip = (key, text, on, run, before = "") => { const b = el("button", { className: "chip", onclick: run }); if (before) b.innerHTML = before; b.append(text); b.dataset.k = key; if (on !== null) b.ariaPressed = on; return b; };
const dot = c => `<i class="dot" style="background:${c}"></i>`;
const set = (k, v) => () => change({ ...look, [k]: v });
const group = (title, ...inside) => [el("p", { textContent: title }), el("div", { className: "row", role: "group", ariaLabel: title }, ...inside)];
const pick = (title, k, names = CHOICES[k]) => group(title, ...Object.entries(names).map(([v, t]) => chip(`${k}-${v}`, t, look[k] === v, set(k, v))));
function ownColour(k, on) { // the last chip of a row of colours: any colour
  const i = el("input", { type: "color", value: look[k + "Own"], ariaLabel: "Own colour" }), l = el("label", { className: "chip" }, i, "Own");
  l.ariaPressed = on; i.dataset.k = k + "Own";
  i.oninput = () => change({ ...look, [k]: "own", [k + "Own"]: i.value }, false); i.onchange = () => { moving = false; };
  return l;
}
function slide(title, k, min, max, step, unit = "") {
  const out = el("span", { textContent: look[k] + unit }), i = el("input", { type: "range", min, max, step, value: look[k] });
  i.dataset.k = k; i.oninput = () => { out.textContent = i.value + unit; change({ ...look, [k]: +i.value }, false); }; i.onchange = () => { moving = false; };
  return el("label", { className: "slide" }, title, out, i);
}
// A small drawing of the app in a look.
function small(l) {
  const c = colours(l), r = Math.min(7, l.corner * 0.45), dock = l.panel === "dock", bare = l.panel === "none", box = (x, y, w, h) => bare ? "" : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c.pane}" stroke="${c.line}" stroke-width=".7"/>`, id = `s${Math.random().toString(36).slice(2)}`;
  return `<svg viewBox="0 0 120 76" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#2a0f5c"/><stop offset=".5" stop-color="#c03a5c"/><stop offset="1" stop-color="#fbb33c"/></linearGradient></defs><rect width="120" height="76" fill="${dock ? c.pane : c.page}"/>${dock ? `<rect x="13" y="11" width="93" height="46" fill="${c.scene}"/>` : box(4, 4, 34, 9) + box(78, 4, 38, 9) + box(4, 17, 10, 36)}
  <path d="M44 18l36 3v22l-36 3z" fill="#4c4660"/><path d="M28 55q12-3 18-16 6-9 12 1 6 9 12 4 7-5 16 11z" fill="url(#${id})"/><rect x="${dock ? 110 : 108}" y="18" width="3.500" height="32" rx="${Math.min(1.7, r)}" fill="url(#${id})"/>
  <g fill="${c.soft}">${[21, 28, 35, 42].map((y, i) => `<circle cx="${dock ? 6.5 : 9}" cy="${y}" r="1.600" fill="${i === 1 ? c.accent : c.soft}"/>`).join("")}<rect x="8" y="${dock ? 4.5 : 7.5}" width="22" height="2.500" rx="1" fill="${c.ink}"/><rect x="84" y="${dock ? 4.5 : 7.5}" width="12" height="2.500" rx="1"/></g>
  <rect x="5" y="62" width="110" height="9" rx="${Math.min(3, r)}" fill="${c.lane}"/><path d="M6 69l20-1 8-3 30-1 20 1 30-1" fill="none" stroke="${c.accent}"/></svg>`;
}
function ready(l, key, gone) {
  const b = el("button", { onclick: () => change(l) }), d = el("div", { className: "look" }, b);
  b.innerHTML = small(l); b.append(l.name); b.dataset.k = key; b.ariaPressed = same(l, look) && (!gone || l.name === look.name);
  if (gone) { const x = el("button", { className: "gone", ariaLabel: `Delete ${l.name}`, title: "Delete", onclick: gone }); x.innerHTML = '<svg><use href="#i-close"/></svg>'; d.append(x); }
  return d;
}
let say = () => {}, opened = new Set(["Colours"]);
const section = (title, ...inside) => { const d = el("details", { open: opened.has(title) }, el("summary", { textContent: title }), ...inside); d.ontoggle = () => { opened[d.open ? "add" : "delete"](title); }; return d; };
const keepOwn = () => store("looks", own);

function draw() {
  const host = $("looks"), focus = document.activeElement?.dataset?.k;
  if (host.hidden) return;
  if (moving) return; // the slider under the finger must stay the same one
  const top = host.scrollTop, undo = chip("undo", "Undo", null, () => { look = past.pop(); store("look", look); wear(); draw(); });
  undo.disabled = !past.length;
  const head = el("div", { className: "head" }, el("h2", { textContent: "Style" }), undo), shut = el("button", { className: "round", ariaLabel: "Close", onclick: close });
  shut.innerHTML = '<svg><use href="#i-close"/></svg>'; head.append(shut);
  const free = Object.values(PRESETS).some(p => p.name === look.name) ? "My style" : look.name, name = el("input", { id: "l-name", type: "text", maxLength: 30, value: free, ariaLabel: "Name of this style" });
  name.dataset.k = "name"; name.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") keep.click(); if (e.key === "Escape") close(); };
  const keep = chip("keep", "Save", null, () => {
    const l = clean({ ...look, name: name.value || "My style" }), at = own.findIndex(x => x.name === l.name);
    if (at < 0) own.push(l); else own[at] = l;
    look = l; store("look", look); keepOwn(); draw(); say(`Saved as ${l.name}.`, "good");
  });
  keep.classList.add("main");
  const file = el("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: async () => { const f = file.files[0]; file.value = ""; if (f) bring(await f.text()); } });
  const tools = Object.entries(TOOLS).map(([k, t]) => el("div", { className: "tool", role: "group", ariaLabel: `Icon for ${t}` }, t, el("div", { className: "row" }, ...Object.entries(ICONS[k]).map(([v, [n, d]]) => {
    const b = chip(`icon-${k}-${v}`, "", iconPath(look, k) === d, () => change({ ...look, icons: { ...look.icons, [k]: v } }), `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`);
    b.ariaLabel = b.title = n; return b;
  }))));
  const marks = group("Icon of the program", ...Object.entries(MARKS).map(([k, [n]]) => { const b = chip(`logo-${k}`, "", look.logo === k, set("logo", k), mark({ ...look, logo: k, plate: look.plate === "none" ? "dark" : look.plate }, 38)); b.ariaLabel = b.title = n; return b; }));
  marks[1].classList.add("marks");
  host.replaceChildren(head,
    el("h3", { textContent: "Ready-made" }), el("div", { className: "ready" }, ...Object.entries(PRESETS).map(([k, l]) => ready(l, "p-" + k))),
    ...(own.length ? [el("h3", { textContent: "My styles" }), el("div", { className: "ready" }, ...own.map((l, i) => ready(l, "o-" + i, () => { const [was] = own.splice(i, 1); keepOwn(); draw(); say(`${was.name} deleted.`, "", ["Undo", () => { own.splice(i, 0, was); keepOwn(); draw(); }]); })))] : []),
    el("h3", { textContent: "Keep and share" }), el("div", { className: "row" }, name, keep),
    el("div", { className: "row", style: "margin:8px 0 18px" }, chip("export", "Export to a file", null, () => {
      const l = { ...look, name: name.value || look.name }, file = `${l.name.replace(/[^\p{L}\p{N}-]+/gu, "_")}.style.json`;
      saveFile(new Blob([toFile(l)], { type: "application/json" }), file).then(place => say(place ? `Style saved in ${place}.` : "Style exported.", "good", place ? ["Share", () => phone.share()] : null), e => say(`Could not save: ${e.message}`, "bad"));
    }), chip("import", "Import a file", null, () => file.click()), file),
    section("Colours", ...group("Background", ...Object.entries(TONES).map(([k, t]) => chip(`tone-${k}`, t[0], look.tone === k, set("tone", k), dot(t[2]))), ownColour("tone", look.tone === "own")),
      ...group("Accent, for the one thing that matters", ...Object.entries(ACCENTS).map(([k, t]) => chip(`accent-${k}`, t[0], look.accent === k, set("accent", k), dot(t[1]))), ownColour("accent", look.accent === "own"))),
    section("Panels and buttons", ...pick("Panels", "panel"), ...(look.panel === "glass" ? [slide("See through", "clear", 0, 80, 1, " %")] : []), slide("Round corners", "corner", 0, 23, 1, " px"), ...pick("The chosen button", "sel"), ...pick("Size", "size")),
    section("Lettering", ...group("Letters", ...Object.entries(FONTS).map(([k, t]) => { const b = chip(`font-${k}`, k === "system" ? "As the system" : k === "easy" ? "Atkinson, easy to read" : t, look.font === k, set("font", k)); b.style.fontFamily = family(k); return b; })), ...pick("Values on the picture", "read")),
    section("Icons", slide("Thickness", "line", 1, 2.6, 0.1), ...pick("Line ends", "ends"), ...pick("Names of the tools", "labels"), el("p", { textContent: "Choose each one" }), ...tools),
    section("Name and program icon", ...pick("Name in the corner", "word"), ...marks, ...pick("Colour of the icon", "paint"), ...pick("Behind the icon", "plate")));
  host.scrollTop = top;
  if (focus) host.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}
function bring(text) {
  try { const l = fromFile(text), at = own.findIndex(x => x.name === l.name); if (at < 0) own.push(l); else if (!same(own[at], l)) { l.name = `${l.name.slice(0, 26)} 2`; own.push(l); } keepOwn(); change(l); say(`${l.name} imported.`, "good"); } catch (e) { say(e.message, "bad"); }
}
let back = null, gone = () => {};
export function close() { if ($("looks").hidden) return; $("looks").hidden = true; document.body.classList.remove("styling"); gone(); back?.focus?.({ preventScroll: true }); }
export function openStyle() { back = document.activeElement; $("looks").hidden = false; document.body.classList.add("styling"); draw(); $("looks").querySelector("[aria-label=Close]").focus({ preventScroll: true }); }
// tell(text, kind, [button, action]) shows a short message. closed runs when the panel has gone.
export function startStyle(tell, closed) {
  say = tell; gone = closed;
  $("looks").addEventListener("keydown", e => { if (e.key === "Escape") close(); if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.target.matches("input:not([type=range]):not([type=checkbox])")) { e.preventDefault(); e.stopPropagation(); $("looks").querySelector("[data-k=undo]")?.click(); } if (!(e.ctrlKey || e.metaKey)) e.stopPropagation(); }); // letters typed here are not the keys of the app
  $("looks").addEventListener("pointerup", () => { if (moving) { moving = false; draw(); } });
  $("looks").addEventListener("change", e => { if (e.target.id !== "l-name") { moving = false; draw(); } });
  const isFile = e => e.dataTransfer?.types.includes("Files");
  addEventListener("dragover", e => { if (isFile(e)) { e.preventDefault(); document.body.classList.add("dropping"); } });
  addEventListener("dragleave", e => { if (!e.relatedTarget) document.body.classList.remove("dropping"); });
  addEventListener("drop", async e => { if (!isFile(e)) return; e.preventDefault(); document.body.classList.remove("dropping"); const f = e.dataTransfer.files[0]; if (f) { if (f.size > 1e5) say("This file is not a style.", "bad"); else bring(await f.text()); } });
}
wear();
