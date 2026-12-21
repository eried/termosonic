"""Makes the pictures of the built-in example again: web/example/film.mjpeg and web/example/heat.bin.
(web/example/thumb.jpg, for the list, is the front view of the finished example at 7 s, 264 x 198.)

    python tools/example/render.py            # then open the address it prints in Chrome or Edge, and wait for "Done"
    python tools/example/render.py --out DIR  # keeps them somewhere else
"""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NAMES = ("film.mjpeg", "heat.bin")


class Handler(SimpleHTTPRequestHandler):
    extensions_map = SimpleHTTPRequestHandler.extensions_map | {".js": "text/javascript"}

    def __init__(self, *args, out: Path, **kw):
        self.out = out
        super().__init__(*args, directory=ROOT, **kw)

    def do_POST(self):
        name, body = self.path.removeprefix("/keep/"), self.rfile.read(int(self.headers["Content-Length"]))
        if name in NAMES:
            self.out.mkdir(parents=True, exist_ok=True)
            (self.out / name).write_bytes(body)
            print(name, len(body), flush=True)
        self.send_response(200)
        self.end_headers()
        if name == "done":
            print("done", flush=True)
            self.server.shutdown_request(self.request)
            import threading
            threading.Thread(target=self.server.shutdown).start()

    def log_message(self, *_):
        pass


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8745)
    ap.add_argument("--out", type=Path, default=ROOT / "web/example")
    a = ap.parse_args()
    print(f"http://localhost:{a.port}/tools/example/scene.html", flush=True)
    ThreadingHTTPServer(("127.0.0.1", a.port), partial(Handler, out=a.out)).serve_forever()
