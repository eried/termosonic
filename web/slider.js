import { magnet, rough } from "./mix.js";
// Three words that are also a slider, from 0 over 0.5 to 1. A tap goes to a word. A drag rests at each of them and goes smoothly between.
const between = (list, at) => at < 0.5 ? list[0] + (list[1] - list[0]) * 2 * at : list[1] + (list[2] - list[1]) * (2 * at - 1);
const STOPS = [0, 0.5, 1];

export class Slider {
  // app: at() and set(v), may(): can it be moved now, begins(): a hand or a key takes it, says(event or null): shows where it stands
  constructor(box, app) {
    Object.assign(this, { box, app, words: [...box.querySelectorAll("button")], tile: box.querySelector(".tile"), run: 0 });
    let hand = null, slid = false;
    this.words.forEach((b, i) => { b.onclick = () => this.glide(STOPS[i]); });
    box.onpointerdown = e => { slid = false; if (app.may() && e.isPrimary && !e.button) hand = { x: e.clientX, at: between(this.middle(), rough(app.at())), moved: false }; };
    box.onpointermove = e => {
      if (!hand || !hand.moved && Math.abs(e.clientX - hand.x) < 4) return;
      if (!hand.moved) { hand.moved = slid = true; this.stop(); app.begins(); box.setPointerCapture(e.pointerId); }
      const [a, b, c] = this.middle(), x = hand.at + e.clientX - hand.x;
      app.set(magnet(x < b ? (x - a) / (b - a) / 2 : 0.5 + (x - b) / (c - b) / 2)); app.says(e);
    };
    box.onpointerup = box.onpointercancel = () => { hand = null; if (slid) app.says(null); };
    box.addEventListener("click", e => { if (slid) { slid = false; e.stopPropagation(); } }, true); // letting go is no tap on a word
    box.onkeydown = e => { const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!way || !app.may()) return; e.preventDefault(); e.stopPropagation(); this.nudge(way); };
  }
  middle() { return this.words.map(b => b.offsetLeft + b.offsetWidth / 2); }
  stop() { this.run++; }
  nudge(way) { this.stop(); this.app.begins(); this.app.set(Math.round(this.app.at() * 20 + way) / 20); }
  glide(to) {
    const { app } = this, me = ++this.run, from = app.at(), start = performance.now();
    app.begins();
    if (!app.may() || matchMedia("(prefers-reduced-motion: reduce)").matches) { app.set(to); return; }
    const go = t => { if (me !== this.run || !app.may()) return; const k = Math.min(1, Math.max(0, (t - start) / 260)); app.set(k === 1 ? to : from + (to - from) * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(go); };
    requestAnimationFrame(go);
  }
  // At a stop the word itself is marked. In between a tile lies there, with how much there is of each.
  show(at, on = true, slides = true) {
    const { words, tile } = this, stop = STOPS.includes(at);
    words.forEach((b, i) => { b.ariaPressed = on && STOPS[i] === at; b.classList.toggle("near", !stop && Math.abs(STOPS[i] - at) <= 0.3); });
    tile.hidden = stop || !slides;
    if (tile.hidden) return;
    const w = between(words.map(b => b.offsetWidth), at);
    Object.assign(tile.style, { width: w + "px", height: words[0].offsetHeight + "px", top: words[0].offsetTop + "px", left: between(this.middle(), at) - w / 2 + "px" }); tile.style.setProperty("--at", at);
  }
}
