"""Offline decoder for the Fotric TD2 Geek sound channel. Written from our own notes on its data.

    python tools/fotric_decode.py RAWFILE [--new-audio]
"""
from __future__ import annotations

import argparse
import struct
import sys
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

MAGIC = b"KG"
AUDIO, REPLY, MAP = 0x11, 0x15, 0xA0
SERIAL_LEN, GRID = 128, (32, 24)


@dataclass
class Packet:
    offset: int
    type: int
    cmd: int | None
    seq: int | None
    part: int | None
    data: bytes


def packets(buf: bytes) -> tuple[list[Packet], int, int]:
    """Return (packets, bytes used, bytes skipped). Feed the unused tail again together with new data."""
    out, pos, skipped = [], 0, 0
    while True:
        at = buf.find(MAGIC, pos)
        if at < 0:
            end = len(buf) - (1 if buf.endswith(MAGIC[:1]) else 0)
            return out, max(end, pos), skipped + max(end - pos, 0)
        skipped += at - pos
        pos = at
        if len(buf) < pos + 7 and not (len(buf) >= pos + 5 and buf[pos + 2] in (1, 2)):
            return out, pos, skipped
        kind, cmd, seq, part = buf[pos + 2], None, None, None
        if kind in (1, 2):
            head, size = 4, 1
        elif kind == AUDIO:
            head, size, seq = 4, 1600, buf[pos + 3]
        elif kind == REPLY:
            head, cmd = 7, buf[pos + 4]
            if cmd == MAP:
                size, seq, part = 1536, buf[pos + 5], buf[pos + 6]
            else:
                size = struct.unpack_from("<H", buf, pos + 5)[0]
        else:
            pos, skipped = pos + 1, skipped + 1
            continue
        if len(buf) < pos + head + size:
            return out, pos, skipped
        out.append(Packet(pos, kind, cmd, seq, part, bytes(buf[pos + head:pos + head + size])))
        pos += head + size
        if buf[pos:pos + 1] == b"\0":  # the device adds one zero byte after each packet
            pos += 1


def hello(data: bytes) -> dict:
    """Decode the hello reply. The serial number is left out on purpose."""
    a, b, c = struct.unpack_from("<3H", data, SERIAL_LEN)
    fs, fps = struct.unpack_from("<fi", data, 138)
    return {"version": [a, b, c], "build": [data[136], data[137]], "sample_rate": fs, "map_rate": fps,
            "new_audio": (a, b) > (1, 3)}


def coefficients(data: bytes, version) -> dict:
    v = struct.unpack_from("<5f" if tuple(version) >= (1, 2, 5) else ">5f", data, 12)
    return {"level_correction": v[0], "shift": v[1:3], "angle": v[3:5], "mics": int.from_bytes(data[37:39], "little")}


def positions(data: bytes) -> np.ndarray:
    return np.frombuffer(data[:len(data) // 8 * 8], "<f4").reshape(-1, 2)


def audio(data: bytes, new_audio: bool) -> np.ndarray:
    """Return int32 samples, shape (200, 2)."""
    w = np.frombuffer(data, "<i4").reshape(-1, 2).copy()
    w[:, 0] = w[:, 0] << 14 >> 14
    if not new_audio:
        w[:, 1] = w[:, 1] << 6 >> 6
    return w


def clean(m: np.ndarray) -> np.ndarray:
    """Replace impossible values with NaN: not positive, or more than 40 dB above the middle value of the map."""
    good = np.isfinite(m) & (m > 0)
    if good.any():
        good &= m <= 1e4 * np.median(m[good])
    return np.where(good, m, np.nan).astype("f4")


@dataclass
class Decoded:
    audio: np.ndarray
    maps: np.ndarray  # (frames, 24 rows, 32 columns), relative power, NaN where invalid; same orientation as the camera picture
    map_seq: list[int] = field(default_factory=list)
    audio_gaps: int = 0
    bad_maps: int = 0
    bad_values: int = 0
    skipped: int = 0


def decode(raw: bytes, new_audio: bool) -> Decoded:
    pk, _, skipped = packets(raw)
    sound, maps, seqs, gaps, bad, last, first = [], [], [], 0, 0, None, None
    for p in pk:
        if p.type == AUDIO:
            gaps += last is not None and p.seq != (last + 1) % 256
            last = p.seq
            sound.append(audio(p.data, new_audio))
        elif p.cmd == MAP:
            if p.part == 0:
                bad += first is not None
                first = p
            elif p.part == 1 and first is not None and p.seq == (first.seq + 1) % 256:
                maps.append(clean(np.frombuffer(first.data + p.data, "<f4").reshape(GRID).T))
                seqs.append(first.seq)
                first = None
            else:
                bad, first = bad + 1, None
    m = np.stack(maps) if maps else np.zeros((0, 24, 32), "f4")
    return Decoded(np.concatenate(sound) if sound else np.zeros((0, 2), "i4"), m, seqs, gaps, bad,
                   int(np.isnan(m).sum()), skipped)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("raw", type=Path)
    ap.add_argument("--new-audio", action="store_true", help="firmware 1.4 or later")
    a = ap.parse_args()
    d = decode(a.raw.read_bytes(), a.new_audio)
    print(f"audio pairs {len(d.audio)}, counter gaps {d.audio_gaps}, maps {len(d.maps)}, bad maps {d.bad_maps}, bad values {d.bad_values}, "
          f"bytes skipped {d.skipped}")
    if len(d.audio):
        print("audio min/max per channel", d.audio.min(0), d.audio.max(0))
    if np.isfinite(d.maps).any():
        print("map min/max", float(np.nanmin(d.maps)), float(np.nanmax(d.maps)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
