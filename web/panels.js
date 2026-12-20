// Line charts, and the small windows that float over the scene or stand on their own as a browser window.
const DARK = ["#f1f5f8", "#aeb8c2", "#2a323b"]; // text, quiet text and grid on a dark ground, as in videos

const nice = (span, count) => { const raw = span / count, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };
// series: [{ name, colour, x: [..], y: [..] }]. cursor: value on the x axis, the key line then shows the values there.
// box: { x, y, w, h } on the canvas. k: size of text and lines, 1 on the screen.
export function plot(g, box, { series, from, to, unit, unitX = "s", cursor = null, spans = [], still = [], font, k = 1, low = null, high = null, inks = DARK }) {
  const [INK, SOFT, GRID] = inks;
  const L = box.x + 46 * k, R = box.x + box.w - 12 * k;
  g.font = `${13 * k}px ${font}`;
  const keys = []; // where each name of the key stands, in as many rows as they need
  let keyX = L, row = 0;
  for (const s of series) { const w = g.measureText(`${s.name}  -88.8 ${unit}`).width + 32 * k; if (keyX + w > R + 12 * k && keyX > L) { keyX = L; row++; } keys.push([keyX, row]); keyX += w; }
  const T = box.y + (30 + row * 18) * k, B = box.y + box.h - 24 * k, X = v => L + (v - from) / (to - from || 1) * (R - L);
  let min = Infinity, max = -Infinity;
  for (const s of series) for (const v of s.y) if (Number.isFinite(v)) { if (v < min) min = v; if (v > max) max = v; }
  g.save();
  g.font = `${13 * k}px ${font}`; g.textBaseline = "middle"; g.lineJoin = "round";
  if (!(max >= min)) { g.fillStyle = SOFT; g.fillText("No values yet", L, (T + B) / 2); g.restore(); return null; }
  min = low ?? min; max = high ?? max;
  const gap = Math.max((max - min) * 0.06, 0.05); min -= low === null ? gap : 0; max += high === null ? gap : 0;
  const Y = v => B - (v - min) / (max - min) * (B - T), stepY = nice(max - min, Math.max(2, (B - T) / 44 / k)), stepX = nice(to - from, Math.max(2, (R - L) / 80 / k));
  g.fillStyle = "rgba(255,70,60,.22)";
  for (const [a, b] of spans) g.fillRect(X(a), T, Math.max(2 * k, X(b) - X(a)), B - T);
  if (still.length) { // hatched: the camera sent no new picture
    g.save(); g.beginPath(); for (const [a, b] of still) g.rect(X(Math.max(a, from)), T, Math.max(2 * k, X(Math.min(b, to)) - X(Math.max(a, from))), B - T); g.clip();
    g.globalAlpha = 0.22; g.strokeStyle = INK; g.lineWidth = 2 * k; g.beginPath(); for (let x = L - (B - T); x < R; x += 9 * k) { g.moveTo(x, B); g.lineTo(x + B - T, T); } g.stroke(); g.restore();
  }
  g.lineWidth = k; g.strokeStyle = GRID; g.fillStyle = SOFT;
  g.textAlign = "right";
  for (let v = Math.ceil(min / stepY) * stepY; v <= max; v += stepY) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(R, Y(v)); g.stroke(); g.fillText(v.toFixed(stepY < 0.1 ? 2 : stepY < 1 ? 1 : 0), L - 7 * k, Y(v)); }
  g.textAlign = "center";
  for (let v = Math.ceil(from / stepX) * stepX; v <= to + 1e-9; v += stepX) g.fillText(`${+v.toFixed(2)}${v + stepX > to ? " " + unitX : ""}`, Math.min(R - 14 * k, X(v)), B + 13 * k);
  for (const s of series) {
    g.strokeStyle = s.colour; g.lineWidth = 2 * k; g.beginPath();
    let pen = false;
    for (let i = 0; i < s.y.length; i++) { const v = s.y[i], x = s.x[i]; if (Number.isFinite(v) && x >= from && x <= to) { g[pen ? "lineTo" : "moveTo"](X(x), Math.min(B, Math.max(T, Y(v)))); pen = true; } else pen = false; }
    g.stroke();
  }
  const at = cursor !== null && cursor >= from && cursor <= to ? cursor : null;
  if (at !== null) { g.fillStyle = INK; g.fillRect(X(at) - k / 2, T, 1.5 * k, B - T); }
  g.textAlign = "left";
  for (const [n, s] of series.entries()) {
    const x = keys[n][0], y = box.y + (15.5 + keys[n][1] * 18) * k;
    let i = -1;
    if (at !== null) { let a = 0, b = s.x.length; while (a < b) { const m = (a + b) >> 1; if (s.x[m] <= at) a = m + 1; else b = m; } i = Math.max(0, a - 1); }
    const v = i >= 0 ? s.y[i] : NaN, text = `${s.name}${Number.isFinite(v) ? `  ${v.toFixed(1).replace(/^-0\.0$/, "0.0")} ${unit}` : at === null ? `, ${unit}` : ""}`;
    if (at !== null && Number.isFinite(v)) { g.fillStyle = s.colour; g.beginPath(); g.arc(X(at), Math.min(B, Math.max(T, Y(v))), 4.5 * k, 0, 7); g.fill(); g.strokeStyle = "#0b0e12"; g.lineWidth = 2 * k; g.stroke(); }
    g.fillStyle = s.colour; g.fillRect(x, y - 1.5 * k, 14 * k, 3 * k);
    g.fillStyle = INK; g.fillText(text, x + 20 * k, y);
  }
  g.restore();
  return { value: px => from + (px - L) / (R - L) * (to - from) };
}

// The canvas at the sharpness of its screen, empty. Null while it has no size.
function sharp(canvas) {
  const r = canvas.ownerDocument.defaultView?.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight, w = Math.round(W * r), h = Math.round(H * r), g = canvas.getContext("2d");
  if (!W || !H) return null;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H);
  return [g, W, H];
}

export class Panels {
  // kinds: { key: { title, size: [w, h], draw(g, w, h, panel), fill(element), or both: controls above a drawing } }
  constructor(host, kinds, changed) {
    Object.assign(this, { host, kinds, changed, open: new Map() });
    try { for (const [k, at] of Object.entries(JSON.parse(localStorage.getItem("windows")) || {})) if (kinds[k]) this.show(k, at); } catch { /* first use */ }
  }
  store() { localStorage.setItem("windows", JSON.stringify(Object.fromEntries([...this.open].map(([k, p]) => [k, p.at])))); }
  toggle(kind) { if (this.open.has(kind)) this.close(kind); else this.show(kind); this.store(); this.changed(); }
  close(kind) { const p = this.open.get(kind); this.open.delete(kind); p.own?.close(); p.box.remove(); this.store(); this.changed(); }

  show(kind, at = null) {
    const { title, size, draw, fill } = this.kinds[kind];
    if (!at) { // below the others on the right, then in a new column
      const others = [...this.open.values()].map(p => p.at), free = (x, y) => others.every(o => x + size[0] <= o.x || o.x + o.w <= x || y + size[1] <= o.y || o.y + o.h <= y);
      at = { x: Math.max(8, innerWidth - size[0] - 140), y: 120, w: size[0], h: size[1] };
      find: for (let x = at.x; x > 60; x -= 40) for (let y = 120; y + size[1] < innerHeight - 130; y += 20) if (free(x, y)) { Object.assign(at, { x, y }); break find; }
    }
    const box = document.createElement("section"), head = document.createElement("div"), body = document.createElement(draw && !fill ? "canvas" : "div"), p = { kind, at, box, body, hover: null, own: null };
    if (draw && fill) { p.top = document.createElement("div"); p.canvas = document.createElement("canvas"); p.top.className = "top"; body.append(p.top, p.canvas); } else if (draw) p.canvas = body;
    box.className = "panel"; box.ariaLabel = title;
    const button = (text, label, click) => { const b = document.createElement("button"); b.textContent = text; b.ariaLabel = b.title = label; b.onclick = click; return b; };
    const name = document.createElement("strong"), out = button("↗", "Open as its own window", () => this.popOut(p));
    name.textContent = title;
    head.append(name, out, button("✕", "Close", () => this.close(kind)));
    body.className = "body";
    box.append(head, body);
    this.place(p);
    head.onpointerdown = e => {
      if (e.target.tagName === "BUTTON" || p.own) return;
      head.setPointerCapture(e.pointerId);
      const from = [e.clientX - at.x, e.clientY - at.y];
      head.onpointermove = m => { at.x = m.clientX - from[0]; at.y = m.clientY - from[1]; this.place(p); };
      head.onpointerup = () => { head.onpointermove = null; this.store(); };
      this.host.append(box); // to the front
    };
    body.addEventListener("pointermove", e => { p.hover = e.target === p.canvas ? [e.offsetX, e.offsetY] : null; this.changed(); });
    body.addEventListener("pointerleave", () => { p.hover = null; this.changed(); });
    new ResizeObserver(() => { if (!p.own && box.isConnected && box.offsetWidth) { at.w = box.offsetWidth; at.h = box.offsetHeight; this.store(); } this.changed(); }).observe(box);
    this.host.append(box);
    this.open.set(kind, p);
  }
  place({ at, box }) {
    at.w = Math.min(at.w, innerWidth - 16); at.h = Math.min(at.h, innerHeight - 80);
    at.x = Math.min(innerWidth - 60, Math.max(60 - at.w, at.x)); at.y = Math.min(innerHeight - 50, Math.max(4, at.y));
    Object.assign(box.style, { left: at.x + "px", top: at.y + "px", width: at.w + "px", height: at.h + "px" });
  }
  dress(wear) { this.wear = wear; for (const p of this.open.values()) if (p.own) wear(p.own.document); } // the look, also in windows of their own
  // When the screen changed, or a window comes back from last time: all of it in sight, and none over the buttons at the top.
  fit() {
    const head = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
    for (const p of this.open.values()) if (!p.own) {
      const { at } = p, w = Math.min(at.w, innerWidth - 16), h = Math.min(at.h, innerHeight - 80), low = innerHeight - h - 8;
      at.x = Math.max(8, Math.min(at.x, innerWidth - w - 8)); at.y = Math.max(Math.min(head + 8, low), Math.min(at.y, low)); this.place(p);
    }
  }
  popOut(p) {
    const w = open("", "", `popup,width=${p.at.w},height=${p.at.h}`);
    if (!w) return;
    p.own = w;
    w.document.title = `${this.kinds[p.kind].title} - Termosonic`;
    const style = w.document.createElement("link");
    style.rel = "stylesheet"; style.href = new URL("style.css", location.href).href;
    w.document.head.append(style); this.wear?.(w.document);
    p.box.classList.add("own");
    w.document.body.append(p.box);
    w.addEventListener("resize", this.changed);
    w.addEventListener("pagehide", () => { p.own = null; if (this.open.get(p.kind) === p) { p.box.classList.remove("own"); this.host.append(p.box); this.place(p); this.changed(); } });
    addEventListener("pagehide", () => w.close());
    this.changed();
  }
  draw() {
    for (const p of this.open.values()) {
      const kind = this.kinds[p.kind];
      kind.fill?.(p.top || p.body);
      const at = kind.draw && sharp(p.canvas);
      if (at) kind.draw(...at, p);
    }
  }
}
