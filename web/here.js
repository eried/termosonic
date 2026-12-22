// Extra actions right where the pointer is: right click with a mouse, press and hold with a finger or pen,
// the menu key or Shift+F10 on the keyboard. The same list on every system, so it does not rely on the system's own menus.
const HOLD = 500, STILL = 8; // ms, and how far a finger may tremble in px

let box = null, back = null, held = false, quiet = 0;
// A hold that opened the menu ends with the finger lifting: the click the browser may add then must not also press what is under it.
addEventListener("pointerup", () => { if (held) { held = false; quiet = performance.now() + 500; } }, true);
addEventListener("touchmove", e => { if (held && e.cancelable) e.preventDefault(); }, { capture: true, passive: false }); // in a list that scrolls, the slide to a line is not a scroll
addEventListener("click", e => { if (e.isTrusted && performance.now() < quiet && !box?.contains(e.target)) { e.stopPropagation(); e.preventDefault(); } }, true);
export const closeHere = () => { if (!box || box.hidden) return; box.hidden = true; if (box.contains(document.activeElement)) back?.focus({ preventScroll: true }); };

// A list beside the place, each line with its icon and its words. items: [icon, words, what it does, chosen or not], or "-" between groups. Empty places in the list are skipped.
export function openHere(x, y, items, keys = false, mark = true) { // mark: a ring at the place, not wanted under a button
  items = items.filter(Boolean);
  closeHere();
  if (!items.some(it => it !== "-")) return false;
  if (!box) {
    box = document.createElement("div"); box.id = "here"; document.body.append(box);
    box.addEventListener("contextmenu", e => e.preventDefault());
    document.addEventListener("pointerdown", e => { // a press beside it only closes it
      if (box.hidden || box.contains(e.target)) return;
      closeHere();
      if (e.button !== 2) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    addEventListener("blur", closeHere); addEventListener("resize", closeHere);
    box.addEventListener("keydown", e => {
      const all = [...box.querySelectorAll("button")], way = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (way) all[(all.indexOf(document.activeElement) + way + all.length) % all.length].focus(); else if (e.key === "Home" || e.key === "End") all.at(e.key === "Home" ? 0 : -1).focus(); else if (e.key === "Escape" || e.key === "Tab") closeHere(); else return;
      e.stopPropagation(); e.preventDefault();
    });
  }
  const host = [...document.querySelectorAll("dialog[open]")].find(d => d.matches(":modal")) || document.body; // over an open window, or it could not be pressed
  if (box.parentNode !== host) host.append(box);
  back = document.activeElement;
  // "-" in the list parts it: what is made at the place, then what goes for the whole picture or the moment.
  const groups = items.reduce((g, it) => { if (it === "-") { if (g.at(-1).length) g.push([]); } else g.at(-1).push(it); return g; }, [[]]).filter(g => g.length);
  const line = ([icon, text, run, on]) => {
    const b = document.createElement("button");
    b.setAttribute("role", "menuitem"); b.innerHTML = `<svg aria-hidden="true"><use href="#i-${icon}"/></svg><span></span>`; b.lastChild.textContent = text;
    if (on) b.classList.add("on");
    b.onclick = () => { closeHere(); run(); };
    return b;
  };
  const list = parts => { const d = document.createElement("div"); d.setAttribute("role", "menu"); parts.forEach((g, i) => { if (i) d.append(document.createElement("hr")); d.append(...g.map(line)); }); return d; };
  const dot = document.createElement("i"), whole = list(groups);
  box.replaceChildren(dot, whole); box.hidden = false;
  const lift = mark ? 22 : 0, gap = 14, edge = 8, W = innerWidth, H = innerHeight, fit = (v, size, most) => Math.max(edge, Math.min(v, most - size - edge)), put = (el, left, top) => { el.style.left = Math.round(left) + "px"; el.style.top = Math.round(top) + "px"; };
  let w = whole.offsetWidth, h = whole.offsetHeight;
  // Beside the place, so the finger hides none of it: to the right, else to the left.
  if (x + gap + w + edge <= W) put(whole, x + gap, fit(y - lift, h, H));
  else if (x - gap - w >= edge) put(whole, x - gap - w, fit(y - lift, h, H));
  else {
    // Too narrow: what is made at the place goes over it and the rest under it, with the place free between them.
    const [up, down] = groups.length > 1 ? [list(groups.slice(0, 1)), list(groups.slice(1))] : [];
    if (up) { box.replaceChildren(dot, up, down); w = Math.max(up.offsetWidth, down.offsetWidth); up.style.width = down.style.width = w + "px"; }
    if (up && y - gap - up.offsetHeight >= edge && y + gap + down.offsetHeight + edge <= H) { put(up, fit(x - w / 2, w, W), y - gap - up.offsetHeight); put(down, fit(x - w / 2, w, W), y + gap); }
    else {
      if (up) { box.replaceChildren(dot, whole); w = whole.offsetWidth; }
      const top = y + gap + h + edge <= H ? y + gap : y - gap - h >= edge ? y - gap - h : fit(y - h / 2, h, H);
      put(whole, fit(x - w / 2, w, W), top);
      dot.hidden = top < y && top + h > y; // the list covers the place
    }
  }
  put(dot, x, y); if (!mark) dot.hidden = true;
  box.style.transformOrigin = `${x}px ${y}px`;
  if (keys) box.querySelector("button").focus({ preventScroll: true });
  return true;
}

// After a hold the finger can slide to a line and let go there. Letting go where it began leaves the menu open for a tap.
function slide(id, [x, y]) {
  const at = e => document.elementFromPoint(e.clientX, e.clientY)?.closest("#here button"), mark = b => { for (const o of box.querySelectorAll("button")) o.classList.toggle("over", o === b); };
  const move = e => { if (e.pointerId !== id) return; e.stopPropagation(); mark(at(e)); };
  const stop = e => { if (e.pointerId !== id || !e.isTrusted) return; removeEventListener("pointermove", move, true); removeEventListener("pointerup", stop, true); removeEventListener("pointercancel", stop, true); const b = e.type === "pointerup" && !box.hidden && Math.hypot(e.clientX - x, e.clientY - y) > 20 && at(e); mark(null); if (b) b.click(); };
  addEventListener("pointermove", move, true); addEventListener("pointerup", stop, true); addEventListener("pointercancel", stop, true);
}

// list(x, y, e): the items for this place, in window coordinates.
export function menuOn(el, list) {
  let timer = 0, at = null, right = null, done = 0;
  const far = e => Math.hypot(e.clientX - (at || right)[0], e.clientY - (at || right)[1]) > STILL, off = () => { clearTimeout(timer); at = null; };
  el.addEventListener("pointerdown", e => {
    if (!e.isPrimary) { off(); return; } // two fingers: zoom
    right = null; off();
    const here = [e.clientX, e.clientY];
    if (e.pointerType === "mouse") { if (e.button === 2) right = here; return; }
    at = here;
    timer = setTimeout(() => {
      off();
      const items = list(...here, e).filter(Boolean);
      if (!items.some(it => it !== "-")) return;
      e.target.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true })); // whatever the press had begun
      navigator.vibrate?.(12);
      held = true;
      openHere(...here, items);
      slide(e.pointerId, here);
    }, HOLD);
  });
  addEventListener("pointermove", e => { if (at && e.isPrimary && far(e)) off(); else if (right && far(e)) { right = null; done = performance.now() + 1e5; } });
  addEventListener("pointerup", e => {
    off();
    if (e.button !== 2) return;
    if (right) openHere(...right, list(...right, e));
    right = null; done = performance.now();
  });
  addEventListener("pointercancel", off);
  el.addEventListener("contextmenu", e => { // the menu key, or Ctrl and click on a Mac
    e.preventDefault();
    if (right || performance.now() - done < 400 || (e.pointerType && e.pointerType !== "mouse")) return;
    const r = el.getBoundingClientRect(), key = e.button !== 2 && !e.ctrlKey, x = key ? r.left + r.width / 2 : e.clientX, y = key ? r.top + r.height / 2 : e.clientY;
    openHere(x, y, list(x, y, e), key);
  });
}
