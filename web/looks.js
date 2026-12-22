// How the app looks. A look is a small object of choices. Everything here only turns choices into colours, sizes and
// drawings, so it can be tested without a page and an imported file can never bring in anything but known choices.
export const NAME = ["Termo", "sonic"];
export const KIND = "heat-and-sound-look"; // marks an exported file, also if the program gets another name

// name: [shown, behind everything, panels, text, quiet text, lines]
export const TONES = {
  grey: ["Grey", "#232424", "#2d2e2e", "#ececeb", "#a9aaa8", "#414342"],
  graphite: ["Graphite", "#121415", "#1a1d1f", "#e9ecec", "#969fa2", "#2e3335"],
  black: ["Black", "#060708", "#0d0f10", "#eef1f2", "#98a1a5", "#262b2e"],
  warm: ["Warm", "#141110", "#1e1a18", "#efe9e4", "#a69a92", "#352e2a"],
  navy: ["Deep blue", "#0a1016", "#111a22", "#e6edf2", "#8c9ba7", "#22303b"],
  forest: ["Deep green", "#0c1210", "#141c19", "#e6ede9", "#8fa097", "#26322d"],
  light: ["Light", "#e8eaea", "#f4f5f5", "#15191b", "#586166", "#cdd2d3"],
  sand: ["Sand", "#e2ddd4", "#efebe4", "#211d18", "#665d51", "#cbc3b6"],
};
export const ACCENTS = { white: ["None", "#eef1f2"], ice: ["Ice", "#a9cfe0"], blue: ["Steel blue", "#5b93c7"], amber: ["Amber", "#e0a03a"], copper: ["Copper", "#c98356"], red: ["Signal red", "#d8553f"], sage: ["Sage", "#93b39b"], violet: ["Violet", "#a39bd0"] };
export const FONTS = { instrument: "Instrument Sans", figtree: "Figtree", geist: "Geist", plex: "IBM Plex Sans", archivo: "Archivo", manrope: "Manrope", sora: "Sora", grotesk: "Space Grotesk", barlow: "Barlow", saira: "Saira Semi Condensed", easy: "Atkinson Hyperlegible Next", system: "system-ui" };
export const CHOICES = {
  panel: { dock: "Flush", float: "Floating", glass: "Glass", none: "None" },
  sel: { soft: "Quiet fill", bar: "Thin bar", line: "Outline", white: "Solid" },
  ends: { round: "Round", sharp: "Sharp" },
  labels: { yes: "Yes", no: "On hover" },
  read: { tag: "Small label", lead: "Text on a line", bare: "Only text" },
  size: { small: "Compact", normal: "Normal", big: "Large" },
};
export const RANGES = { corner: [0, 23], line: [1, 2.6], clear: [0, 80] };

// ---------- icons ----------
const o = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
// On a grid of 24, drawn as lines.
export const ICONS = {
  find: o(10.5, 10.5, 6.5) + "M15.400 15.400 20 20M7.800 10v1.500M10.500 7.800v5.200M13.200 9.300v2.600",
  measure: "M8.500 12a3.500 3.500 0 1 0 7 0 3.500 3.500 0 1 0 -7 0zM12 3v3M12 18v3M3 12h3M18 12h3",
  show: "M12 4l8.500 4.500L12 13 3.500 8.500zM3.500 12.300 12 16.800l8.500-4.500M3.500 16 12 20.500l8.500-4.500",
  colours: "M12 4a8 8 0 1 0 0 16c1.500 0 2-.9 1.700-2-.4-1.400.4-2.500 1.900-2.500H18a2.500 2.500 0 0 0 2-2.500C20 7.500 16.500 4 12 4zM8 11h.01M11 7.800h.01M15 8.500h.01",
  windows: "M4 4v16h16M7.500 15l3.700-4.700 3 2.700L19 7",
  film: "M3.500 5h17v14h-17zM8 5v14M16 5v14M3.500 9.700H8M3.500 14.300H8M16 9.700h4.500M16 14.300h4.500",
  sound: "M5 10v4M8.500 7v10M12 4v16M15.500 7v10M19 10v4",
  heat: "M9.500 13.700V6a2.500 2.500 0 0 1 5 0v7.700a4.500 4.500 0 1 1-5 0zM12 9v8",
  both: o(9, 12, 5.5) + o(15, 12, 5.5),
  ear: "M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11",
};

// ---------- the icon of the program, on a grid of 64 ----------
const MARK = '<path d="M7 25h9l14-12v38L16 39H7zM42 45c-7-8 7-14 0-26M55 53c-10-12 10-22 0-42"/>';

// ---------- colours ----------
const hex = /^#[0-9a-f]{6}$/i, parts = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const mixed = (a, b, t) => { const p = parts(a), q = parts(b); return "#" + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
export const alpha = (h, a) => `rgba(${parts(h).join(", ")}, ${a})`;
const light = h => { const [r, g, b] = parts(h).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const readable = (c, on) => { const to = light(on) > 0.18 ? "#000000" : "#ffffff"; for (let t = 0; t < 1; t += 0.1) { const m = mixed(c, to, t); if (contrast(m, on) >= 3) return m; } return to; }; // moves a colour away from its background until it can be seen

// ---------- ready-made looks ----------
const base = { tone: "grey", toneOwn: "#202428", accent: "white", accentOwn: "#a9cfe0", panel: "dock", corner: 4, clear: 34, sel: "soft", line: 1.4, ends: "round", labels: "yes", read: "tag", font: "instrument", size: "normal" };
export const PRESETS = {
  studio: { ...base, name: "Studio" },
  glass: { ...base, name: "Glass", tone: "black", accent: "ice", panel: "glass", corner: 16, line: 1.8, labels: "yes", font: "figtree" },
  bench: { ...base, name: "Bench", tone: "graphite", accent: "amber", sel: "bar", line: 1.5, ends: "sharp", labels: "yes", read: "lead", font: "plex" },
  cockpit: { ...base, name: "Cockpit", tone: "black", accent: "sage", panel: "none", corner: 0, sel: "line", line: 1.5, ends: "sharp", labels: "yes", read: "lead", font: "saira" },
  titan: { ...base, name: "Titanium", tone: "warm", accent: "copper", panel: "float", corner: 10, sel: "line", line: 1.8, labels: "yes", font: "manrope" },
  day: { ...base, name: "Daylight", tone: "light", accent: "blue", sel: "white", labels: "yes", font: "archivo" },
  darkroom: { ...base, name: "Darkroom", tone: "black", accent: "red", panel: "float", corner: 8, sel: "line", line: 1.6, labels: "yes", font: "geist" },
  clear: { ...base, name: "Easy to read", tone: "black", accent: "amber", panel: "float", corner: 10, sel: "white", line: 2.2, labels: "yes", font: "easy", size: "big" },
};
export const FIRST = PRESETS.studio;

// Only known choices get through, whatever a file or an older version says.
export function clean(x) {
  const out = { ...FIRST };
  if (!x || typeof x !== "object") return out;
  const own = (set, k) => typeof k === "string" && Object.hasOwn(set, k);
  if (typeof x.name === "string" && x.name.trim()) out.name = x.name.trim().slice(0, 30);
  if (own(TONES, x.tone) || x.tone === "own") out.tone = x.tone;
  if (own(ACCENTS, x.accent) || x.accent === "own") out.accent = x.accent;
  for (const k of ["toneOwn", "accentOwn"]) if (typeof x[k] === "string" && hex.test(x[k])) out[k] = x[k].toLowerCase();
  if (own(FONTS, x.font)) out.font = x.font;
  for (const k in CHOICES) if (own(CHOICES[k], x[k])) out[k] = x[k];
  for (const [k, [a, b]] of Object.entries(RANGES)) if (Number.isFinite(x[k])) out[k] = Math.min(b, Math.max(a, x[k]));
  return out;
}
export const same = (a, b) => { const flat = x => { const { name, ...rest } = clean(x); return JSON.stringify(rest); }; return flat(a) === flat(b); }; // the name does not count
export const toFile = look => JSON.stringify({ kind: KIND, version: 1, look: clean(look) }, null, 2) + "\n";
export function fromFile(text) {
  let x; try { x = JSON.parse(text); } catch { throw new Error("This file is not a look."); }
  if (x?.kind !== KIND || typeof x.look !== "object") throw new Error("This file is not a look.");
  return clean(x.look);
}

// ---------- from choices to what the page needs ----------
export function colours(look) {
  const t = TONES[look.tone], own = look.toneOwn, day = light(t ? t[1] : own) > 0.18, text = day ? "#15191b" : "#eef1f2";
  const [, page, pane, ink, soft, line] = t || ["", own, mixed(own, day ? "#ffffff" : text, day ? 0.5 : 0.05), text, mixed(text, own, 0.32), mixed(own, text, 0.17)];
  const accent = readable(look.accent === "own" ? look.accentOwn : look.accent === "white" ? ink : ACCENTS[look.accent][1], pane);
  const black = "#000000";
  return { page, pane, ink, soft, line, accent, on: contrast(accent, black) >= contrast(accent, "#ffffff") ? black : "#ffffff", day,
    scene: day && look.panel === "dock" ? "#14181a" : page, // a light frame around a dark picture
    lane: day ? mixed(pane, ink, 0.06) : mixed(page, "#000000", 0.28), field: mixed(pane, ink, 0.07), pick: day ? "#8f6200" : "#ffd24a", bad: day ? "#c22f25" : "#ff5a4f",
    moments: day ? { sound: "#2b6c9c", heat: "#a84f14", cold: "#4b5a63", note: "#7d5a00", alarm: "#c22f25" } : { sound: "#8fbdd9", heat: "#e0995c", cold: "#c9d3d9", note: "#e6cd7a", alarm: "#ff5a4f" } };
}
export const family = key => key === "system" ? "system-ui, sans-serif" : `"${FONTS[key]}", system-ui, sans-serif`;
export function variables(look) {
  const c = colours(look), r = look.corner, fs = { small: 14, normal: 15, big: 17 }[look.size], flat = look.panel === "dock" || look.panel === "none", ring = look.sel === "line" ? `inset 0 0 0 1.5px ${c.accent}` : "none";
  return {
    "--page": c.page, "--scene": c.scene, "--pane": c.pane, "--ink": c.ink, "--soft": c.soft, "--line": c.line, "--accent": c.accent, "--on": c.on, "--field": c.field, "--lane": c.lane, "--pick": c.pick, "--live": c.bad,
    "--glass": flat ? "transparent" : look.panel === "float" ? c.pane : alpha(c.pane, 1 - look.clear / 100), "--menu": look.panel === "glass" ? alpha(c.pane, 0.95) : c.pane, "--over": mixed(c.pane, c.ink, 0.14), "--hi": alpha(c.ink, 0.13), "--veil": alpha(c.ink, 0.07), "--veil2": alpha(c.ink, 0.12),
    "--edge": look.panel === "glass" ? alpha(c.ink, 0.12) : c.line, "--lift": flat ? "none" : look.panel === "float" ? "0 0 0 1px var(--edge)" : "0 0 0 1px var(--edge), 0 12px 30px -12px #000a",
    "--r": `${r}px`, "--r2": `${r < 8 ? r : r - 3}px`, "--dot": r > 9 ? "50%" : `${r}px`, "--fs": `${fs}px`, "--tall": `${{ small: 40, normal: 44, big: 50 }[look.size]}px`, "--font": family(look.font),
    "--chosen": { soft: alpha(c.ink, 0.13), white: c.ink }[look.sel] || "transparent", "--chosen-ink": look.sel === "white" ? c.page : c.ink, "--chosen-mark": look.sel === "bar" ? `inset 0 -2px ${c.accent}` : ring, "--chosen-side": look.sel === "bar" ? `inset 2px 0 ${c.accent}` : ring,
    "--iw": look.line, "--cap": look.ends === "round" ? "round" : "butt", "--join": look.ends === "round" ? "round" : "miter",
  };
}
export const classes = look => [`panel-${look.panel}`, `chosen-${look.sel}`, `names-${look.labels}`];

let marks = 0;
export function mark(look, size) {
  const id = `mark${++marks}`, back = "#0b0d0e", r = Math.round(look.corner * 0.9), end = look.ends === "round" ? "round" : "butt", join = look.ends === "round" ? "round" : "miter";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="8" y1="0" x2="56" y2="0"><stop offset=".15" stop-color="${readable("#4f9fd6", back)}"/><stop offset=".5" stop-color="${readable("#c08a95", back)}"/><stop offset=".8" stop-color="${readable("#ef8a3c", back)}"/></linearGradient></defs><rect x=".5" y=".5" width="63" height="63" rx="${r}" fill="${back}" stroke="${alpha("#eef1f2", 0.18)}"/><g transform="translate(9.6 9.6) scale(.7)" fill="none" stroke="url(#${id})" stroke-width="${(3.2 + look.line * 0.9).toFixed(1)}" stroke-linecap="${end}" stroke-linejoin="${join}">${MARK}</g></svg>`;
}
