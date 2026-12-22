// Places: the areas a person has named. What is shown of each on the picture, and the alarm of each.
// The whole picture is a place too; its alarm is kept beside them, with Beep and Record, which go for all.
export const NONE = { hi: null, lo: null, clear: null };
export const MARKS = { hot: true, cold: false, avg: false, loud: true }; // of a new place
const num = v => Number.isFinite(v) ? v : null, limit = a => ({ hi: num(a?.hi), lo: num(a?.lo), clear: num(a?.clear) });

function marksOf(s) {
  if (s.marks && typeof s.marks === "object") return { hot: s.marks.hot === true, cold: s.marks.cold === true, avg: s.marks.avg === true, loud: s.marks.loud === true };
  const one = s.layer === "heat" ? s.show : "max"; // before 0.9.21 there was one value, of the picture it was drawn on
  return { hot: one !== "min" && one !== "avg", cold: one === "min", avg: one === "avg", loud: true };
}
// From any version. Before 0.9.21 there was one alarm, for the whole picture or `where` it said.
export function upgrade(shapes, alarm) {
  const { where, ...all } = alarm || {}, at = where ? shapes.findIndex(s => s.name === where) : -1;
  const out = shapes.map(s => ({ ...s, marks: marksOf(s), alarm: limit(s.alarm) }));
  if (at >= 0) { Object.assign(out[at].alarm, { hi: num(all.hi), lo: num(all.lo) }); all.hi = all.lo = null; }
  return { shapes: out, alarm: all };
}

// The words beside a name on the picture. v: the values as text, without those that are not there. A point has one temperature.
export function told(marks, v, { point = false } = {}) {
  const out = [], bare = t => t.replace(/ °C$/, "");
  if (point) { if (marks.hot && v.hot) out.push(v.hot); } else {
    if (marks.hot && marks.cold && v.hot && v.cold) out.push(`${bare(v.cold)} to ${v.hot}`);
    else if (marks.hot && v.hot) out.push(`hottest ${v.hot}`); else if (marks.cold && v.cold) out.push(`coldest ${v.cold}`);
    if (marks.avg && v.avg) out.push(`average ${v.avg}`);
  }
  if (marks.loud && v.loud) out.push(out.length || point ? v.loud : `loudest ${v.loud}`);
  return out.join(", ");
}

// The one value for graphs and the time line.
export const main = m => m.hot ? "max" : m.cold ? "min" : m.avg ? "avg" : "max";
export const watches = a => a.hi !== null || a.lo !== null || a.clear !== null;
// The limits of an alarm in words. than: what louder is measured against.
export const limits = (a, than = "the rest") => [a.hi !== null && `hotter than ${a.hi} °C`, a.lo !== null && `colder than ${a.lo} °C`, a.clear !== null && `${a.clear} dB louder than ${than}`].filter(Boolean).join(", ").replace(/^./, c => c.toUpperCase());
