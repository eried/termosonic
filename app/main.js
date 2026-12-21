// The window around the app. It starts the helper, which serves the pages and the recordings to this computer only.
const { app, BrowserWindow, Menu, dialog, screen, shell } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

let helper = null, win = null, address = null;

// The window keeps styles, alignment and colours for each address, so the address must stay the same from one start to the next.
const free = port => new Promise(yes => { const s = net.createServer(); s.once("error", () => yes(false)); s.listen(port, "127.0.0.1", () => s.close(() => yes(true))); });
async function samePort() {
  const note = path.join(app.getPath("userData"), "port.txt");
  let port = 0; try { port = +fs.readFileSync(note, "utf8"); } catch {} // first start
  for (const p of [port, 47310, 47311, 47312]) if (p > 1023 && p < 65536 && await free(p)) { try { fs.mkdirSync(path.dirname(note), { recursive: true }); fs.writeFileSync(note, String(p)); } catch {} return p; }
  return 0;
}

function startHelper(port) {
  const own = path.join(process.resourcesPath, "helper", process.platform === "win32" ? "stetho-helper.exe" : "stetho-helper"), extra = (process.env.STETHO_ARGS || "").split("|").filter(Boolean); // extra: for tests
  const [program, first] = app.isPackaged ? [own, []] : [process.platform === "win32" ? "python" : "python3", [path.join(__dirname, "..", "tools", "stetho_web.py")]];
  helper = spawn(program, [...first, "--port", String(port), "--until-closed", ...extra], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true, detached: true });
  // detached: otherwise Windows kills the helper together with a crashed window, before it can stop the sound array and save.
  return new Promise((ready, failed) => {
    let said = "", wrong = "";
    helper.stdout.on("data", d => { said += d; const m = said.match(/http:\/\/localhost:\d+/); if (m) ready(m[0]); });
    helper.stderr.on("data", d => { wrong = (wrong + d).slice(-2000); });
    helper.on("error", failed);
    helper.on("exit", code => { helper = null; failed(new Error(wrong || `it stopped with code ${code}`)); if (address && win) { dialog.showErrorBox("Termosonic", "The part that reads the recordings stopped. Please start it again."); app.quit(); } });
  });
}

function open() {
  const room = screen.getPrimaryDisplay().workAreaSize; // never larger than the screen
  win = new BrowserWindow({ width: Math.min(1500, room.width), height: Math.min(950, room.height), minWidth: Math.min(780, room.width), minHeight: Math.min(600, room.height), backgroundColor: "#2d2e2e", autoHideMenuBar: true, title: "Termosonic",
    titleBarStyle: "hidden", titleBarOverlay: process.platform === "darwin" ? { height: 68 } : { color: "#00000000", symbolColor: "#b4babc", height: 68 } }); // the top row of the app is the title bar, so the name is not there twice
  win.on("closed", () => { win = null; });
  const inside = url => url === address || url.startsWith(address + "/");
  win.webContents.on("will-navigate", (e, url) => { if (!inside(url)) e.preventDefault(); });
  win.webContents.setWindowOpenHandler(({ url }) => { // graphs can be windows of their own, nothing else opens here
    if (!url || url === "about:blank") return { action: "allow", overrideBrowserWindowOptions: { backgroundColor: "#12161b", autoHideMenuBar: true } };
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("did-change-theme-color", (_, colour) => { // the window's own buttons follow the style chosen in the app. Nothing behind them, so the red frame of a recording goes all the way round
    if (!/^#[0-9a-f]{6}$/i.test(colour || "") || process.platform === "darwin") return;
    const [r, g, b] = [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16));
    win?.setTitleBarOverlay({ color: "#00000000", symbolColor: r * 0.3 + g * 0.59 + b * 0.11 > 128 ? "#3c4448" : "#b4babc", height: 68 });
  });
  win.webContents.session.on("will-download", (_, item) => { // the page hears when the file is really there, or that nobody wanted it
    item.setSaveDialogOptions({ title: "Save" });
    item.once("done", (_, state) => { if (win) win.webContents.executeJavaScript(`dispatchEvent(new CustomEvent("saved", { detail: ${JSON.stringify({ url: item.getURL(), state })} }))`).catch(() => {}); });
  });
  win.loadURL(address);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on("window-all-closed", () => app.quit());
  app.on("quit", () => { helper?.stdin.end(); }); // the helper then stops the devices and itself
  app.whenReady().then(async () => {
    // No Undo here: Ctrl+Z belongs to the app.
    Menu.setApplicationMenu(process.platform === "darwin" ? Menu.buildFromTemplate([{ role: "appMenu" }, { label: "Edit", submenu: [{ role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] }, { role: "windowMenu" }]) : null);
    try { address = await startHelper(await samePort()); open(); } catch (e) { dialog.showErrorBox("Termosonic could not start", String(e.message || e)); app.quit(); }
  });
}
