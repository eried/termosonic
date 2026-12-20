"""Serve the web app, the recordings and the live source to a browser on this PC only.

    python tools/stetho_web.py [--folder ~/Documents/stetho-sessions] [--port 8737] [--pretend FILE.bin] [--pretend-heat FILE.raw]
"""
from __future__ import annotations

import argparse
import json
import sys
import zipfile
import threading
from datetime import datetime
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

import stetho_live as sl

WEB = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[1])) / "web"  # the first inside the installed program
THERMAL_FRAME = 176128
MAX_SESSION = 1_000_000  # bytes


def recordings(folder: Path) -> dict[str, dict[str, Path]]:
    """Find recordings: files with the same name belong together. A sound stream needs its information file."""
    found, heard = {}, set()
    for p in sorted(folder.glob("*/raw/*")):
        try:
            size, info = p.stat().st_size, None
            if p.suffix == ".json":
                info = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError):  # damaged, locked or just removed: the others are still shown
            continue
        files = found.setdefault(f"{p.parts[-3]}/{p.stem}", {})
        if p.suffix == ".bin" and size:
            files["sound"] = p
        elif isinstance(info, dict):
            files["info"] = p
            if "sample_rate" in info:
                heard.add(f"{p.parts[-3]}/{p.stem}")
        elif p.suffix == ".mkv" and size:
            files["video"] = p
        elif p.suffix == ".raw" and size and size % THERMAL_FRAME == 0:
            files["thermal"] = p
    for name, files in list(found.items()):
        if "sound" in files and name not in heard:
            del files["sound"]
        if "sound" not in files:
            files.pop("video", None)
            if "thermal" not in files:
                del found[name]
    return found


def describe(name: str, files: dict[str, Path]) -> dict:
    main = files.get("sound") or files["thermal"]
    seconds = main.stat().st_size / (1_680_000 if "sound" in files else THERMAL_FRAME * 25)
    date = datetime.fromtimestamp(main.stat().st_mtime).isoformat(" ", "minutes")
    return {"name": name, "parts": sorted(files), "seconds": seconds, "date": date}


def session_file(folder: Path, name: str) -> Path | None:
    """What the app keeps beside a recording: alignment, shapes, notes, video. The recorded files are never changed."""
    files = recordings(folder).get(name)
    if not files:
        return None
    main = files.get("sound") or files["thermal"]
    return main.with_name(main.stem + ".stetho.json")


def middle_picture(video: Path) -> bytes:
    """One camera picture for the list of recordings."""
    with video.open("rb") as f:
        f.seek(max(0, video.stat().st_size // 2 - 500_000))
        found = sl.pictures_in(f.read(1_000_000))
    return found[len(found) // 2] if found else b""


class Handler(SimpleHTTPRequestHandler):
    extensions_map = SimpleHTTPRequestHandler.extensions_map | {".js": "text/javascript", ".svg": "image/svg+xml"}

    def __init__(self, *args, folder: Path, live: sl.Live, **kw):
        self.folder, self.live = folder, live
        super().__init__(*args, directory=str(WEB), **kw)

    def handle(self):
        try:
            super().handle()
        except ConnectionError:
            self.close_connection = True  # the page was closed or went on in the middle of a file

    def local(self) -> bool:
        return self.headers.get("Host", "").rsplit(":", 1)[0] in ("127.0.0.1", "localhost")

    def do_GET(self):
        if not self.local():
            return self.send_error(403)  # another site must not reach the recordings through this server
        path = unquote(urlsplit(self.path).path)
        if path == "/api/recordings":
            items = [describe(n, f) for n, f in recordings(self.folder).items()]
            items.sort(key=lambda x: x["date"], reverse=True)
            return self.reply(json.dumps(items).encode(), "application/json")
        if path == "/api/devices":
            try:
                return self.reply(json.dumps(self.live.devices()).encode(), "application/json")
            except RuntimeError as e:
                return self.reply(str(e).encode(), "text/plain; charset=utf-8", 409)
        if path.startswith("/api/session/"):
            file = session_file(self.folder, path[len("/api/session/"):])
            return self.reply(file.read_bytes() if file and file.exists() else b"{}", "application/json")
        if path.startswith("/api/picture/"):
            files = recordings(self.folder).get(path[len("/api/picture/"):], {})
            picture = middle_picture(files["video"]) if "video" in files else b""
            return self.reply(picture, "image/jpeg") if picture else self.send_error(404)
        if path.startswith("/api/pack/"):
            return self.pack(path[len("/api/pack/"):])
        if path.startswith("/api/file/"):
            name, _, part = path[len("/api/file/"):].rpartition("/")
            file = recordings(self.folder).get(name, {}).get(part)  # only listed files can be asked for
            if file is None:
                return self.send_error(404)
            if part == "video":
                return self.reply(b"".join(sl.pictures_in(file.read_bytes())), "video/x-motion-jpeg")
            return self.reply(file.read_bytes(), "application/octet-stream")
        return super().do_GET()

    def pack(self, name: str):
        """A whole recording with what was added to it, as one .zip in the same folders. The Android app opens it."""
        files = recordings(self.folder).get(name)
        if not files:
            return self.send_error(404)
        self.send_response(200)
        self.send_header("Content-Type", "application/zip")
        self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{quote(name.split('/')[-1])}.zip")
        self.end_headers()
        with zipfile.ZipFile(self.wfile, "w", zipfile.ZIP_DEFLATED, compresslevel=1) as z:  # written as it goes, never whole in memory
            for p in [*files.values(), session_file(self.folder, name)]:
                if p.exists():
                    z.write(p, p.relative_to(self.folder).as_posix())

    def do_POST(self):
        # Another site can send a plain POST to this PC, but not with our own header. So it can never start the device.
        origin = self.headers.get("Origin")
        if not self.local() or self.headers.get("X-Stethotherm") != "1" or (origin and origin != f"http://{self.headers['Host']}"):
            return self.refuse(403)
        try:
            size = int(self.headers.get("Content-Length", 0))
            path = unquote(urlsplit(self.path).path)
            if path.startswith("/api/session/"):
                file = session_file(self.folder, path[len("/api/session/"):])  # only beside a listed recording
                if file is None or not 0 < size <= MAX_SESSION:
                    return self.refuse(404 if file is None else 413)
                body = json.loads(self.rfile.read(size))
                if not isinstance(body, dict):
                    raise ValueError("not a session")
                part = file.with_suffix(".part")
                part.write_text(json.dumps(body, indent=1), encoding="utf-8")
                part.replace(file)
                return self.reply(b"ok", "text/plain")
            if size > 1000:
                return self.refuse(413)
            ask = json.loads(self.rfile.read(size)) if size > 0 else {}
            if self.path == "/api/live/start":
                return self.stream(self.live.start(ask["seconds"], ask["band"], ask["parts"]))
            if self.path == "/api/live/band":
                self.live.set_band(ask["band"])
            elif self.path == "/api/live/stop":
                self.live.stop()
            else:
                return self.send_error(404)
            self.reply(b"ok", "text/plain")
        except (ValueError, KeyError, TypeError, RuntimeError) as e:
            self.reply(str(e).encode(), "text/plain; charset=utf-8", 409)

    def refuse(self, code: int):
        """Say no. What was sent is read first: closing with unread data would throw the answer away on its way out."""
        self.close_connection = True
        try:
            self.connection.settimeout(2)
            left = min(int(self.headers.get("Content-Length", 0)), 20 * MAX_SESSION)
            while left > 0 and (got := self.rfile.read(min(left, 65536))):
                left -= len(got)
        except (OSError, ValueError):
            pass
        self.send_error(code)

    def stream(self, source):
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.end_headers()
        try:
            while True:
                kind, body = source.get()
                self.wfile.write(sl.frame(kind, body))
                if kind == sl.END:
                    return
        except OSError:  # the page is gone, so nobody is watching
            self.live.stop()

    def reply(self, body: bytes, kind: str, status=200):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        # No other site may show this page in a frame (a hidden one could catch a click on Record) or put its pictures in its own.
        self.send_header("Content-Security-Policy", "frame-ancestors 'none'")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def log_message(self, *args):
        pass


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--folder", type=Path, default=Path.home() / "Documents" / "stetho-sessions")
    ap.add_argument("--port", type=int, default=8737)
    ap.add_argument("--pretend", type=Path, help="for tests: Live plays this sound recording and touches no device")
    ap.add_argument("--pretend-heat", type=Path, help="the same with a heat recording")
    ap.add_argument("--until-closed", action="store_true", help="stop when the program that started this one is gone")
    a = ap.parse_args()
    live = sl.Live(a.folder)
    if a.pretend or a.pretend_heat:
        sl.PretendHeat.source = a.pretend_heat
        parts = [p for p, file in (("sound", a.pretend), ("heat", a.pretend_heat)) if file]
        live = sl.Live(a.folder, a.pretend and sl.pretend(a.pretend), None, sl.PretendHeat, lambda: parts)
    server = ThreadingHTTPServer(("127.0.0.1", a.port), partial(Handler, folder=a.folder, live=live))
    print(f"Open http://localhost:{server.server_port} in a browser. Ctrl+C stops.", flush=True)
    if a.until_closed:
        def wait():
            sys.stdin.buffer.read()  # ends when the other program closes its side, also when it crashes
            server.shutdown()
        threading.Thread(target=wait, daemon=True).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        live.stop()  # the device always gets its stop command
    return 0


if __name__ == "__main__":
    sys.exit(main())
