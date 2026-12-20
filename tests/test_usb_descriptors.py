"""Offline tests with hand-built descriptors. No hardware needed: python -m unittest discover tests"""
import struct
import sys
import unittest
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import usb_descriptors as u  # noqa: E402

YUY2 = b"YUY2" + bytes.fromhex("0000100080000 0aa00389b71".replace(" ", ""))
XU = uuid.UUID("a29e7641-de04-47e3-8b2b-f4341aff003b")


def desc(kind, *body):
    b = b"".join(x if isinstance(x, bytes) else bytes([x]) for x in body)
    return bytes([len(b) + 2, kind]) + b


def itf(num, alt, cls, sub, proto=0, eps=0):
    return desc(4, num, alt, eps, cls, sub, proto, 0)


def config(*parts):
    body = b"".join(parts)
    return struct.pack("<BBHBBBBB", 9, 2, 9 + len(body), 2, 1, 0, 0x80, 250) + body


class ParseConfig(unittest.TestCase):
    def test_video_frame_format_and_extension_unit(self):
        frame = desc(0x24, 5, 1, 0, struct.pack("<HHIIII", 256, 344, 0, 0, 176128, 400000), 1, struct.pack("<I", 400000))
        c = u.parse_config(config(
            itf(0, 0, 0x0E, 1), desc(0x24, 6, 10, XU.bytes_le, 5, 1, 1, 1, 0x1F, 0),
            itf(1, 0, 0x0E, 2, eps=1), desc(0x24, 4, 1, 1, YUY2, 16, 1, 0, 0, 0, 0), frame,
            desc(5, 0x81, 2, struct.pack("<H", 512), 0)))
        self.assertEqual(c["warnings"], [])
        xu = c["interfaces"][0]["details"][0]
        self.assertEqual((xu["id"], xu["guid"], xu["controls_bitmap"]), (10, str(XU), "1f"))
        fmt, frm = c["interfaces"][1]["details"]
        self.assertTrue(fmt["format"].startswith("YUY2"))
        self.assertEqual((frm["width"], frm["height"], frm["max_frame_bytes"], frm["fps"]), (256, 344, 176128, [25.0]))
        self.assertEqual(c["interfaces"][1]["endpoints"][0]["transfer"], "bulk")

    def test_multichannel_uac2_and_vendor_pair(self):
        c = u.parse_config(config(
            itf(0, 1, 1, 2, 0x20, 1), desc(0x24, 1, 1, 0, 1, bytes(4), 16, bytes(5)), desc(0x24, 2, 1, 4, 24),
            desc(5, 0x82, 5, struct.pack("<H", (2 << 11) | 1024), 1),
            itf(2, 0, 0xFF, 0x50), itf(3, 0, 0xFF, 0x51)))
        self.assertEqual(c["interfaces"][0]["details"][0]["channels"], 16)
        ep = c["interfaces"][0]["endpoints"][0]
        self.assertEqual((ep["transfer"], ep["max_packet"], ep["packets_per_microframe"]), ("isochronous", 1024, 3))
        self.assertEqual([i["class_code"] for i in c["interfaces"][1:]], ["ff/50/00", "ff/51/00"])

    def test_uac1_rates(self):
        c = u.parse_config(config(itf(0, 1, 1, 2), desc(0x24, 2, 1, 2, 2, 16, 1, (48000).to_bytes(3, "little"))))
        self.assertEqual(c["interfaces"][0]["details"][0],
                         {"kind": "uac1-format", "channels": 2, "bits": 16, "rates_hz": [48000]})

    def test_broken_input_warns_and_does_not_crash(self):
        self.assertTrue(u.parse_config(config(itf(0, 0, 0x0E, 1), b"\x00\x24"))["warnings"])
        self.assertTrue(u.parse_config(config(itf(0, 0, 0x0E, 2), desc(0x24, 5, 1)))["warnings"])


if __name__ == "__main__":
    unittest.main()
