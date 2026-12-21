// While two recordings are compared, a second copy of this page shows the other one, inside this one and without controls of its own.
export const beside = globalThis.parent !== globalThis && new URLSearchParams(globalThis.location?.search || "").has("beside");
export const screenOf = beside ? parent : globalThis; // how large the whole window is
if (beside) { // it follows the first one and keeps nothing
  document.documentElement.classList.add("beside");
  Storage.prototype.setItem = Storage.prototype.removeItem = () => {};
  for (const n of ["keydown", "keyup"]) addEventListener(n, e => { // keys belong to the first one
    e.stopImmediatePropagation(); if ([" ", "ArrowUp", "ArrowDown", "Tab"].includes(e.key)) e.preventDefault();
    parent.document.dispatchEvent(new parent.KeyboardEvent(n, { key: e.key, code: e.code, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, repeat: e.repeat, bubbles: true }));
  }, true);
}
