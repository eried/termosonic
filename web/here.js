// Extra actions right where the pointer is: right click with a mouse, press and hold with a finger or pen,
// the menu key or Shift+F10 on the keyboard. The same list on every system, so it does not rely on the system's own menus.
const HOLD = 500, STILL = 8, MOST = 6; // ms, how far a finger may tremble in px, and how many icons stand around the place

let box = null, back = null;
export const closeHere = () => { if (!box || box.hidden) return; box.hidden = true; if (box.contains(document.activeElement)) back?.focus({ preventScroll: true }); };

const say = text => { const p = box.querySelector("p"); p.textContent = text || ""; p.hidden = !text; };

// A small ring of icons around the place; the words of one show while it is pointed at. items: [icon, all the words, what it does, chosen or not, short word]. Empty places in the list are skipped.
export function openHere(x, y, items, keys = false) {
  items = items.filter(Boolean);
  closeHere();
  if (!items.length) return false;
  if (!box) {
    box = document.createElement("div"); box.id = "here"; box.setAttribute("role", "menu"); document.body.append(box);
    box.addEventListener("contextmenu", e => e.preventDefault());
    document.addEventListener("pointerdown", e => { // a press beside it only closes it
      if (box.hidden || box.contains(e.target)) return;
      closeHere();
      if (e.button !== 2) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    addEventListener("blur", closeHere); addEventListener("resize", closeHere);
    box.addEventListener("keydown", e => {
      const all = [...box.querySelectorAll("button")], way = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (way) all[(all.indexOf(document.activeElement) + way + all.length) % all.length].focus(); else if (e.key === "Escape" || e.key === "Tab") closeHere(); else if (e.key !== "Enter" && e.key !== " ") return;
      e.stopPropagation(); if (e.key !== "Enter" && e.key !== " ") e.preventDefault();
    });
  }
  back = document.activeElement;
  const fine = matchMedia("(pointer: fine)").matches, ring = n => Math.max(fine ? 60 : 68, n * (fine ? 54 : 60) / (2 * Math.PI)), room = ring(MOST + 2) + 40;
  let cx = innerWidth < 2 * room ? innerWidth / 2 : Math.max(room, Math.min(x, innerWidth - room)), cy = Math.max(room, Math.min(y, innerHeight - room));
  const dx = cx - x, dy = cy - y, d = Math.hypot(dx, dy); // pushed away by the window's edge: the pointer must not end up on an icon
  const far0 = ring(Math.min(items.length, MOST)); if (d > far0 - 34 && d < far0 + 34) { cx = Math.max(room, Math.min(x + dx / d * (far0 + 34), innerWidth - room)); cy = Math.max(room, Math.min(y + dy / d * (far0 + 34), innerHeight - room)); }
  const above = cy - far0 > 92;
  // Six at most around the place: past that the sixth is More, which turns the ring to the others (eight at most, then More again).
  const fill = (list, most = MOST) => {
    const shown = list.length > most ? [...list.slice(0, most - 1), ["dots", "More", () => fill([...list.slice(most - 1), ["back", "Back", () => fill(list, most), false, "Back", true]], MOST + 2), false, "More", true]] : list, n = shown.length, far = ring(n), inside = box.contains(document.activeElement);
    const words = document.createElement("p");
    words.hidden = true; words.style[above ? "bottom" : "top"] = far + 32 + "px";
    box.replaceChildren(...shown.map(([icon, text, run, on, short = text, stay], i) => {
      const b = document.createElement("button"), turn = (i / n - 0.25) * 2 * Math.PI;
      b.setAttribute("role", "menuitem"); b.innerHTML = `<svg aria-hidden="true"><use href="#i-${icon}"/></svg>`; b.ariaLabel = text; b.title = "";
      b.style.left = Math.round(Math.cos(turn) * far) + "px"; b.style.top = Math.round(Math.sin(turn) * far) + "px";
      if (on) b.classList.add("on");
      if (stay) b.classList.add("more");
      b.onpointerenter = b.onfocus = () => say(text); b.onpointerleave = () => say(box.contains(document.activeElement) ? document.activeElement.ariaLabel : "");
      b.onclick = () => { if (!stay) closeHere(); run(); };
      return b;
    }), words);
    if (inside) box.firstElementChild.focus({ preventScroll: true });
  };
  fill(items);
  box.style.left = cx + "px"; box.style.top = cy + "px"; box.style.setProperty("--x", x - cx + "px"); box.style.setProperty("--y", y - cy + "px");
  box.hidden = false;
  if (keys) box.firstElementChild.focus({ preventScroll: true });
  return true;
}

// After a hold the finger can slide to an icon and let go there. Letting go in the middle leaves the ring open for a tap.
function slide(id, [x, y]) {
  const at = e => document.elementFromPoint(e.clientX, e.clientY)?.closest("#here button"), mark = b => { for (const o of box.querySelectorAll("button")) o.classList.toggle("over", o === b); say(b?.ariaLabel); };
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
      if (!items.length) return;
      e.target.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true })); // whatever the press had begun
      navigator.vibrate?.(12);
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
