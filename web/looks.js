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
  word: { title: "Title case", wide: "Wide capitals", weight: "Two weights", lower: "Small letters", rule: "Divided", accent: "One accent", none: "Only the icon" },
  plate: { dark: "Dark", light: "Light", steel: "Steel", accent: "Accent", none: "None" },
  paint: { one: "One colour", two: "Cool to warm" },
};
export const RANGES = { corner: [0, 23], line: [1, 2.6], clear: [0, 80] };

// ---------- icons ----------
const o = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
// The first one of each is the usual one. All on a grid of 24, drawn as lines.
export const ICONS = {
  find: { analyse: ["Analyser", o(10.5, 10.5, 6.5) + "M15.400 15.400 20 20M7.800 10v1.500M10.500 7.800v5.200M13.200 9.300v2.600"], glass: ["Magnifier", o(10.5, 10.5, 6.5) + "M15.4 15.4 20 20"], target: ["Target", o(12, 12, 8) + o(12, 12, 3.2)], radar: ["Radar", "M12 4a8 8 0 1 0 8 8M12 8a4 4 0 1 0 4 4M12 12 18.5 5.500"], eye: ["Eye", "M3 12c2.500-4.300 5.500-6.500 9-6.500s6.500 2.200 9 6.500c-2.500 4.300-5.500 6.500-9 6.500S5.500 16.300 3 12z" + o(12, 12, 2.6)], spark: ["Spark", "M12 4l1.900 6.100L20 12l-6.100 1.900L12 20l-1.900-6.100L4 12l6.100-1.900z"] },
  measure: { ruler: ["Ruler", "M3.500 8.500h17v7h-17zM7 8.500v3M10.300 8.500v4M13.700 8.500v3M17 8.500v4"], box: ["Box", "M6.500 6.500h11v11h-11zM3.500 6.500h3v-3M20.500 6.500h-3v-3M3.500 17.500h3v3M20.500 17.500h-3v3"], cross: ["Cross hair", o(12, 12, 6) + "M12 3v5M12 16v5M3 12h5M16 12h5"], caliper: ["Caliper", "M4 5v14M20 5v14M4 12h16M7.500 8.500 4 12l3.500 3.500M16.500 8.500 20 12l-3.500 3.500"], pin: ["Pin", "M12 20.500c-4.300-4.600-6.500-7.900-6.500-10.700a6.500 6.500 0 0 1 13 0c0 2.800-2.200 6.100-6.500 10.700z" + o(12, 9.8, 2.2)] },
  show: { layers: ["Layers", "M12 4l8.500 4.500L12 13 3.500 8.500zM3.500 12.300 12 16.800l8.500-4.500M3.500 16 12 20.500l8.500-4.500"], sliders: ["Sliders", o(9, 7.5, 2.4) + o(15, 16.5, 2.4) + "M3.500 7.500h3.100M11.400 7.500h9.100M3.500 16.500h9.100M17.400 16.500h3.100"], switches: ["Switches", "M8 4.500h8a3.500 3.500 0 0 1 0 7H8a3.500 3.500 0 0 1 0-7zM8 13.500h8a3.500 3.500 0 0 1 0 7H8a3.500 3.500 0 0 1 0-7zM8 8h.01M16 17h.01"], eye: ["Eye", "M3 12c2.500-4.300 5.500-6.500 9-6.500s6.500 2.200 9 6.500c-2.500 4.300-5.500 6.500-9 6.500S5.500 16.300 3 12z" + o(12, 12, 2.6)] },
  colours: { palette: ["Palette", "M12 4a8 8 0 1 0 0 16c1.500 0 2-.9 1.700-2-.4-1.400.4-2.500 1.900-2.500H18a2.500 2.500 0 0 0 2-2.500C20 7.500 16.500 4 12 4zM8 11h.01M11 7.800h.01M15 8.500h.01"], bands: ["Bands", "M4 5h16v14H4zM9.300 5v14M14.700 5v14"], drop: ["Drop", "M12 3.500c3.700 4.300 5.500 7.500 5.500 10.200a5.500 5.500 0 0 1-11 0C6.500 11 8.300 7.800 12 3.500zM9.300 14a2.700 2.700 0 0 0 2.700 2.700"], half: ["Half", o(12, 12, 8) + "M12 4v16M15 5.500v13M18 7.500v9"], scale: ["Scale", "M9 3.500h6v17H9zM9 7.800h3M9 12h3M9 16.200h3"] },
  windows: { line: ["Line", "M4 4v16h16M7.500 15l3.700-4.700 3 2.700L19 7"], windows: ["Windows", "M8 8.500h12v11H8zM8 15.500H4v-11h12v4M10.500 16.500l2.500-3 2 1.500 2.500-3"], bars: ["Bars", "M4.500 20h15M7 16.500v-5M12 16.500v-11M17 16.500v-8"], pulse: ["Pulse", "M3 12h4l2.500-6.500 4.500 13L16.500 12H21"], grid: ["Grid", "M4 4.500h7v6.500H4zM14 4.500h6v6.500h-6zM4 14h7v5.500H4zM14 14h6v5.500h-6z"] },
  film: { strip: ["Film strip", "M3.500 5h17v14h-17zM8 5v14M16 5v14M3.500 9.700H8M3.500 14.300H8M16 9.700h4.500M16 14.300h4.500"], camera: ["Video camera", "M3.500 7h11.500v10H3.500zM15 10.800l5.500-3.300v9L15 13.200"], clap: ["Clapper", "M4 10h16v9.500H4zM4 10l-.6-3.200L19 4l.6 3zM8 6l2.500 3.200M13 5.100l2.500 3.300"], frame: ["Frame", "M4 5h16v14H4zM10 9v6l5-3z"] },
  sound: { bars: ["Level", "M5 10v4M8.500 7v10M12 4v16M15.500 7v10M19 10v4"], sine: ["Wave", "M3 12c1.500-8 4.500-8 6 0s4.500 8 6 0 4.500-8 6 0"], arcs: ["Arcs", "M6 12h.01M9.500 8a5.500 5.500 0 0 1 0 8M13 5.500a9.500 9.500 0 0 1 0 13M16.500 3a13.500 13.500 0 0 1 0 18"], speaker: ["Speaker", "M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"], mic: ["Microphone", "M9 6.500a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"], array: ["Array", "M12 12h.01M12 7h.01M16.700 10.400h.01M14.900 16h.01M9.100 16h.01M7.300 10.400h.01" + o(12, 12, 8.8)] },
  heat: { thermo: ["Thermometer", "M9.500 13.700V6a2.500 2.500 0 0 1 5 0v7.700a4.500 4.500 0 1 1-5 0zM12 9v8"], flame: ["Flame", "M12 3.500c.5 3.500 5.500 5.700 5.500 10.700a5.500 5.500 0 0 1-11 0c0-2 .9-3.500 2-4.700.4 1.300 1 2 1.900 2.400-.4-3.200.1-6 1.600-8.400z"], rise: ["Rising heat", "M7 20c-2.500-3.300 2.500-5 0-8.300s2.500-4.700 0-7.700M12 20c-2.500-3.300 2.500-5 0-8.300s2.500-4.700 0-7.700M17 20c-2.500-3.300 2.500-5 0-8.300s2.500-4.700 0-7.700"], sun: ["Sun", o(12, 12, 4) + "M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M5.600 18.400l1.800-1.800M16.600 7.400l1.800-1.800"], coil: ["Coil", "M12 12a1.800 1.800 0 0 1 3.600 0 3.800 3.800 0 0 1-7.600 0 5.800 5.800 0 0 1 11.600 0c0 4.500-3.400 7.800-7.800 7.800H4"] },
  both: { overlap: ["Overlap", o(9, 12, 5.5) + o(15, 12, 5.5)], half: ["Halves", o(12, 12, 8) + "M12 4c-4 4 4 12 0 16"], flare: ["Wave to flame", "M2.500 14c1-4 2.300-4 3.300 0s2.300 4 3.300 0c.4 3 2.600 5.500 6 5.500 3.500 0 6.200-2.500 6.200-6 0-4.500-4.300-5.500-4.300-10-3.700 2.200-5.300 5.500-4.300 9"], stack: ["Stack", "M12 4l8.500 4.700L12 13.500 3.500 8.700zM3.500 14.500 12 19.300l8.500-4.800"] },
  ear: { speaker: ["Speaker", "M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"], phones: ["Headphones", "M4.500 18v-5a7.500 7.500 0 0 1 15 0v5M4.500 14H8v6H4.500zM16 14h3.500v6H16z"], ear: ["Ear", "M7 10a5 5 0 0 1 10 0c0 3.500-3.500 4-3.500 7a3 3 0 0 1-5.500 1.700M9.800 10.300a2.200 2.200 0 0 1 4.400 0c0 1.500-1.700 1.700-1.700 3.200"] },
};
export const TOOLS = { find: "Analyse", measure: "Measure", show: "Layers", colours: "Colours", windows: "Graphs", film: "Video", sound: "Sound", heat: "Heat", both: "Mix", ear: "Listen" };

// ---------- the icon of the program, on a grid of 64 ----------
// S: the colour of lines, F: of filled parts.
const ray = (a, from, to) => { const c = Math.cos(a), s = Math.sin(a); return `M${(32 + c * from).toFixed(1)} ${(38 - s * from).toFixed(1)}L${(32 + c * to).toFixed(1)} ${(38 - s * to).toFixed(1)}`; };
const dots = Array.from({ length: 25 }, (_, i) => { const x = i % 5, y = Math.floor(i / 5), d = Math.hypot(x - 2.6, y - 2.2); return `<circle cx="${10 + x * 11}" cy="${10 + y * 11}" r="${(1.4 + 4.2 * Math.exp(-d * d / 2.6)).toFixed(2)}" fill="S" stroke="none"/>`; }).join("");
export const MARKS = {
  flare: ["Wave to flame", '<path d="M5 37c2.500-11 6-11 8.500 0s6 11 8.500 0c1.500 11 8.500 18 18 18 10.500 0 18-7.500 18-18 0-13-13-16-12-30-11 6-16.500 16-13 27 1 3 4 5 7 4"/>'],
  sing: ["Flame of levels", '<path d="M12 38v9M22 27v26M32 9v48M42 22v31M52 36v11"/>'],
  echo: ["Flame with echo", '<path d="M33 6c1 11 19 17 19 33 0 11-9 19-20 19s-20-8-20-19c0-13 14-17 21-33z"/><path d="M32.500 24c1 6 9.500 9 9.500 16.500 0 5.500-4.500 9-10 9s-10-3.500-10-9c0-6.500 7-9 10.500-16.500z"/><circle cx="32" cy="41.500" r="2.600" fill="S" stroke="none"/>'],
  coil: ["Wave to coil", '<path d="M4 34c2.500-10 6-10 8.500 0s6 10 8.500 0c0-9 7-16 17-16 11 0 18 7.500 18 17 0 8.500-6.500 14.500-15 14.500-7.500 0-12.500-5-12.500-11.500 0-5.500 4-9.500 9.500-9.500 4.500 0 7.500 3 7.500 7 0 3-2 5-4.500 5"/>'],
  bulb: ["Wave to thermometer", '<path d="M5 32c2.800-14 7-14 9.800 0s7 14 9.800 0 7-14 9.800 0c.8 4 2.600 4 6 2"/><circle cx="48" cy="32" r="9.500" fill="S" stroke="none"/>'],
  sol: ["Sound of the sun", `<path d="M18 38a14 14 0 0 1 28 0z" fill="S"/><path d="${[[0.12, 27], [0.31, 25], [0.5, 30], [0.69, 25], [0.88, 27]].map(([a, to]) => ray(a * Math.PI, 20.5, to)).join("")}"/><path d="M6 50c3-7 7-7 10.400 0s7.400 7 10.400 0 7.400-7 10.400 0 7.400 7 10.400 0 7-7 10.400 0"/>`],
  cut: ["Flame cut by a wave", '<path d="M33 5c1 12 20 18 20 34 0 11-9 20-21 20s-21-9-21-20c0-9 6-13 8-19 3 2 4 5 5 8 5-6 8-13 9-23z" fill="S" stroke="none"/><path d="M6 41c3.500-9 8-9 11.500 0s8 9 11.500 0 8-9 11.500 0 8 9 11.500 0 4-7 7-6" stroke="BACK" stroke-width="5.500"/>'],
  fork: ["Tuning fork and flame", '<path d="M17 8v22a15 15 0 0 0 30 0V8M32 45v14"/><path d="M32 9c.5 6 7 8.500 7 15.500a7 7 0 0 1-14 0C25 18.500 30 16 32 9z" fill="S" stroke="none"/>'],
  ear: ["Ear of fire", '<path d="M24 55c-8-3-13-10-13-19 0-13 14-16 20-30 2 10 21 15 21 30 0 10-9 11-12 17-2.500 5-7 7-11 5"/><path d="M23 37c0-6 4-9.500 9-9.500s8.500 3.500 8.500 8c0 6-8 6-8 12"/>'],
  array: ["Sensor array", dots],
  iso: ["Height lines", '<path d="M10 34c0-12 10-22 24-22s20 8 20 18-8 22-22 22S10 44 10 34z"/><path d="M20 34c0-7 6-13 14-13s11 5 11 10-5 12-12 12-13-4-13-9z"/><circle cx="34" cy="32" r="3.200" fill="S" stroke="none"/>'],
  split: ["Split circle", '<circle cx="32" cy="32" r="22"/><path d="M32 10a22 22 0 0 1 0 44z" fill="S" stroke="none"/>'],
  halves: ["Cool and warm half", '<path d="M32 10a22 22 0 0 0 0 44c-9-11 9-33 0-44z" fill="S" stroke="none"/><path d="M32 10a22 22 0 0 1 0 44"/>'],
  trace: ["Trace", '<path d="M6 36h10l7-20 10 34 8-24 5 10h12"/>'],
  hwave: ["H joined by a wave", '<path d="M11 9v46M53 9v46M11 32c7-15 14-15 21 0s14 15 21 0"/>'],
  hblock: ["Solid H cut by a wave", '<path d="M8 8h16v15h16V8h16v48H40V41H24v15H8z" fill="S" stroke="none"/><path d="M2 32c5-9 10-9 15 0s10 9 15 0 10-9 15 0 10 9 15 0" stroke="BACK" stroke-width="5"/>'],
  hheat: ["H of heat waves", '<path d="M13 8c-8 8 8 16 0 24s8 16 0 24M51 8c-8 8 8 16 0 24s8 16 0 24M13 32h38"/>'],
  hfire: ["H with a flame", '<path d="M9 9v46M55 9v46M9 37h10M45 37h10"/><path d="M33 12c1 9 11 14 11 25a12 12 0 0 1-24 0c0-9 9-14 13-25z" fill="S" stroke="none"/>'],
  hbars: ["H of levels", '<path d="M9 9v46M20.500 26v12M32 19v26M43.500 26v12M55 9v46"/>'],
  hohm: ["H with a resistor", '<path d="M9 9v46M55 9v46M9 32h8l4-7 7 14 8-14 7 14 4-7h8"/>'],
  spot: ["Hot spot that sounds", '<circle cx="50" cy="32" r="7.500" fill="S" stroke="none"/><path d="M37.300 19.300a18 18 0 0 0 0 25.400M27.400 12a29 29 0 0 0 0 40M17.500 5a40 40 0 0 0 0 54"/>'],
  rising: ["Rising heat", '<path d="M14 48c-8-9 8-14 0-25M32 58c-10-14 10-21 0-35-3-5-3-10 0-17M50 48c-8-9 8-14 0-25"/>'],
  speaker: ["Speaker that glows", '<path d="M7 25h9l14-12v38L16 39H7z" fill="S"/><path d="M42 45c-7-8 7-14 0-26M55 53c-10-12 10-22 0-42"/>'],
  glowone: ["Speaker, one wide heat wave", '<path d="M7 23h11l18-15v48L18 41H7z" fill="S"/><path d="M52 53c-12-14 12-28 0-42"/>'],
  glowthree: ["Speaker, three heat waves", '<path d="M5 26h7l10-9v30l-10-9H5z" fill="S"/><path d="M33 41c-6-6 6-12 0-18M45 48c-8-10 8-22 0-32M57 55c-10-13 10-33 0-46"/>'],
  glowline: ["Open speaker that glows", '<path d="M7 25h9l14-12v38L16 39H7zM42 45c-7-8 7-14 0-26M55 53c-10-12 10-22 0-42"/>'],
  glowturn: ["Sound turning into heat", '<path d="M7 25h8l13-11v36L15 39H7z" fill="S"/><path d="M38 23.500a12 12 0 0 1 0 17M54 54c-12-14 12-30 0-44"/>'],
  glowfire: ["Speaker with a flame", '<path d="M6 25h7l11-10v34L13 39H6z" fill="S"/><path d="M47 10c1 10 12 15 12 26a12.500 12.500 0 0 1-25 0c0-10 9-15 13-26z" fill="S" stroke="none"/>'],
  glowopen: ["Speaker with an open flame", '<path d="M6 26h6l10-9v30l-10-9H6z" fill="S"/><path d="M46 9c1 10 13 16 13 28a13 13 0 0 1-26 0c0-11 9-17 13-28z"/>'],
  glowbulb: ["Speaker with a thermometer", '<path d="M6 25h8l12-11v36L14 39H6z" fill="S"/><path d="M45 13v28" stroke-width="10"/><circle cx="45" cy="45" r="11.500" fill="S" stroke="none"/><path d="M56 14h4M56 23h4"/>'],
  glowwire: ["Speaker with a heating wire", '<path d="M7 25h9l14-12v38L16 39H7z" fill="S"/><path d="M48 6v8l-8 5 16 8-16 8 16 8-8 5v10"/>'],
  glowsun: ["Speaker with a sun", '<path d="M5 25h7l11-10v34L12 39H5z" fill="S"/><path d="M33 21a11 11 0 0 1 0 22z" fill="S"/><path d="M40.7 14.6L44.0 7.3M48.9 21.7L55.6 17.3M52.0 32.0L60.0 32.0M48.9 42.3L55.6 46.7M40.7 49.4L44.0 56.7"/>'],
  glowdots: ["Speaker with a sensor array", '<path d="M5 25h8l12-11v36L13 39H5z" fill="S"/><g fill="S" stroke="none"><circle cx="39" cy="22" r="2.6"/><circle cx="39" cy="32" r="2.6"/><circle cx="39" cy="42" r="2.6"/><circle cx="48.5" cy="14" r="3.2"/><circle cx="48.5" cy="23" r="3.2"/><circle cx="48.5" cy="32" r="3.2"/><circle cx="48.5" cy="41" r="3.2"/><circle cx="48.5" cy="50" r="3.2"/><circle cx="58.5" cy="11" r="3.9"/><circle cx="58.5" cy="21.5" r="3.9"/><circle cx="58.5" cy="32" r="3.9"/><circle cx="58.5" cy="42.5" r="3.9"/><circle cx="58.5" cy="53" r="3.9"/></g>'],
  glowup: ["Speaker with rising heat", '<path d="M25 59v-8L13 38h38L39 51v8z" fill="S"/><path d="M18 28c-6-7 6-11 0-19M32 28c-8-8 8-15 0-24M46 28c-6-7 6-11 0-19"/>'],
  glowin: ["Speaker in a flame", '<path d="M33 4c1 13 21 18 21 35 0 12-9 21-22 21s-22-9-22-21c0-15 16-19 23-35z"/><path d="M20 37h4l7-6v19l-7-6h-4z" fill="S" stroke-width="2.600"/><path d="M42 49c-5-5 5-10 0-16"/>'],
  glowbox: ["Loudspeaker with a hot core", '<rect x="11" y="5" width="42" height="54" rx="9"/><circle cx="32" cy="38" r="11.500"/><circle cx="32" cy="38" r="4.600" fill="S" stroke="none"/><circle cx="32" cy="16" r="3.800" fill="S" stroke="none"/>'],
  glowhorn: ["Horn that glows", '<path d="M6 26h8l21-13v36L14 38H6z" fill="S"/><path d="M14 40l4 14h7l-4-12M47 43c-6-7 6-15 0-23M58 50c-8-11 8-25 0-37"/>'],
  tbulb: ["T as a thermometer that sounds", '<path d="M11 9h42"/><path d="M32 9v34" stroke-width="8"/><circle cx="32" cy="46" r="10.500" fill="S" stroke="none"/><path d="M14 36a21 21 0 0 0 0 20M50 36a21 21 0 0 1 0 20"/>'],
  theat: ["T of heat waves", '<path d="M8 10h48M32 10c-10 10 10 15 0 25s6 15 0 22M17 22c-6 7 6 11 0 19M47 22c-6 7 6 11 0 19"/>'],
  tspeak: ["T with sound on both sides", '<path d="M14 11h36M32 11v44"/><path d="M21 27a13 13 0 0 0 0 18M43 27a13 13 0 0 1 0 18M11 22a24 24 0 0 0 0 28M53 22a24 24 0 0 1 0 28"/>'],
  phones: ["Flame with headphones", '<path d="M9 45V33a23 23 0 0 1 46 0v12"/><path d="M9 38v13M55 38v13" stroke-width="9"/><path d="M33 20c1 8 10 12 10 21a11 11 0 0 1-22 0c0-8 8-11 12-21z" fill="S" stroke="none"/>'],
  mic: ["Microphone of fire", '<path d="M33 4c1 9 11 13 11 24a12 12 0 0 1-24 0c0-9 9-13 13-24z" fill="S" stroke="none"/><path d="M11 29a21 21 0 0 0 42 0M32 50v10M22 60h20"/>'],
  beat: ["Flame with a pulse", '<path d="M33 5c1 12 20 18 20 34 0 12-9 20-21 20s-21-8-21-20c0-14 15-18 22-34z"/><path d="M19 42h5l4-9 6 17 5-12 2 4h4"/>'],
  hill: ["Warm peak", '<path d="M4 52c15 0 14-42 28-42s13 42 28 42M18 52c8 0 7-24 14-24s6 24 14 24"/>'],
  tail: ["Comet of sound", '<circle cx="46" cy="32" r="12" fill="S" stroke="none"/><path d="M4 32c2.500-9 6-9 8.500 0s6 9 8.500 0 5-9 8-3M9 15h22M9 49h22"/>'],
  letter: ["Letter", null],
};

// ---------- colours ----------
const hex = /^#[0-9a-f]{6}$/i, parts = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const mixed = (a, b, t) => { const p = parts(a), q = parts(b); return "#" + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
export const alpha = (h, a) => `rgba(${parts(h).join(", ")}, ${a})`;
const light = h => { const [r, g, b] = parts(h).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const readable = (c, on) => { const to = light(on) > 0.18 ? "#000000" : "#ffffff"; for (let t = 0; t < 1; t += 0.1) { const m = mixed(c, to, t); if (contrast(m, on) >= 3) return m; } return to; }; // moves a colour away from its background until it can be seen

// ---------- ready-made looks ----------
const base = { tone: "grey", toneOwn: "#202428", accent: "white", accentOwn: "#a9cfe0", panel: "dock", corner: 4, clear: 34, sel: "soft", line: 1.4, ends: "round", labels: "yes", read: "tag", font: "instrument", size: "normal", word: "title", logo: "glowline", plate: "dark", paint: "two", icons: {} };
export const PRESETS = {
  studio: { ...base, name: "Studio" },
  glass: { ...base, name: "Glass", tone: "black", accent: "ice", panel: "glass", corner: 16, line: 1.8, labels: "yes", font: "figtree", word: "weight", plate: "dark" },
  bench: { ...base, name: "Bench", tone: "graphite", accent: "amber", sel: "bar", line: 1.5, ends: "sharp", labels: "yes", read: "lead", font: "plex", word: "wide", paint: "one" },
  cockpit: { ...base, name: "Cockpit", tone: "black", accent: "sage", panel: "none", corner: 0, sel: "line", line: 1.5, ends: "sharp", labels: "yes", read: "lead", font: "saira", word: "rule" },
  titan: { ...base, name: "Titanium", tone: "warm", accent: "copper", panel: "float", corner: 10, sel: "line", line: 1.8, labels: "yes", font: "manrope", word: "accent", plate: "accent", paint: "one" },
  day: { ...base, name: "Daylight", tone: "light", accent: "blue", sel: "white", labels: "yes", font: "archivo", plate: "light" },
  darkroom: { ...base, name: "Darkroom", tone: "black", accent: "red", panel: "float", corner: 8, sel: "line", line: 1.6, labels: "yes", font: "geist", word: "lower", paint: "one" },
  clear: { ...base, name: "Easy to read", tone: "black", accent: "amber", panel: "float", corner: 10, sel: "white", line: 2.2, labels: "yes", font: "easy", size: "big" },
};
export const FIRST = PRESETS.studio;

// Only known choices get through, whatever a file or an older version says.
export function clean(x) {
  const out = { ...FIRST, icons: {} };
  if (!x || typeof x !== "object") return out;
  const own = (set, k) => typeof k === "string" && Object.hasOwn(set, k);
  if (typeof x.name === "string" && x.name.trim()) out.name = x.name.trim().slice(0, 30);
  if (own(TONES, x.tone) || x.tone === "own") out.tone = x.tone;
  if (own(ACCENTS, x.accent) || x.accent === "own") out.accent = x.accent;
  for (const k of ["toneOwn", "accentOwn"]) if (typeof x[k] === "string" && hex.test(x[k])) out[k] = x[k].toLowerCase();
  if (own(FONTS, x.font)) out.font = x.font;
  if (own(MARKS, x.logo)) out.logo = x.logo;
  for (const k in CHOICES) if (own(CHOICES[k], x[k])) out[k] = x[k];
  for (const [k, [a, b]] of Object.entries(RANGES)) if (Number.isFinite(x[k])) out[k] = Math.min(b, Math.max(a, x[k]));
  for (const k in ICONS) if (own(ICONS[k], x.icons?.[k]) && x.icons[k] !== Object.keys(ICONS[k])[0]) out.icons[k] = x.icons[k];
  return out;
}
export const same = (a, b) => { const flat = x => { const { name, icons, ...rest } = clean(x); return JSON.stringify([rest, Object.entries(icons).sort()]); }; return flat(a) === flat(b); }; // the name does not count
export const toFile = look => JSON.stringify({ kind: KIND, version: 1, look: clean(look) }, null, 2) + "\n";
export function fromFile(text) {
  let x; try { x = JSON.parse(text); } catch { throw new Error("This file is not a style."); }
  if (x?.kind !== KIND || typeof x.look !== "object") throw new Error("This file is not a style.");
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
export const classes = look => [`panel-${look.panel}`, `chosen-${look.sel}`, `names-${look.labels}`, `word-${look.word}`];
export const iconPath = (look, key) => { const set = ICONS[key]; return (set[look.icons?.[key]] || Object.values(set)[0])[1]; };

let marks = 0;
export function mark(look, size, name = NAME.join("")) {
  const c = colours(look), [back, front] = { dark: ["#0b0d0e", "#eef1f2"], light: ["#f2f3f3", "#14181a"], steel: ["#39434a", "#f1f4f5"], accent: [c.accent, c.on], none: ["", c.ink] }[look.plate];
  const id = `mark${++marks}`, under = back || c.pane, two = look.paint === "two", cool = readable("#4f9fd6", under), warm = readable("#ef8a3c", under), S = two ? `url(#${id})` : front, r = Math.round(look.corner * 0.9), width = 3.2 + look.line * 0.9;
  const inside = look.logo === "letter" ? `<text x="32" y="49" text-anchor="middle" font-size="48" font-weight="600" stroke="none" fill="S" style="font-family:${family(look.font).replaceAll('"', "'")}">${/^[\p{L}\p{N}]/u.test(name) ? name[0].toUpperCase() : "S"}</text>` : MARKS[look.logo][1];
  const body = inside.replaceAll('"S"', `"${S}"`).replaceAll("BACK", under);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">${two ? `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="8" y1="0" x2="56" y2="0"><stop offset=".15" stop-color="${cool}"/><stop offset=".5" stop-color="${readable("#c08a95", under)}"/><stop offset=".8" stop-color="${warm}"/></linearGradient></defs>` : ""}${back ? `<rect x=".5" y=".5" width="63" height="63" rx="${r}" fill="${back}" stroke="${alpha(front, 0.18)}"/>` : ""}<g transform="${back ? "translate(9.6 9.6) scale(.7)" : "translate(0 0)"}" fill="none" stroke="${S}" stroke-width="${width.toFixed(1)}" stroke-linecap="${look.ends === "round" ? "round" : "butt"}" stroke-linejoin="${look.ends === "round" ? "round" : "miter"}">${body}</g></svg>`;
}
