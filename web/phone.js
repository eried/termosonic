// What is different inside the Android app. There `window.phone` is the part in android/src/app/termosonic/Main.java.
export const phone = globalThis.phone?.saveStart ? globalThis.phone : null;

let last = Promise.resolve();
const base64 = blob => new Promise((done, no) => { const r = new FileReader(); r.onload = () => done(r.result.slice(r.result.indexOf(",") + 1)); r.onerror = () => no(r.error); r.readAsDataURL(blob); });

// Saves one file: a download on a PC; on a phone to the gallery or to Download. Returns the name of that place, or "" on a PC.
export function saveFile(blob, name) {
  if (!phone) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return Promise.resolve("");
  }
  return last = last.catch(() => {}).then(async () => { // one after the other
    const place = phone.saveStart(name, blob.type || "application/octet-stream"), step = 3 << 19;
    if (!place) throw new Error("the phone did not let a file be made");
    let good = true;
    for (let i = 0; good && i < blob.size; i += step) good = phone.savePart(await base64(blob.slice(i, i + step)));
    if (!phone.saveEnd(good)) throw new Error("the phone could not write the file. Is it full?");
    return place;
  });
}

// More sound or video beside a recording that is on this phone.
export async function phoneStream(name, file, blob) {
  const step = 3 << 19; let good = phone.streamStart(name, file);
  for (let i = 0; good && i < blob.size; i += step) good = phone.streamPart(await base64(blob.slice(i, i + step)));
  if (!phone.streamEnd(good)) throw new Error("the phone could not write the file. Is it full?");
}
