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
            on_data(b"KG\x11" + bytes(1601))  # an empty packet of sound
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

    def recorded(self, use, seconds=0.5, band=(10000, 20000)):
        """Show, then record: all that the page gets."""
        r = self.post("start", {"band": band, "use": use})
        self.post("record", {"seconds": seconds}).close()
        return self.messages(r)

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
        good = {"band": [10000, 20000], "use": {"sound": "sound"}}
        self.refused(403, "start", good, **{"X-Stethotherm": ""})
        self.refused(403, "start", good, Origin="http://evil.example")
        self.refused(403, "start", good, Host="evil.example")
        self.assertIsNone(self.live.thread)

    def test_bad_values_never_reach_the_device(self):
        for body in ({"band": [1000, 20000]}, {"band": [10000, 60000]}, {"band": [10000, 11000]}, {"band": [float("nan"), 20000]}, {}, {"band": 5}):
            self.refused(409, "start", {"use": {"sound": "sound"}} | body)
        for use in ({}, [], None, {"sound": "firmware"}, {"sound": "heat"}, {"heat": "camera"}, {"camera": "mic1"}, {"mics": ["camera"]}, {"mics": ["mic1", "mic1"]}, {"mics": "mic1"}):
            self.refused(409, "start", {"band": [10000, 20000], "use": use})
        self.refused(409, "band", {"band": [10000, 20000]})  # nothing is running
        self.refused(409, "record", {"seconds": 5})
        self.assertIsNone(self.live.thread)

    def test_the_seconds_before_record_come_first(self):
        for bad in ({"past": 61, "watching": False}, {"past": -1, "watching": False}, {"past": "x", "watching": False}, {}):
            self.refused(409, "prepare", bad)
        for past, least, most in ((1, 1.2, 2.1), (0, 0.3, 0.9)):  # opened for 2 s, recorded for half a second
            self.post("prepare", {"past": past, "watching": False}).close()
            r = self.post("start", {"band": [10000, 20000], "use": {"sound": "sound", "heat": "heat", "camera": "camera", "mics": ["mic1"]}})
            time.sleep(2)
            self.post("record", {"seconds": 0.5}).close()
            end = json.loads(self.messages(r)[-1][1])
            file = Path(self.dir.name) / "live" / "raw" / end["name"].split("/")[1]
            info = json.loads(file.with_suffix(".json").read_text())
            heat, film = info["heat_times"], info["camera_times"]
            for t in (heat, film, [t for t, _ in info["sound_times"]]):
                self.assertTrue(least < t[-1] - t[0] < most, (past, t[-1] - t[0]))
                self.assertLess(max(b - a for a, b in zip(t, t[1:])), 0.3)  # no hole where Record was pressed
            self.assertEqual(file.with_suffix(".raw").stat().st_size, len(heat) * sl.FRAME)
            self.assertEqual(file.with_suffix(".bin").stat().st_size, sum(n for _, n in info["sound_times"]))
            with wave.open(f"{file}.a1.wav") as w:
                self.assertTrue(least < w.getnframes() / sl.MIC_RATE < most)
            self.assertTrue(0.8 < info["before"] < 1.2 if past else "before" not in info, info.get("before"))
            self.assertLess(abs(info["streams"][0]["start"] - heat[0]), 0.4)
            time.sleep(1.1)  # the next one gets another name

    def test_nothing_waits_in_memory_unless_asked(self):
        s = sl.PretendHeat(lambda *a: None, {})
        s.first.wait(5)
        time.sleep(0.3)
        self.assertLessEqual(len(s.waiting), 0)
        s.past = 0.4
        time.sleep(1)
        self.assertTrue(5 <= len(s.waiting) <= 13, len(s.waiting))
        s.close()

    def test_band_stop_and_saved_file(self):
        r = self.post("start", {"band": [10000, 20000], "use": {"sound": "sound"}})
        self.refused(409, "start", {"band": [10000, 20000], "use": {"sound": "sound"}})
        self.refused(409, "record", {"seconds": 999})
        self.post("band", {"band": [20000, 35000]}).close()
        self.post("record", {"seconds": 20}).close()
        self.refused(409, "record", {"seconds": 20})
        time.sleep(0.1)
        self.post("stop").close()
        kinds = self.messages(r)
        self.assertEqual((kinds[0][0], kinds[1][0], kinds[-1][0]), (sl.INFO, sl.SOUND, sl.END))
        self.assertEqual([json.loads(b)["recording"] for k, b in kinds if k == sl.INFO], [False, True])
        self.assertNotIn("positions", json.loads(kinds[0][1]))
        self.assertEqual(self.source.bands, [(20000, 35000)])
        name = json.loads(kinds[-1][1])["name"]
        self.assertIn(name, sw.recordings(Path(self.dir.name)))

    def test_closing_the_page_stops_the_device(self):
        r = self.post("start", {"band": [10000, 20000], "use": {"sound": "sound"}})
        r.read(50)
        r.close()
        self.assertTrue(self.source.ended.wait(5))

    def test_heat_alone_and_with_sound(self):
        for parts, files in ((["heat"], ["info", "thermal"]), (["sound", "heat"], ["info", "sound", "thermal"])):
            kinds = self.recorded({p: p for p in parts})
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
            kinds = self.recorded(use)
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

    def test_nothing_is_kept_before_record(self):
        r = self.post("start", {"band": [10000, 20000], "use": {"heat": "heat", "camera": "camera", "mics": ["mic1"]}})
        time.sleep(1)
        self.assertEqual([p for p in Path(self.dir.name).rglob("*") if "live" in p.parts], [])
        self.post("stop").close()
        kinds = self.messages(r)
        self.assertEqual(json.loads(kinds[-1][1]), {})
        self.assertLessEqual({sl.INFO, sl.HEAT, sl.PICTURE, sl.MIC}, {k for k, _ in kinds})
        self.assertEqual(sw.recordings(Path(self.dir.name)), {})

    def test_one_source_is_enough(self):
        for use, files in (({"camera": "camera"}, ["info", "video"]), ({"mics": ["mic2"]}, ["a1", "info"])):
            r = self.post("start", {"band": [10000, 20000], "use": use})
            time.sleep(0.7)
            self.post("record", {"seconds": 0.5}).close()
            last = json.loads(self.messages(r)[-1][1])
            found = sw.recordings(Path(self.dir.name))[last["name"]]
            self.assertEqual(sorted(found), files)
            info, listed = json.loads(found["info"].read_text()), sw.describe("x/y", found)
            self.assertTrue(0.4 < listed["seconds"] < 1, listed)  # not what was shown before
            if "camera" in use:
                self.assertEqual(len(info["camera_times"]), len(sl.pictures_in(found["video"].read_bytes())))
                with self.assertRaises(ValueError):
                    sw.Handler.remove(type("H", (), {"folder": Path(self.dir.name)}), last["name"] + "/video")
            self.live.thread.join(5)
            time.sleep(1)  # names have one second

    def test_a_source_that_stops(self):
        for recording in (False, True):
            r = self.post("start", {"band": [10000, 20000], "use": {"mics": ["mic1"]}})
            time.sleep(0.2)
            if recording:
                self.post("record", {"seconds": 20}).close()
                time.sleep(0.4)
            next(t for t in threading.enumerate() if getattr(getattr(t, "_target", None), "__self__", None).__class__ is sl.PretendMic)._target.__self__.halt.set()
            last = json.loads(self.messages(r)[-1][1])
            self.assertIn("name" if recording else "error", last)
            self.live.thread.join(5)

    def test_one_that_does_not_work_is_named_and_the_others_go_on(self):
        class Silent(sl.PretendMic):
            def _run(self):
                pass
        was, self.live.mic = self.live.mic, Silent
        try:
            r = self.post("start", {"band": [10000, 20000], "use": {"camera": "camera", "mics": ["mic1"]}})
            time.sleep(1)
            self.post("record", {"seconds": 0.5}).close()
            kinds = self.messages(r)
        finally:
            self.live.mic = was
        first, last = json.loads(next(b for k, b in kinds if k == sl.INFO)), json.loads(kinds[-1][1])
        self.assertIn("My mic1", first["missing"])
        self.assertEqual(first["busy"], "mic")
        self.assertEqual((first["parts"], first["streams"]), (["camera"], []))
        self.assertEqual(sorted(sw.recordings(Path(self.dir.name))[last["name"]]), ["info", "video"])
        self.live.thread.join(5)

    def test_the_only_one_that_gives_nothing_is_called_busy(self):
        class Silent(sl.PretendMic):
            def _run(self):
                pass
        was, self.live.mic = self.live.mic, Silent
        try:
            last = json.loads(self.messages(self.post("start", {"band": [10000, 20000], "use": {"mics": ["mic1"]}}))[-1][1])
        finally:
            self.live.mic = was
        self.assertEqual(last["busy"], "mic")
        self.assertIn("another program", last["error"])
        self.live.thread.join(5)

    def test_sound_begins_with_a_whole_packet(self):
        packet = b"KG\x11\x00" + b"KG\x11a" * 400
        f = sl.SoundFile()
        whole = (packet + b"\0") * 6
        for i, at in enumerate(range(700, len(whole), 333)):
            f.take(whole[at:at + 333], float(i))
        self.assertEqual(bytes(f.raw), whole[1605:])
        self.assertEqual(sum(n for _, n in f.times), len(f.raw))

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
        mac = """[AVFoundation indev @ 0x7f] AVFoundation video devices:
[AVFoundation indev @ 0x7f] [0] FaceTime HD Camera
[AVFoundation indev @ 0x7f] [1] UVC Camera
[AVFoundation indev @ 0x7f] [2] Capture screen 0
[AVFoundation indev @ 0x7f] AVFoundation audio devices:
[AVFoundation indev @ 0x7f] [0] MacBook Pro Microphone
: Input/output error
"""
        self.assertEqual([(d["id"], d["kind"], d["name"]) for d in sl.listed(mac)], [("FaceTime HD Camera", "camera", "FaceTime HD Camera"), ("UVC Camera", "heat", "HIKMICRO Mini2 V2"),
                         ("MacBook Pro Microphone", "mic", "MacBook Pro Microphone")])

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
                self.assertEqual((r.headers["Content-Security-Policy"], r.headers["Cross-Origin-Resource-Policy"]), ("frame-ancestors 'self'", "same-origin"))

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


class Glimpse(unittest.TestCase):
    """What the list shows of a recording without a camera."""
    def test_a_piece_from_the_middle(self):
        with tempfile.TemporaryDirectory() as d:
            raw = Path(d, "one", "raw")
            raw.mkdir(parents=True)
            frames = [bytes([i]) * sw.THERMAL_FRAME for i in range(5)]
            (raw / "warm.raw").write_bytes(b"".join(frames))
            (raw / "mic.a1.wav").write_bytes(b"RIFF" + bytes(40) + bytes(range(1, 101)))  # far shorter than the pieces
            (raw / "mic.json").write_text("{}")
            (raw / "array.bin").write_bytes(b"\7" * 500_000)
            (raw / "array.json").write_text('{"sample_rate": 200000}')
            found = sw.recordings(Path(d))
            self.assertEqual(sw.glimpse(found["one/warm"]), (b"\2" * 98304, "application/x-heat"))
            self.assertEqual(sw.glimpse(found["one/array"]), (b"\7" * 300_000, "application/x-map"))
            piece, kind = sw.glimpse(found["one/mic"])
            self.assertEqual((len(piece), kind), (44 * 1024, "application/x-wave"))
            self.assertEqual(piece[:100], bytes(range(1, 101)))


if __name__ == "__main__":
    unittest.main()
