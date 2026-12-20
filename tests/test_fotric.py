"""Offline tests with made-up packets and a fake FTDI driver. They check our code against the spec, not the device."""
import ctypes as ct
import itertools
import struct
import sys
import unittest
import unittest.mock
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import fotric_beam as fb  # noqa: E402
import fotric_capture as fc  # noqa: E402
import fotric_decode as fd  # noqa: E402

SERIAL = b"SECRET123".ljust(128, b"\0")


def reply(cmd, data=b""):
    return b"KG\x15\0" + bytes([cmd]) + struct.pack("<H", len(data)) + data


def sound(seq, a=0, b=0):
    return b"KG\x11" + bytes([seq]) + struct.pack("<II", a, b) * 200


def part(seq, n, values):
    return b"KG\x15\0\xa0" + bytes([seq, n]) + np.asarray(values, "<f4").tobytes()


def hello(a=1, b=3, c=0):
    return SERIAL + struct.pack("<3H", a, b, c) + bytes(4) + struct.pack("<fi", 96000.0, 25)


def coeff(mics=64):
    return bytes(12) + struct.pack("<5f", 1.5, 0, 0, 60, 40) + bytes(5) + struct.pack("<H", mics)


def live_window():
    """The old window needs Tk and Pillow, which not every Python has. Nothing else does."""
    try:
        import fotric_live
    except ModuleNotFoundError as e:
        if e.name not in ("tkinter", "_tkinter", "PIL"):
            raise
        raise unittest.SkipTest(f"{e.name} is not installed") from None
    return fotric_live


class Decode(unittest.TestCase):
    def test_every_split_gives_the_same_packets(self):
        raw = b"xK" + reply(0x83) + b"\0" + sound(0) + b"\0" + b"KG\x02\0\0" + part(1, 0, range(384))
        whole = [(p.type, p.cmd, p.data) for p in fd.packets(raw)[0]]
        self.assertEqual([w[0] for w in whole], [0x15, 0x11, 2, 0x15])
        for cut in range(len(raw)):
            first, used, _ = fd.packets(raw[:cut])
            rest, _, _ = fd.packets(raw[used:])
            self.assertEqual([(p.type, p.cmd, p.data) for p in first + rest], whole, cut)

    def test_sign_extension(self):
        raw = struct.pack("<II", 0x3FFFF, 0x3FFFFFF) + struct.pack("<II", 0x1FFFF, 0x1FFFFFF)
        self.assertEqual(fd.audio(raw, False).tolist(), [[-1, -1], [131071, 33554431]])
        self.assertEqual(fd.audio(raw, True)[0].tolist(), [-1, 0x3FFFFFF])

    def test_map_gap_and_missing_part(self):
        raw = (sound(255) + part(7, 0, range(384)) + sound(0) + part(8, 1, range(384, 768))
               + sound(2) + part(9, 0, range(384)) + part(11, 1, range(384)))
        d = fd.decode(raw, False)
        self.assertEqual((d.maps.shape, d.map_seq, d.audio_gaps, d.bad_maps), ((1, 24, 32), [7], 1, 1))
        self.assertEqual((d.maps[0, 1, 0], d.maps[0, 0, 1]), (1, 24))

    def test_impossible_values_become_nan(self):
        v = np.full(384, 0.04)
        bad = v.copy()
        bad[[3, 9, 20, 30]] = -1e-5, 1e32, 1136, np.nan
        d = fd.decode(part(0, 0, bad) + part(1, 1, v), False)
        self.assertEqual((d.bad_values, np.argwhere(np.isnan(d.maps[0].T.ravel())).ravel().tolist()), (4, [3, 9, 20, 30]))

    def test_a_missing_driver_is_told_in_plain_words(self):
        def missing(name):
            raise FileNotFoundError(name)
        with unittest.mock.patch.object(fc.ct, "WinDLL", missing, create=True), self.assertRaisesRegex(RuntimeError, "D2XX driver"):
            fc.Link()

    def test_picture_is_dark_without_a_clear_source(self):
        fl = live_window()
        m = np.full((24, 32), 0.04)
        self.assertEqual(fl.picture(m).getpixel((700, 100)), (0, 0, 0))
        m[20, 26] = 4
        self.assertGreater(fl.picture(m).getpixel((662, 512))[0], 150)  # blended at 75 %

    def test_overlay_keeps_the_camera_picture_away_from_the_source(self):
        fl = live_window()
        from PIL import Image
        back, m = Image.new("RGB", (640, 480), (10, 20, 200)), np.full((24, 32), 0.01)
        m[20, 26] = 4
        im = fl.picture(m, back)
        self.assertEqual(im.getpixel((100, 300)), (10, 20, 200))
        self.assertGreater(im.getpixel((662, 512))[0], 150)

    def test_live_pieces_lose_no_map(self):
        fl = live_window()
        raw = b"".join(part(2 * i, 0, [i + 1] * 384) + b"\0" + sound(i) + b"\0" + part(2 * i + 1, 1, [i + 1] * 384) + b"\0" for i in range(5))
        for step in (100, 1543, 5000, len(raw)):
            m = fl.Maps()
            for i in range(0, len(raw), step):
                m.feed(raw[i:i + step])
            self.assertEqual([int(x[0, 0]) for x in m.last], [1, 2, 3, 4, 5], step)
            self.assertEqual(len(m.audio), 1000, step)

    def test_spectrum_finds_a_tone(self):
        fl = live_window()
        x = (1000 * np.sin(2 * np.pi * 30000 / 200000 * np.arange(40000))).astype("i4")
        self.assertAlmostEqual(np.argmax(fl.spectrum_db(x)) * 200000 / 4096, 30000, delta=50)
        self.assertEqual(fl.spectrum_picture(np.zeros((0, 2), "i4"), (10000, 45000)).size, fl.PLOT)

    def test_info(self):
        h = fd.hello(hello())
        self.assertEqual((h["sample_rate"], h["map_rate"], h["new_audio"]), (96000.0, 25, False))
        self.assertTrue(fd.hello(hello(1, 4))["new_audio"])
        self.assertNotIn("SECRET", repr(h))
        self.assertEqual(fd.coefficients(coeff(), (1, 3, 0))["mics"], 64)


coeff_160 = coeff(160)


class FakeDll:
    def __init__(self, silent=()):
        self.sent, self.names, self.queue, self.silent, self.bulk = [], [], b"", silent, b""

    def __getattr__(self, name):
        if name not in fc.ALLOWED:
            raise AssertionError(f"touched {name}")

        def fn(*args):
            self.names.append(name)
            if name == "FT_Write" and ct.string_at(args[1], args[2].value)[:3] != b"KG\x05":
                data = ct.string_at(args[1], args[2].value)
                args[3]._obj.value = len(data)
                self.bulk += data
                if len(self.bulk) == 3 + 122880:
                    self.queue += b"KG\x02\0\0\0"
                if len(self.bulk) == 3 + 122880 + 432:
                    self.queue += b"KG\x01\0\0\0" + sound(2)
                return 0
            if name == "FT_Write":
                frame = ct.string_at(args[1], args[2].value)
                self.sent.append(frame)
                args[3]._obj.value = len(frame)
                code = frame[7]
                if code not in self.silent:
                    data = {0x81: hello(), 0x86: coeff(), 0x88: struct.pack("<32f", *range(32))}.get(code, b"")
                    self.queue += reply(code, data)
                    if code == 0x83:
                        self.queue += sound(0) + reply(0x81, hello()) + sound(1)
            if name == "FT_Read":
                ct.memmove(args[1], self.queue, len(self.queue))
                args[3]._obj.value, self.queue = len(self.queue), b""
            return 0
        return fn


def link(dll):
    c = itertools.count()
    return fc.Link(dll, clock=lambda: next(c) * 0.05)


class Beam(unittest.TestCase):
    def test_table_layout_and_steering(self):
        rng = np.random.default_rng(1)
        pos = rng.uniform(-35, 35, (162, 2))
        d = fb.delays(pos, (63, 50), (0, 0), 200000)
        t = np.frombuffer(fb.table(d), np.uint8)
        self.assertEqual(len(t), 160 * 32 * 24)
        self.assertEqual(t[((3 * 32 + 5) * 24 + 7) * 2 + 1], d[7, 5, 7])
        # A plane wave from grid point (20, 9): applying that point's delays must line the microphones up best.
        fs, p = 200000, pos[:160] / 1000 * (1, -1)
        g = np.array([np.linspace(-1, 1, 32)[20] * np.tan(np.radians(31.5)), np.linspace(-1, 1, 24)[9] * np.tan(np.radians(25))])
        lead = p @ (g / np.sqrt(g @ g + 1)) / fb.SPEED
        power = abs(np.exp(2j * np.pi * 20000 * (lead[:, None, None] - d / fs)).sum(0))
        self.assertEqual(np.unravel_index(power.argmax(), power.shape), (20, 9))

    def test_filter(self):
        h = fb.band_filter(10000, 40000, 200000)
        gain = lambda f: abs(np.sum(h * np.exp(-2j * np.pi * f / 200000 * np.arange(143))))
        self.assertAlmostEqual(gain(25000), 1, 2)
        self.assertLess(max(gain(4000), gain(50000)), 0.01)
        b = np.frombuffer(fb.filter_bytes(h), np.uint8).reshape(-1, 3).astype(int)
        v = b @ (1, 256, 65536)
        np.testing.assert_allclose(np.where(v >= 2**17, v - 2**18, v) / 2**17, h, atol=1e-5)


class Capture(unittest.TestCase):
    def test_early_stop_still_stops_the_device(self):
        dll, told = FakeDll(), []
        with unittest.mock.patch.dict(globals(), {"coeff": lambda: coeff_160}):
            info, _ = fc.capture(link(dll), 1000, (10000, 40000), on_info=told.append, stop=lambda: len(dll.sent) > 3)
        self.assertEqual((dll.sent[-1], info["final_stop_ack"]), (fc.STOP, True))
        self.assertTrue(told[0]["filter_ack"])

    def test_beam_data_goes_out_after_start(self):
        dll = FakeDll()
        with unittest.mock.patch.dict(globals(), {"coeff": lambda: coeff_160}):
            info, raw = fc.capture(link(dll), 0.3, (10000, 40000))
        self.assertTrue(info["table_ack"] and info["filter_ack"])
        self.assertEqual((dll.bulk[:3], dll.bulk[122883:122886]), (b"KG\x02", b"KG\x01"))
        self.assertEqual(dll.sent[-1], fc.STOP)
        self.assertEqual(len(fd.decode(raw, False).audio), 200)

    def test_band_can_change_while_recording(self):
        dll, wishes = FakeDll(), iter([None, (20000.0, 35000.0)])
        with unittest.mock.patch.dict(globals(), {"coeff": lambda: coeff_160}):
            info, _ = fc.capture(link(dll), 0.5, (10000, 45000), None, lambda: next(wishes, None))
        self.assertEqual([c[1:] for c in info["band_changes"]], [[20000.0, 35000.0]])
        self.assertEqual(dll.bulk[-432:], b"KG\x01" + fb.filter_bytes(fb.band_filter(20000, 35000, 96000)))
        self.assertEqual(dll.sent[-1], fc.STOP)

    def test_wrong_bulk_size_is_refused(self):
        dll = FakeDll()
        for f in (link(dll).set_filter, link(dll).set_table):
            with self.assertRaises(ValueError):
                f(b"123")
        self.assertEqual(dll.bulk, b"")

    def test_order_and_result(self):
        dll = FakeDll()
        info, raw = fc.capture(link(dll), 0.3)
        self.assertEqual([f[7] for f in dll.sent], [0x84, 0x81, 0x86, 0x88, 0x88, 0x88, 0x88, 0x83, 0x84])
        self.assertEqual(len(info["positions"]), 64)
        self.assertEqual(len(fd.decode(raw, False).audio), 400)
        self.assertEqual(dll.names[-1], "FT_Close")
        self.assertNotIn(b"SECRET", raw)
        self.assertNotIn("SECRET", repr(info))

    def test_no_hello_means_no_start(self):
        dll = FakeDll(silent=(0x81,))
        with self.assertRaises(RuntimeError):
            fc.capture(link(dll), 0.3)
        self.assertNotIn(fc.START, dll.sent)
        self.assertEqual((dll.sent[-1], dll.names[-1]), (fc.STOP, "FT_Close"))

    def test_only_listed_commands_can_be_sent(self):
        self.assertEqual({f[7] for f in fc.COMMANDS}, {0x81, 0x83, 0x84, 0x86, 0x88})
        dll = FakeDll()
        for code in (*range(0x90, 0x98), 0x82, 0x87, 0x8A):
            with self.assertRaises(ValueError):
                link(dll).send(fc._cmd(code))
        self.assertEqual(dll.sent, [])
        self.assertFalse([n for n in fc.ALLOWED if "EE" in n or "Program" in n or "Erase" in n])

    def test_cut_serial_is_blanked(self):
        self.assertNotIn(b"SEC", fc.redact(reply(0x81, hello())[:12]))


if __name__ == "__main__":
    unittest.main()
