// The looks: what an imported file can do, and that every ready-made one can be read.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import * as l from "../web/looks.js";

test("a look survives export and import", () => {
  const mine = l.clean({ ...l.PRESETS.glass, name: "Taller 3", tone: "own", toneOwn: "#203040", corner: 12.5 });
  assert.deepEqual(l.fromFile(l.toFile(mine)), mine);
  assert.equal(l.same(mine, { ...mine, name: "another name" }), true);
  assert.equal(l.same(mine, { ...mine, ends: "sharp" }), false);
  assert.deepEqual(l.clean({ ...mine, icons: { heat: "coil" }, logo: "letter", word: "none" }), mine); // older ones could change the drawings
});

test("a file brings in known choices only", () => {
  for (const bad of ["", "{", "[]", "null", "{}", '{"kind":"other","look":{}}', `{"kind":"${l.KIND}"}`]) assert.throws(() => l.fromFile(bad), /not a look/);
  const x = l.clean({ tone: "__proto__", accent: "constructor", toneOwn: "red;} body{", accentOwn: '"/><script>', font: "url(x)", logo: "toString", corner: 1e9, line: -5, clear: "40", panel: ["dock"], icons: { heat: "<b>", nothing: "x" }, name: "  ", extra: 1 });
  assert.deepEqual(x, { ...l.FIRST, corner: 23, line: 1 });
  assert.equal(l.clean({ name: "x".repeat(99) }).name.length, 30);
});

test("text, accent and chosen buttons can be read in every look", () => {
  const own = ["#000000", "#808080", "#ffffff", "#ffe600", "#7a0000"].flatMap(toneOwn => ["#000000", "#ffffff", "#808080", "#ff0000"].map(accentOwn => ({ ...l.FIRST, name: toneOwn + accentOwn, tone: "own", accent: "own", toneOwn, accentOwn })));
  const all = [...Object.values(l.PRESETS), ...Object.keys(l.TONES).flatMap(tone => Object.keys(l.ACCENTS).map(accent => ({ ...l.FIRST, name: tone + accent, tone, accent }))), ...own];
  for (const look of all) {
    const c = l.colours(look), known = look.tone !== "own";
    assert.ok(l.contrast(c.ink, c.pane) >= (known ? 7 : 3.9), `${look.name}: text ${l.contrast(c.ink, c.pane)}`);
    assert.ok(l.contrast(c.soft, c.pane) >= (known ? 4.5 : 2.2), `${look.name}: quiet text ${l.contrast(c.soft, c.pane)}`);
    assert.ok(l.contrast(c.accent, c.pane) >= 2.9, `${look.name}: accent ${l.contrast(c.accent, c.pane)}`);
    assert.ok(l.contrast(c.on, c.accent) >= 4.5, `${look.name}: on accent`);
  }
});

test("every choice leads to something that exists", () => {
  for (const [k, p] of Object.entries(l.PRESETS)) assert.deepEqual(l.clean(p), p, k);
  const html = readFileSync(new URL("../web/index.html", import.meta.url), "utf8"), css = readFileSync(new URL("../web/style.css", import.meta.url), "utf8");
  for (const k in l.ICONS) assert.ok(html.includes(`id="i-${k}"`), k);
  for (const [k, f] of Object.entries(l.FONTS)) if (k !== "system") assert.ok(css.includes(`font-family: "${f}"`) || css.includes(`font-family: ${f};`), f);
  for (const [, file] of css.matchAll(/url\((vendor\/[^)]+)\)/g)) assert.ok(existsSync(new URL("../web/" + file, import.meta.url)), file);
  const known = new Set(Object.keys(l.variables(l.FIRST)));
  for (const [, v] of css.matchAll(/var\((--(?:page|scene|pane|ink|soft|line|accent|on|field|lane|pick|live|glass|menu|over|hi|veil2?|edge|lift|r2?|dot|fs|tall|font|chosen[a-z-]*|iw|cap|join))\b/g)) assert.ok(known.has(v), v);
  for (const look of Object.values(l.PRESETS)) assert.ok(!/undefined|NaN|null/.test(l.mark(look, 32)), look.name);
});
