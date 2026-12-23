"""Serve the web app, the recordings and the live source to a browser on this PC only.

    python tools/stetho_web.py [--folder ~/Documents/stetho-sessions] [--port 8737]
        [--pretend FILE.bin] [--pretend-heat FILE.raw] [--pretend-camera FILE.mkv] [--pretend-mic FILE.wav]
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
import zipfile
import threading
import time
from datetime import datetime
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

import stetho_live as sl

WEB = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[1])) / "web"  # the first inside the installed program
THERMAL_FRAME = 176128
MAX_SESSION, MAX_ADDED = 1_000_000, 1_000_000_000  # bytes
ADDED = re.compile(r"(?P<name>.+)\.(?P<id>[av][1-9]\d?)\.(?P<kind>wav|mjpeg)")  # one.a1.wav and one.v1.mjpeg belong to the recording "one"
STARTS = {"wav": b"RIFF", "mjpeg": b"\xff\xd8\xff"}


def recordings(folder: Path) -> dict[str, dict[str, Path]]:
    """Find recordings: files with the same name belong together. A sound stream needs its information file.

    Parts: sound, heat (thermal) and video as recorded, info, and a1, a2... v1, v2... for more sound and video."""
    found, heard, filmed = {}, set(), set()
    for p in sorted(folder.glob("*/raw/*")):
        try:
            size, info = p.stat().st_size, None
            if p.suffix == ".json":
                info = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError):  # damaged, locked or just removed: the others are still shown
            continue
        if size and (more := ADDED.fullmatch(p.name)) and (more["id"][0] == "a") == (more["kind"] == "wav"):
            found.setdefault(f"{p.parts[-3]}/{more['name']}", {})[more["id"]] = p
            continue
        files = found.setdefault(f"{p.parts[-3]}/{p.stem}", {})
        if p.suffix == ".bin" and size:
            files["sound"] = p
        elif isinstance(info, dict):
            files["info"] = p
            if "sample_rate" in info:
                heard.add(f"{p.parts[-3]}/{p.stem}")
            if info.get("camera_times") and "recorded_with" in info:
                filmed.add(f"{p.parts[-3]}/{p.stem}")
        elif p.suffix in (".mkv", ".mjpeg") and size:
            files["video"] = p
        elif p.suffix == ".raw" and size and size % THERMAL_FRAME == 0:
            files["thermal"] = p
    for name, files in list(found.items()):
        if "sound" in files and name not in heard:
            del files["sound"]
        if not main_of(files) and not ("video" in files and name in filmed):
            del found[name]
    return found


def main_of(files: dict[str, Path]) -> str | None:
    """The part that gives a recording its length. A microphone can do it, if it was recorded here. None: the film does."""
    return next((k for k in ("sound", "thermal") if k in files), None) or next((k for k in sorted(files) if k[0] == "a" and "info" in files), None)


def describe(name: str, files: dict[str, Path]) -> dict:
    part = main_of(files)
    main = files[part or "video"]
    if part:
        seconds = main.stat().st_size / {"sound": 1_680_000, "thermal": THERMAL_FRAME * 25}.get(part, 2 * sl.MIC_RATE)
    else:
        seconds = json.loads(files["info"].read_text(encoding="utf-8")).get("seconds", 0)
    date = datetime.fromtimestamp(main.stat().st_mtime).isoformat(" ", "minutes")
    return {"name": name, "parts": sorted(files), "seconds": seconds, "date": date}


def beside(folder: Path, name: str, ending: str) -> Path | None:
    """A file of a listed recording, also one that is not there yet."""
    files = recordings(folder).get(name)
    return next(iter(files.values())).with_name(name.split("/", 1)[1] + ending) if files else None


def session_file(folder: Path, name: str) -> Path | None:
    """What the app keeps beside a recording: alignment, shapes, notes, video. The recorded files are never changed."""
    return beside(folder, name, ".stetho.json")


saving = threading.Lock()  # one save at a time, in the order in which they came


def put(file: Path, text: str, patience=2.0):
    """Write a file whole or not at all. On Windows it cannot be replaced while another program (a virus scanner, a backup) reads it, so wait a bit."""
    with saving:
        part, until = file.with_suffix(".part"), time.monotonic() + patience
        while True:
            try:
                part.write_text(text, encoding="utf-8")
                part.replace(file)
                return
            except OSError as e:
                if isinstance(e, PermissionError) and time.monotonic() < until:
                    time.sleep(0.03)
                    continue
                try:
                    part.unlink(missing_ok=True)
                except OSError:
                    pass  # it is held too; the next save writes over it
                raise RuntimeError("another program has the file open" if isinstance(e, PermissionError) else "the disk did not take it. Is it full?") from None


def throw_away(file: Path):
    """To the recycle bin, where the person can still get it back."""
    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes as w

        class Ask(ctypes.Structure):
            _fields_ = [("hwnd", w.HWND), ("func", w.UINT), ("src", w.LPCWSTR), ("dst", w.LPCWSTR), ("flags", ctypes.c_ushort),
                        ("stopped", w.BOOL), ("names", w.LPVOID), ("title", w.LPCWSTR)]
        ask = Ask(func=3, src=str(file.resolve()) + "\0", flags=0x40 | 0x10 | 0x4 | 0x400)  # delete, to the bin, without any windows
        if ctypes.windll.shell32.SHFileOperationW(ctypes.byref(ask)) or ask.stopped or file.exists():
            raise RuntimeError("Windows did not move it to the recycle bin")
        return
    bin_ = Path.home() / (".Trash" if sys.platform == "darwin" else ".local/share/Trash/files")
    bin_.mkdir(parents=True, exist_ok=True)
    to = bin_ / file.name
    while to.exists():
        to = to.with_name("_" + to.name)
    shutil.move(file, to)


def middle_picture(video: Path) -> bytes:
    """One camera picture for the list of recordings."""
    with video.open("rb") as f:
        f.seek(max(0, video.stat().st_size // 2 - 500_000))
        found = sl.pictures_in(f.read(1_000_000))
    return found[len(found) // 2] if found else b""


def glimpse(files: dict[str, Path]) -> tuple[bytes, str]:
    """What the list of recordings shows: a camera picture, or a piece from the middle that the page draws (web/thumb.js)."""
    if "video" in files:
        return middle_picture(files["video"]), "image/jpeg"
    part = "thermal" if "thermal" in files else main_of(files)
    if part is None:
        return b"", ""
    size = files[part].stat().st_size
    with files[part].open("rb") as f:
        if part == "thermal":
            f.seek(size // THERMAL_FRAME // 2 * THERMAL_FRAME)
            return f.read(2 * 256 * 192), "application/x-heat"
        if part == "sound":
            f.seek(max(0, size // 2 - 150_000))
            return f.read(300_000), "application/x-map"
        out = []
        for k in range(44):  # short pieces from start to end
            f.seek(44 + (size - 44) * k // 44 // 2 * 2)
            out.append(f.read(1024).ljust(1024, b"\0"))
        return b"".join(out), "application/x-wave"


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
            picture, kind = glimpse(files)
            return self.reply(picture, kind) if picture else self.send_error(404)
        if path.startswith("/api/pack/"):
            return self.pack(path[len("/api/pack/"):])
        if path.startswith("/api/file/"):
            name, _, part = path[len("/api/file/"):].rpartition("/")
            file = recordings(self.folder).get(name, {}).get(part)  # only listed files can be asked for
            if file is None:
                return self.send_error(404)
            if part == "video" and file.suffix == ".mkv":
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
                put(file, json.dumps(body, indent=1))
                return self.reply(b"ok", "text/plain")
            if path.startswith("/api/stream/"):
                return self.take(path[len("/api/stream/"):], size)
            if size > 4000:
                return self.refuse(413)
            if path.startswith("/api/remove/"):
                return self.remove(path[len("/api/remove/"):])
            ask = json.loads(self.rfile.read(size)) if size > 0 else {}
            if self.path == "/api/live/start":
                return self.stream(self.live.start(ask["band"], ask["use"]))
            if self.path == "/api/live/record":
                self.live.record(ask["seconds"])
            elif self.path == "/api/live/prepare":
                self.live.prepare(ask["past"], ask["watching"])
            elif self.path == "/api/live/band":
                self.live.set_band(ask["band"])
            elif self.path == "/api/live/stop":
                self.live.stop()
            else:
                return self.send_error(404)
            self.reply(b"ok", "text/plain")
        except (ValueError, KeyError, TypeError, RuntimeError) as e:
            self.reply(str(e).encode(), "text/plain; charset=utf-8", 409)

    def take(self, path: str, size: int):
        """More sound or video for a listed recording: .../name/a1.wav or .../name/v1.mjpeg. Never writes over a file."""
        name, _, part = path.rpartition("/")
        good = re.fullmatch(r"(a[1-9]\d?\.wav|v[1-9]\d?\.mjpeg)", part)
        file = beside(self.folder, name, "." + part) if good else None
        if file is None or file.exists():
            return self.refuse(409 if file else 404)
        if not 12 < size <= MAX_ADDED:
            return self.refuse(413)
        half = file.with_suffix(".part")
        try:
            with half.open("wb") as f:
                left = size
                while left and (got := self.rfile.read(min(left, 1 << 20))):
                    if left == size and not got.startswith(STARTS[part.split(".")[1]]):
                        raise ValueError("this is not a sound or a video")
                    f.write(got)
                    left -= len(got)
            if left:
                raise ValueError("it did not arrive whole")
            half.rename(file)
        except ValueError:
            half.unlink(missing_ok=True)
            return self.refuse(400)
        except OSError:
            half.unlink(missing_ok=True)
            raise RuntimeError("the disk did not take it. Is it full?") from None
        self.reply(b"ok", "text/plain")

    def remove(self, path: str):
        """One stream of a recording goes to the recycle bin: added sound or video, or the recorded video."""
        name, _, part = path.rpartition("/")
        files = recordings(self.folder).get(name, {})
        if part not in files or not (part == "video" or re.fullmatch(r"[av]\d+", part)):
            return self.send_error(404)
        if part == (main_of(files) or "video"):
            raise ValueError("this is all that the recording has")
        throw_away(files[part])
        self.reply(b"ok", "text/plain")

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
            if self.live.out is source:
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
        self.send_header("Content-Security-Policy", "frame-ancestors 'self'")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    request_queue_size = 128  # the page asks for some 25 files at once; with the usual 5 waiting places some are refused and the window stays empty
    allow_reuse_address = sys.platform != "win32"  # on Windows it would let two programs share one port, and either could answer


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--folder", type=Path, default=Path.home() / "Documents" / "stetho-sessions")
    ap.add_argument("--port", type=int, default=8737)
    ap.add_argument("--pretend", type=Path, help="for tests: Live plays this sound recording and touches no device")
    ap.add_argument("--pretend-heat", type=Path, help="the same with a heat recording")
    ap.add_argument("--pretend-camera", type=Path, help="the same with a camera film")
    ap.add_argument("--pretend-mic", type=Path, help="the same with a .wav: one channel, 16 bit, 48 kHz")
    ap.add_argument("--until-closed", action="store_true", help="stop when the program that started this one is gone")
    a = ap.parse_args()
    live = sl.Live(a.folder)
    if a.pretend or a.pretend_heat or a.pretend_camera or a.pretend_mic:
        sl.PretendHeat.source, sl.PretendPictures.source, sl.PretendMic.source = a.pretend_heat, a.pretend_camera, a.pretend_mic
        there = [{"id": kind, "kind": kind, "name": f"{file.name}, played back"} for kind, file in (("sound", a.pretend), ("heat", a.pretend_heat), ("camera", a.pretend_camera), ("mic", a.pretend_mic)) if file]
        live = sl.Live(a.folder, a.pretend and sl.pretend(a.pretend), sl.PretendPictures, sl.PretendHeat, sl.PretendMic, lambda: there)
    try:
        server = Server(("127.0.0.1", a.port), partial(Handler, folder=a.folder, live=live))
    except OSError:
        print(f"Port {a.port} is in use, perhaps by this program: look at http://localhost:{a.port}. Or choose another one with --port.", file=sys.stderr)
        return 1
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
