// One page to print or save as PDF. `r` holds plain texts and pictures (data addresses); everything goes in as text, never as HTML.
import { phone } from "./phone.js";

const CSS = `@page { margin: 14mm; } * { box-sizing: border-box; } body { font: 14px/1.45 system-ui, sans-serif; color: #14181d; margin: 24px auto; max-width: 760px; padding: 0 16px; }
h1 { font-size: 24px; margin: 0; } h2 { font-size: 17px; margin: 26px 0 8px; } p { margin: 4px 0; } img { width: 100%; border-radius: 6px; display: block; }
.soft { color: #55606b; } .doubt { color: #8a5a00; } .find { display: grid; grid-template-columns: 240px 1fr; gap: 16px; margin: 0 0 14px; break-inside: avoid; } figure { margin: 12px 0; break-inside: avoid; }
table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; } th, td { text-align: right; padding: 5px 8px; border-bottom: 1px solid #d5dbe1; } th:first-child, td:first-child { text-align: left; } th { font-weight: 600; }
button { font: inherit; padding: 8px 18px; border: 0; border-radius: 18px; background: #1b64b5; color: #fff; float: right; cursor: pointer; } @media print { button { display: none; } body { margin: 0; } }`;

export function writeReport(doc, r) {
  const make = (tag, text, cls) => { const e = doc.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; }, image = (src, alt) => { const i = make("img"); i.src = src; i.alt = alt; return i; };
  doc.title = `Report ${r.name}`;
  doc.documentElement.lang = "en";
  const style = make("style", CSS), print = make("button", "Print or save as PDF"), body = [print, make("h1", r.name), make("p", r.facts, "soft")];
  print.onclick = () => phone ? phone.print() : doc.defaultView.print();
  const figure = make("figure"); figure.append(image(r.picture, "The scene")); if (r.caption) figure.append(make("p", r.caption, "soft")); body.push(figure);
  body.push(make("h2", "What stands out"));
  if (!r.finds.length) body.push(make("p", "Nothing stayed in one place long enough, or differed by 2 °C or more."));
  for (const f of r.finds) { const box = make("div", "", "find"), words = make("div"); words.append(make("strong", f.title), ...f.lines.map(t => make("p", t)), ...f.doubts.map(t => make("p", t, "doubt"))); box.append(image(f.picture, f.title), words); body.push(box); }
  if (r.table.length > 1) { body.push(make("h2", "Measurements")); const t = make("table"); r.table.forEach((row, i) => { const tr = make("tr"); tr.append(...row.map(x => make(i ? "td" : "th", x))); t.append(tr); }); body.push(t); }
  if (r.graphs.length) body.push(make("h2", "Over time"), ...r.graphs.map(src => { const g = make("figure"); g.append(image(src, "Graph over time")); return g; }));
  if (r.notes.length) body.push(make("h2", "Notes"), ...r.notes.map(t => make("p", t)));
  body.push(make("h2", "How far to trust this"), ...r.limits.map(t => make("p", t)));
  doc.head.replaceChildren(make("title", `Report ${r.name}`), style); doc.body.replaceChildren(...body);
}
