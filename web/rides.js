// Works out the paths of all platforms, in the background. A recording is gone through from the moment a platform was drawn,
// first ahead, then back. In Live each new picture is looked at as it comes.
import { Path, Ear, EVERY } from "./ride.js";
const MANY = 4; // pictures on their way to the worker

export class Rides {
  // changed(all): a path has grown. all: what was measured along it before is no longer right.
  constructor(changed) { this.changed = changed; this.jobs = new Map(); this.wait = new Map(); this.count = 0; this.told = 0; }
  ask(data) {
    if (!this.worker) {
      this.worker = new Worker(new URL("./follow-worker.js", import.meta.url), { type: "module" });
      this.worker.onmessage = ({ data: d }) => { const yes = this.wait.get(d.n); this.wait.delete(d.n); if (d.wrong && d.wrong !== "gone") console.warn(`follow: ${d.wrong}`); yes?.(d); };
      this.worker.onerror = e => { console.error("follow", e.message); for (const yes of this.wait.values()) yes({ wrong: "stopped" }); this.wait.clear(); };
    }
    const n = ++this.count; return new Promise(yes => { this.wait.set(n, yes); this.worker.postMessage({ ...data, n }); });
  }
  // A path from moment t on. live: it grows with feed(). tries: what it can go by, the best first, each
  // { kind, source, corners, picture(t) } with corners as parts of its picture. picture: { t, picture } or null.
  job(key, make) {
    let j = this.jobs.get(key);
    if (!j) { this.jobs.set(key, j = { id: ++this.count, kind: null, stop: false, ...make() }); j.ahead = new Path(j.t, { hold: j.live ? 0.6 : 0 }); j.back = j.live || !j.first ? null : new Path(j.t, { way: -1 }); this.start(j); }
    return j;
  }
  sweep(keys) { for (const [k, j] of this.jobs) if (!keys.has(k)) { j.stop = true; this.jobs.delete(k); for (const id of [`${j.id}a`, `${j.id}b`]) this.worker?.postMessage({ id, end: true }); if (!this.jobs.size) this.told = 0; } }
  get busy() { return [...this.jobs.values()].some(j => !j.live && !(j.ahead.done && (!j.back || j.back.done))); }
  async ready() { while (this.busy) await new Promise(yes => setTimeout(yes, 60)); }
  grown(j, now = false) { const t = performance.now(); if (j.live) this.changed(now); else if (now || t - this.told > 700) { this.told = t; this.changed(true); } }

  async start(j) {
    await null; // whoever asked is done first
    const seen = [];
    for (const x of j.tries.filter(x => x.kind !== "sound")) {
      const p = x.picture(j.t); if (!p) continue;
      const a = await this.ask({ id: `${j.id}a`, corners: x.corners, picture: p.picture }); if (j.stop) return;
      if (a.wrong || a.empty) continue;
      seen.push({ ...x, w: a.w, h: a.h, rough: a.rough, first: p }); if (!a.rough) break;
    }
    const x = seen.find(x => !x.rough) || seen[0], ear = !x && j.tries.find(x => x.kind === "sound");
    if (x && x !== seen.at(-1)) await this.ask({ id: `${j.id}a`, corners: x.corners, picture: x.first.picture });
    if (j.stop) return;
    if (ear) { Object.assign(j, { kind: "sound", source: ear.source, w: ear.w, h: ear.h, ear: this.ear(ear), last: j.t }); if (!j.live) { this.listen(j, ear, j.ahead, 1); if (j.back) this.listen(j, ear, j.back, -1); } this.grown(j, true); return; }
    if (!x) { j.kind = "none"; j.ahead.done = true; if (j.back) j.back.done = true; this.grown(j, true); return; }
    Object.assign(j, { kind: x.kind, source: x.source, w: x.w, h: x.h, last: x.first.t, flying: 0 });
    this.grown(j, true);
    if (j.live) return;
    await this.run(j, x, j.ahead, "a", 1);
    if (j.back && !j.stop) { await this.ask({ id: `${j.id}b`, corners: x.corners, picture: x.first.picture }); await this.run(j, x, j.back, "b", -1); }
  }
  async run(j, x, path, id, way) {
    const flying = []; let last = x.first.t;
    const land = async () => { const [t, r] = flying.shift(), a = await r; if (!j.stop) path.add(t, a.m || path.m.at(-1), !!a.seen); };
    for (let k = 1; !j.stop; k++) {
      const t = j.t + way * k * EVERY; if (way > 0 ? t > j.until + EVERY : t < 0) break;
      const p = x.picture(t);
      if (!p) { while (flying.length) await land(); path.add(t, path.m.at(-1), false); continue; } // cut out there
      if ((p.t - last) * way < 0.04) continue; // the same picture again
      last = p.t; flying.push([p.t, this.ask({ id: `${j.id}${id}`, picture: p.picture })]);
      if (flying.length >= MANY) { await land(); this.grown(j); }
    }
    while (flying.length && !j.stop) await land();
    path.done = true; if (!j.stop) this.grown(j, true);
  }
  ear({ w, h, corners }) { return new Ear(w, h, corners.map(([u, v]) => [u * w - 0.5, v * h - 0.5])); }
  listen(j, x, path, way) { // every sound picture, at once
    const e = this.ear(x); e.step(x.at(j.t).f, x.at(j.t).clear);
    for (let i = x.index(j.t) + way; i >= 0 && i < x.count() && (way < 0 || x.time(i) <= j.until + EVERY); i += way) { const { f, clear } = x.map(i), a = e.step(f, clear); path.add(x.time(i), a.m, a.seen); }
    path.done = true;
  }
  // A new picture in Live. make: only asked when somebody goes by it.
  feed(kind, t, make) {
    for (const j of this.jobs.values()) {
      if (!j.live || j.over || j.kind !== kind || t - j.last < EVERY * 0.9) continue;
      if (kind === "sound") { const { f, clear } = make(), a = j.ear.step(f, clear); j.last = t; j.ahead.add(t, a.m, a.seen); this.grown(j); continue; }
      if (j.flying > 1) continue; // a slow device leaves pictures out
      j.last = t; j.flying++;
      this.ask({ id: `${j.id}a`, picture: make() }).then(a => { j.flying--; if (j.stop) return; j.ahead.add(t, a.m || j.ahead.m.at(-1), !!a.seen); this.grown(j); });
    }
  }
}
