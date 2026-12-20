"""Offline tests of the live source and its server. No device: the source is made up. Run: python -m unittest discover tests"""
import io
import json
import socket
import sys
import tempfile
import threading
import time
import unittest
import zipfile
import urllib.error
import urllib.request
import wave
from functools import partial
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import stetho_live as sl
import stetho_web as sw


class Source:
    def __init__(self):
        self.bands, self.ended = [], threading.Event()

    def __call__(self, seconds, band, on_data, new_band, on_info, stop):
        info, begin = {"sample_rate": 200000, "new_audio": False, "positions": [1]}, time.monotonic()
        on_info(info)
        while time.monotonic() - begin < seconds and not stop():
            on_data(b"x" * 1000)
            if b := new_band():
                self.bands.append(b)
            time.sleep(0.005)
        self.ended.set()
        return info, b"raw"


class LiveServer(unittest.TestCase):
    def setUp(self):
        self.source, self.dir = Source(), tempfile.TemporaryDirectory()
        self.raw = Path(self.dir.name) / "two.frames"
        self.raw.write_bytes(b"".join(bytes([i]) * sl.SUMMARY + b"S" * 16 + bytes(sl.FRAME - sl.SUMMARY - 16) for i in (1, 2)))
        self.addCleanup(setattr, sl.PretendHeat, "source", None)
        sl.PretendHeat.source = self.raw
        wav = Path(self.dir.name) / "hum.wav"
        with wave.open(str(wav), "wb") as w:
            w.setparams((1, 2, sl.MIC_RATE, 0, "NONE", ""))
            w.writeframes(bytes(range(200)) * 480)
        self.film = Path(self.dir.name) / "film"
        self.film.write_bytes(b"\xff\xd8\xff\xe0one\xff\xd9\xff\xd8\xff\xe0two\xff\xd9")
        sl.PretendMic.source, sl.PretendPictures.source = wav, self.film
        there = [{"id": k + n, "kind": k, "name": f"My {k}{n}"} for k, n in (("sound", ""), ("heat", ""), ("camera", ""), ("mic", "1"), ("mic", "2"))]
        self.live = sl.Live(Path(self.dir.name), self.source, sl.PretendPictures, sl.PretendHeat, sl.PretendMic, lambda: there)
        self.server = sw.Server(("127.0.0.1", 0), partial(sw.Handler, folder=Path(self.dir.name), live=self.live))
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_port}/api/live/"

    def tearDown(self):
        self.live.stop()
        self.live.thread and self.live.thread.join(5)
        self.server.shutdown()
        self.server.server_close()
        self.dir.cleanup()

    def post(self, path, body=None, **headers):
        h = {"X-Stethotherm": "1", "Content-Type": "application/json"} | headers
        r = urllib.request.Request(self.url + path, json.dumps(body or {}).encode(), {k: v for k, v in h.items() if v})
        return urllib.request.urlopen(r, timeout=10)

    def messages(self, r):
        data, out, at = r.read(), [], 0
        while at < len(data):
            size = int.from_bytes(data[at + 1:at + 5], "little")
            out.append((data[at], data[at + 5:at + 5 + size]))
            at += 5 + size
        return out

    def refused(self, code, *args, **kw):
        with self.assertRaises(urllib.error.HTTPError) as e:
            self.post(*args, **kw)
        e.exception.close()
        self.assertEqual(e.exception.code, code)

    def test_a_port_serves_one_program_only(self):
        with self.assertRaises(OSError):
            sw.Server(("127.0.0.1", self.server.server_port), sw.Handler).server_close()

    def test_many_files_at_once(self):
        def ask(at_once, answers):
            with socket.create_connection(("127.0.0.1", self.server.server_port), timeout=10) as s:
                at_once.wait()
                s.sendall(b"GET /model.js HTTP/1.0\r\nHost: localhost\r\n\r\n")
                answers.append(s.recv(12))

        answers = []
        for _ in range(20):
            at_once = threading.Barrier(24)
            threads = [threading.Thread(target=ask, args=(at_once, answers)) for _ in range(24)]
            for t in threads:
                t.start()
            for t in threads:
                t.join()
        self.assertEqual(answers, [b"HTTP/1.0 200"] * 480)
        self.assertGreaterEqual(sw.Server.request_queue_size, 64)

    def test_another_site_cannot_start_the_device(self):
        good = {"seconds": 1, "band": [10000, 20000], "use": {"sound": "sound"}}
        self.refused(403, "start", good, **{"X-Stethotherm": ""})
        self.refused(403, "start", good, Origin="http://evil.example")
        self.refused(403, "start", good, Host="evil.example")
        self.assertIsNone(self.live.thread)

    def test_bad_values_never_reach_the_device(self):
        for body in ({"seconds": 1, "band": [1000, 20000]}, {"seconds": 1, "band": [10000, 60000]}, {"seconds": 1, "band": [10000, 11000]},
                     {"seconds": 1, "band": [float("nan"), 20000]}, {"seconds": 999, "band": [10000, 20000]}, {"band": [10000, 20000]}, {"seconds": 1, "band": 5}):
            self.refused(409, "start", {"use": {"sound": "sound"}} | body)
        for use in ({}, [], None, {"sound": "firmware"}, {"sound": "heat"}, {"heat": "camera"}, {"camera": "mic1"}, {"camera": "camera"}, {"mics": ["camera"]}, {"mics": ["mic1", "mic1"]}, {"mics": "mic1"}):
            self.refused(409, "start", {"seconds": 1, "band": [10000, 20000], "use": use})
        self.refused(409, "band", {"band": [10000, 20000]})  # nothing is running
        self.assertIsNone(self.live.thread)

    def test_band_stop_and_saved_file(self):
        r = self.post("start", {"seconds": 20, "band": [10000, 20000], "use": {"sound": "sound"}})
        self.refused(409, "start", {"seconds": 1, "band": [10000, 20000], "use": {"sound": "sound"}})
        self.post("band", {"band": [20000, 35000]}).close()
        time.sleep(0.1)
        self.post("stop").close()
        kinds = self.messages(r)
        self.assertEqual((kinds[0][0], kinds[1][0], kinds[-1][0]), (sl.INFO, sl.SOUND, sl.END))
        self.assertNotIn("positions", json.loads(kinds[0][1]))
        self.assertEqual(self.source.bands, [(20000, 35000)])
        name = json.loads(kinds[-1][1])["name"]
        self.assertIn(name, sw.recordings(Path(self.dir.name)))

    def test_closing_the_page_stops_the_device(self):
        r = self.post("start", {"seconds": 20, "band": [10000, 20000], "use": {"sound": "sound"}})
        r.read(50)
        r.close()
        self.assertTrue(self.source.ended.wait(5))

    def test_heat_alone_and_with_sound(self):
        for parts, files in ((["heat"], ["info", "thermal"]), (["sound", "heat"], ["info", "sound", "thermal"])):
            kinds = self.messages(self.post("start", {"seconds": 0.5, "band": [10000, 20000], "use": {p: p for p in parts}}))
            name = json.loads(kinds[-1][1])["name"]
            found = sw.recordings(Path(self.dir.name))[name]
            self.assertEqual(sorted(found), files)
            info, heat = json.loads(found["info"].read_text()), [b for k, b in kinds if k == sl.HEAT]
            self.assertGreater(len(heat), 5)
            self.assertEqual((len(heat[0]), heat[0][-16:]), (8 + sl.RAW + 16, b"S" * 16))
            self.assertLessEqual(abs(found["thermal"].stat().st_size // sl.FRAME - len(info["heat_times"])), 2)
            self.assertEqual("sound_times" in info, "sound" in parts)
            self.live.thread.join(5)
            time.sleep(1)  # names have one second

    def test_any_camera_and_microphones(self):
        for use, files in (({"mics": ["mic1"], "camera": "camera"}, ["a1", "info", "video"]), ({"sound": "sound", "camera": "sound", "mics": ["mic2", "mic1"]}, ["a1", "a2", "info", "sound", "video"])):
            kinds = self.messages(self.post("start", {"seconds": 0.5, "band": [10000, 20000], "use": use}))
            first, last = json.loads(kinds[0][1]) if kinds[0][0] == sl.INFO else json.loads(next(b for k, b in kinds if k == sl.INFO)), json.loads(kinds[-1][1])
            self.assertNotIn("error", last)
            self.assertEqual([m["name"] for m in first["streams"]], [f"My {m}" for m in use["mics"]])
            found = sw.recordings(Path(self.dir.name))[last["name"]]
            self.assertEqual(sorted(found), files)
            info = json.loads(found["info"].read_text())
            self.assertEqual(info["recorded_with"]["camera"], "My sound" if "sound" in use else "My camera")
            self.assertTrue(all(0 < time.monotonic() - m["start"] < 9 for m in info["streams"]))
            with wave.open(str(found["a1"])) as w:
                self.assertEqual((w.getnchannels(), w.getframerate()), (1, sl.MIC_RATE))
                self.assertGreater(w.getnframes(), sl.MIC_RATE // 5)
            self.assertIn(sl.MIC, {k for k, _ in kinds})
            self.assertEqual(set(sl.pictures_in(found["video"].read_bytes())), set(sl.pictures_in(self.film.read_bytes())))
            self.assertGreater(sw.describe("x/y", found)["seconds"], 0)
            self.live.thread.join(5)
            time.sleep(1)  # names have one second

    def test_list_of_devices(self):
        text = """[dshow @ 01] "Front ® camera" (video)
[dshow @ 01]   Alternative name "@device_pnp_one"
[dshow @ 01] "UVC Camera" (video)
[dshow @ 01]   Alternative name "@device_pnp_two"
[dshow @ 01] "Both in one" (video, audio)
[dshow @ 01]   Alternative name "@device_pnp_three"
[dshow @ 01] "Odd" (none)
[dshow @ 01]   Alternative name "@device_pnp_four"
[dshow @ 01] "Microphone (USB)" (audio)
"""
        self.assertEqual([(d["id"], d["kind"], d["name"]) for d in sl.listed(text)], [("@device_pnp_one", "camera", "Front ® camera"), ("@device_pnp_two", "heat", "HIKMICRO Mini2 V2"),
                         ("@device_pnp_three", "camera", "Both in one"), ("@device_pnp_three", "mic", "Both in one"), ("Microphone (USB)", "mic", "Microphone (USB)")])

    def test_more_sound_and_video_for_a_recording(self):
        raw = Path(self.dir.name) / "day" / "raw"
        raw.mkdir(parents=True)
        (raw / "one.raw").write_bytes(bytes(sl.FRAME))
        (raw / "one.mkv").write_bytes(b"head" + self.film.read_bytes())
        wav, base = sl.PretendMic.source.read_bytes(), self.url.replace("live/", "")

        def send(path, data, code=200, **headers):
            q = urllib.request.Request(base + path, data, {"X-Stethotherm": "1"} | headers)
            try:
                with urllib.request.urlopen(q, timeout=10) as r:
                    self.assertEqual(r.status, code)
            except urllib.error.HTTPError as e:
                e.close()
                self.assertEqual(e.code, code, path)
        send("stream/day/one/a1.wav", wav)
        send("stream/day/one/v1.mjpeg", self.film.read_bytes())
        send("stream/day/one/a1.wav", wav, 409)  # never over another one
        send("stream/day/one/a2.wav", b"not a sound at all", 400)
        for path in ("stream/day/two/a1.wav", "stream/day/one/a1.exe", "stream/day/one/v1.wav", "stream/day/one/../a1.wav", "stream/day/one/a0.wav"):
            send(path, wav, 404)
        send("stream/day/one/a3.wav", wav, 403, Origin="http://evil.example")
        part = lambda: sorted(sw.recordings(Path(self.dir.name))["day/one"])
        self.assertEqual(part(), ["a1", "thermal", "v1", "video"])
        get = lambda path: urllib.request.urlopen(base + path, timeout=10).read()
        self.assertEqual((get("file/day/one/a1"), get("file/day/one/v1")), (wav, self.film.read_bytes()))
        with zipfile.ZipFile(io.BytesIO(get("pack/day/one"))) as z:
            self.assertEqual(len(z.namelist()), 4)
        gone, before = [], sw.throw_away
        self.addCleanup(setattr, sw, "throw_away", before)
        sw.throw_away = lambda f: (gone.append(f.name), f.unlink())
        for name in ("a1", "video"):
            send(f"remove/day/one/{name}", b"{}")
        for name, code in (("thermal", 404), ("info", 404), ("a1", 404), ("../one", 404)):
            send(f"remove/day/one/{name}", b"{}", code)
        self.assertEqual((gone, part()), (["one.a1.wav", "one.mkv"], ["thermal", "v1"]))
        self.assertEqual([p.name for p in raw.glob("*.part")], [])

    def test_what_you_add_lies_beside_the_recording(self):
        raw = Path(self.dir.name) / "day" / "raw"
        raw.mkdir(parents=True)
        (raw / "one.raw").write_bytes(bytes(sl.FRAME))
        self.url = self.url.replace("live/", "session/")
        read = lambda: json.loads(urllib.request.urlopen(self.url + "day/one", timeout=10).read())
        self.assertEqual(read(), {})
        self.post("day/one", {"notes": [{"t": 1, "text": "\u00e6"}]}).close()
        self.assertEqual(read()["notes"][0]["text"], "\u00e6")
        self.assertEqual(sorted(p.name for p in raw.iterdir()), ["one.raw", "one.stetho.json"])
        self.assertEqual(list(sw.recordings(Path(self.dir.name))), ["day/one"])
        self.refused(403, "day/one", {}, **{"X-Stethotherm": ""})
        for name in ("day/two", "../day/one", "day/one.stetho"):
            self.refused(404, name, {"a": 1})
        self.refused(409, "day/one", [1])
        for _ in range(10):  # the reason arrives, also when much was sent
            self.refused(413, "day/one", {"a": "x" * 3_000_000})
            self.refused(403, "day/one", {"a": "x" * 3_000_000}, Origin="http://evil.example")

    def test_one_damaged_file_does_not_hide_the_others(self):
        raw = Path(self.dir.name) / "day" / "raw"
        raw.mkdir(parents=True)
        (raw / "good.raw").write_bytes(bytes(sl.FRAME))
        (raw / "both.bin").write_bytes(b"x")
        (raw / "both.json").write_text('{"sample_rate": 200000}')
        for name, text in (("cut", '{"sample_rate": 2'), ("odd", "[1]"), ("empty", "")):  # as after a power cut
            (raw / f"{name}.bin").write_bytes(b"x")
            (raw / f"{name}.json").write_text(text)
        (raw / "cut.raw").write_bytes(bytes(sl.FRAME))
        (raw / "folder.json").mkdir()
        found = sw.recordings(Path(self.dir.name))
        self.assertEqual({n: sorted(f) for n, f in found.items()}, {"day/good": ["thermal"], "day/both": ["info", "sound"], "day/cut": ["thermal"]})

    def test_no_other_site_can_frame_the_app_or_embed_its_pictures(self):
        for path in ("/", "/api/recordings"):
            with urllib.request.urlopen(self.url.replace("/api/live/", path), timeout=10) as r:
                self.assertEqual((r.headers["Content-Security-Policy"], r.headers["Cross-Origin-Resource-Policy"]), ("frame-ancestors 'none'", "same-origin"))

    def test_film_is_read_without_other_programs(self):
        one, two = b"\xff\xd8\xff\xe0abc\xff\xd9", b"\xff\xd8\xff\xe0d\xff\xd9"
        self.assertEqual(sl.pictures_in(b"\x1aE\xdf\xa3" + one + b"\0\xa3" + two + one[:6]), [one, two])
        raw = Path(self.dir.name) / "day" / "raw"
        raw.mkdir(parents=True)
        for name, data in (("one.bin", b"x"), ("one.json", b'{"sample_rate": 1}'), ("one.mkv", b"head" + one + b"gap" + two)):
            (raw / name).write_bytes(data)
        get = lambda path: urllib.request.urlopen(self.url.replace("live/", path), timeout=10).read()
        self.assertEqual(get("file/day/one/video"), one + two)
        self.assertEqual(get("picture/day/one"), two)
        (raw / "one.stetho.json").write_text("{}")
        with zipfile.ZipFile(io.BytesIO(get("pack/day/one"))) as z:  # one file for a phone, in the same folders
            self.assertEqual(sorted(z.namelist()), ["day/raw/one.bin", "day/raw/one.json", "day/raw/one.mkv", "day/raw/one.stetho.json"])
            self.assertEqual(z.read("day/raw/one.mkv"), b"head" + one + b"gap" + two)
        with self.assertRaises(urllib.error.HTTPError) as e:
            get("pack/day/two")
        e.exception.close()
        self.assertEqual(e.exception.code, 404)

    def test_jpeg_split(self):
        one, buf, out = b"\xff\xd8\xff\xe0abc\xff\xd9", bytearray(), []
        for b in one + b"\0" + one + one[:5]:
            buf.append(b)
            out += sl.split_jpegs(buf)
        self.assertEqual((out, bytes(buf)), ([one, one], one[:5]))


if __name__ == "__main__":
    unittest.main()
