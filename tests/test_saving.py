"""What the app keeps beside a recording must be saved also while another program (a virus scanner, a backup) has the file open."""
import http.client
import json
import sys
import tempfile
import threading
import unittest
from functools import partial
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import stetho_web as web  # noqa: E402


class Saving(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        raw = Path(self.temp.name) / "live" / "raw"
        raw.mkdir(parents=True)
        (raw / "one.raw").write_bytes(bytes(web.THERMAL_FRAME))
        self.file = raw / "one.stetho.json"
        self.server = web.Server(("127.0.0.1", 0), partial(web.Handler, folder=Path(self.temp.name), live=None))
        self.server.handle_error = lambda *a: None  # a failure shows as no answer
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def save(self, made: int):
        c = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=10)
        try:
            c.request("POST", "/api/session/live/one", json.dumps({"version": 1, "made": made, "shapes": [0] * 3000}), {"X-Stethotherm": "1"})
            return c.getresponse().status
        except (http.client.HTTPException, OSError) as e:
            return type(e).__name__
        finally:
            c.close()

    def test_while_another_program_reads_it(self):
        self.assertEqual(self.save(0), 200)
        held = self.file.open("rb")
        threading.Timer(0.3, held.close).start()
        self.assertEqual(self.save(1), 200)
        self.assertEqual(json.loads(self.file.read_text(encoding="utf-8"))["made"], 1)

    def test_two_at_once(self):
        said = []
        both = [threading.Thread(target=lambda: said.extend(self.save(n) for n in range(60))) for _ in range(2)]
        for t in both:
            t.start()
        for t in both:
            t.join()
        self.assertEqual(set(said), {200})
        self.assertEqual(json.loads(self.file.read_text(encoding="utf-8"))["made"], 59)

    @unittest.skipUnless(sys.platform == "win32", "elsewhere an open file can be replaced")
    def test_says_why_when_it_stays_open(self):
        self.assertEqual(self.save(0), 200)
        with self.file.open("rb"):
            self.assertEqual(self.save(1), 409)
        self.assertEqual(json.loads(self.file.read_text(encoding="utf-8"))["made"], 0)  # the last good one is still there
        self.assertEqual(list(self.file.parent.glob("*.part")), [])


if __name__ == "__main__":
    unittest.main()
