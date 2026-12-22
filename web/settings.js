import { beside } from "./beside.js";
// What the program remembers about how you like it, and putting all of that back. Never touched: recordings, what was drawn
// in them, presets you saved, and the alignment, which was measured.
export const KEYS = ["look", "tone", "blend", "scale", "heights", "whole", "windows", "sources", "compare", "example", "first", "session:Example"];

// From the kept values to the wanted ones: a wanted value is put back, all others go. Returns what was there.
export function put(box, wanted) {
  const was = {};
  for (const k of KEYS) {
    const v = box.getItem(k);
    if (v !== null) was[k] = v;
    if (typeof wanted[k] === "string") box.setItem(k, wanted[k]); else if (v !== null) box.removeItem(k);
  }
  return was;
}
// It happens while the page starts again, before anything has read a setting: a page that closes still writes some.
export let before = null; // after a reset: what was there
const ask = wanted => { sessionStorage.setItem("settings", JSON.stringify(wanted)); location.reload(); };
export const resetAll = () => ask({ values: {} }), bringBack = values => ask({ values, undo: true });
if (!beside && globalThis.sessionStorage && globalThis.location) try {
  const wanted = JSON.parse(sessionStorage.getItem("settings"));
  sessionStorage.removeItem("settings");
  if (wanted) { const was = put(localStorage, wanted.values); if (!wanted.undo) before = was; }
} catch { /* private window: nothing is kept anyway */ }

// The example in the list of recordings.
export const exampleHidden = () => { try { return localStorage.getItem("example") === "hidden"; } catch { return false; } };
export const hideExample = on => { if (on) localStorage.setItem("example", "hidden"); else localStorage.removeItem("example"); };

// Which device of a kind is taken first: the one chosen last, or put on top under UI, Settings. By name, which stays the same
// when it is plugged in again.
const order = () => { try { return JSON.parse(localStorage.getItem("first")) || {}; } catch { return {}; } }, keepOrder = o => localStorage.setItem("first", JSON.stringify(o));
export const firstOf = kind => order()[kind] || [];
export function meet(kind, names) { const o = order(), l = o[kind] || []; o[kind] = [...l, ...names.filter(n => !l.includes(n))]; keepOrder(o); } // new ones go last
export function prefer(kind, names) { const o = order(), l = o[kind] || []; o[kind] = [...names, ...l.filter(n => !names.includes(n))]; keepOrder(o); }
export function raise(kind, name) { const l = firstOf(kind), i = l.indexOf(name); if (i > 0) { l.splice(i - 1, 2, name, l[i - 1]); keepOrder({ ...order(), [kind]: l }); } }
export function forget(kind, name) { const o = order(); o[kind] = (o[kind] || []).filter(n => n !== name); if (!o[kind].length) delete o[kind]; keepOrder(o); }
// Of what is there now, the one that comes first. null: none of them was seen before.
export const pickFirst = (kind, there) => { for (const n of firstOf(kind)) { const d = there.find(x => x.name === n); if (d) return d; } return null; };
