"""Short recording of the Fotric TD2 Geek sound channel. Attended sessions only.

Can send only the commands in COMMANDS (stop, start and three reads) and, with --beam, a band filter and a delay table
of fixed size. Every write is checked. No other setting, serial number, firmware or EEPROM command can be sent. The serial number in the hello reply is never stored.

    python tools/fotric_capture.py --dry-run
    python tools/fotric_capture.py --seconds 5 --out FILE [--beam LOW_HZ HIGH_HZ]
"""
from __future__ import annotations

import argparse
import ctypes as ct
import json
import sys
import time
from pathlib import Path

import fotric_beam as fb
import fotric_decode as fd

ALLOWED = ("FT_OpenEx", "FT_Close", "FT_Read", "FT_Write", "FT_Purge", "FT_SetTimeouts", "FT_SetUSBParameters",
           "FT_SetLatencyTimer", "FT_SetBitMode", "FT_SetFlowControl")
NAME, MAX_PAGES, MAX_SECONDS = b"ODES-162RX", 11, 60


def _cmd(code: int, data: bytes = b"") -> bytes:
    return b"KG\x05" + (len(data) + 3).to_bytes(2, "little") + b"\x5a\xa5" + bytes([code]) + data


STOP, START, HELLO, COEFF = _cmd(0x84), _cmd(0x83), _cmd(0x81), _cmd(0x86)
PAGES = [_cmd(0x88, bytes([i])) for i in range(MAX_PAGES)]
COMMANDS = frozenset([STOP, START, HELLO, COEFF, *PAGES])


class Link:
    def __init__(self, dll=None, clock=time.monotonic):
        if dll is None:
            try:
                dll = ct.WinDLL("ftd2xx.dll") if sys.platform == "win32" else ct.CDLL("libftd2xx.dylib" if sys.platform == "darwin" else "libftd2xx.so")
            except OSError:
                raise RuntimeError("the sound camera needs FTDI's D2XX driver, which is not installed on this computer.") from None
        self._f, self.clock, self.h = {n: getattr(dll, n) for n in ALLOWED}, clock, ct.c_void_p()
        self.buf = bytearray()

    def _call(self, name, *args):
        status = self._f[name](*args)
        if status != 0:
            raise OSError(f"{name} failed with FTDI status {status}")

    def open(self):
        self._call("FT_OpenEx", ct.c_char_p(NAME), ct.c_uint32(2), ct.byref(self.h))
        try:
            self._call("FT_SetTimeouts", self.h, ct.c_uint32(50), ct.c_uint32(1000))
            self._call("FT_SetUSBParameters", self.h, ct.c_uint32(65536), ct.c_uint32(4096))
            self._call("FT_SetLatencyTimer", self.h, ct.c_ubyte(2))
            self._call("FT_Purge", self.h, ct.c_uint32(3))
            self._call("FT_SetBitMode", self.h, ct.c_ubyte(0), ct.c_ubyte(0x40))
            self._call("FT_SetFlowControl", self.h, ct.c_ushort(0x100), ct.c_ubyte(0), ct.c_ubyte(0))
        except BaseException:
            self.close()
            raise

    def close(self):
        try:
            self._call("FT_SetBitMode", self.h, ct.c_ubyte(0), ct.c_ubyte(0))
        finally:
            self._call("FT_Close", self.h)

    def send(self, frame: bytes):
        if frame not in COMMANDS:
            raise ValueError("command is not on the allowed list")
        self._write(frame)

    def _write(self, frame: bytes):
        n = ct.c_uint32()
        self._call("FT_Write", self.h, ct.c_char_p(frame), ct.c_uint32(len(frame)), ct.byref(n))
        if n.value != len(frame):
            raise OSError(f"only {n.value} of {len(frame)} bytes were sent")

    def read(self) -> bytes:
        b, n = ct.create_string_buffer(65536), ct.c_uint32()
        self._call("FT_Read", self.h, b, ct.c_uint32(65536), ct.byref(n))
        return b.raw[:n.value]

    def ask(self, frame: bytes, timeout=2.0) -> bytes | None:
        """Send one command and return the data of its reply, or None if no reply came in time."""
        self.send(frame)
        return self._wait(lambda p: p.type == fd.REPLY and p.cmd == frame[7], timeout)

    def send_filter(self, data: bytes):
        if len(data) != fb.TAPS * 3:
            raise ValueError("wrong filter size")
        self._write(b"KG\x01" + data)

    def set_filter(self, data: bytes) -> bool:
        self.send_filter(data)
        return self._wait(lambda p: p.type == 1) is not None

    def set_table(self, data: bytes) -> bool:
        if len(data) != fb.USED_MICS * fb.COLS * fb.ROWS:
            raise ValueError("wrong table size")
        self._write(b"KG\x02")
        for i in range(0, len(data), 512):
            self._write(data[i:i + 512])
        return self._wait(lambda p: p.type == 2) is not None

    def _wait(self, match, timeout=2.0) -> bytes | None:
        end = self.clock() + timeout
        while self.clock() < end:
            self.buf += self.read()
            found, used, _ = fd.packets(bytes(self.buf))
            for p in found:
                if match(p):
                    del self.buf[:p.offset + (7 if p.type == fd.REPLY else 4) + len(p.data)]  # keep what follows: the stream may have begun
                    return p.data
            del self.buf[:used]
        return None


def redact(raw: bytes) -> bytes:
    """Blank the serial number of every hello reply, also one that is cut off at the end."""
    out, head = bytearray(raw), b"KG\x15"
    at = out.find(head)
    while at >= 0:
        if len(out) > at + 4 and out[at + 4] == HELLO[7]:
            stop = min(at + 7 + fd.SERIAL_LEN, len(out))
            out[at + 7:stop] = bytes(max(stop - at - 7, 0))
        at = out.find(head, at + 1)
    return bytes(out)


def capture(link: Link, seconds: float, band=None, on_data=None, new_band=None, on_info=None, stop=None, keep=True) -> tuple[dict, bytes]:
    """Called during the recording, if given: new_band returns (low, high) when the band must change, stop returns True to end
    early, on_info gets the settings once before the first data. keep=False: the data only goes to on_data."""
    info, raw = {}, bytearray()
    link.open()
    try:
        info["stop_ack"] = link.ask(STOP, 0.5) is not None
        reply = next((r for r in (link.ask(HELLO) for _ in range(3)) if r is not None), None)
        if reply is None or len(reply) < 146:
            raise RuntimeError("no valid hello reply; start was not sent")
        info.update(fd.hello(reply))
        reply = link.ask(COEFF)
        if reply is not None and len(reply) >= 38:
            info.update(fd.coefficients(reply, info["version"]))
            pages = PAGES[:(info["mics"] + 15) // 16]
            info["positions"] = [xy for r in map(link.ask, pages) if r for xy in fd.positions(r).tolist()]
        if band:  # calculated before start, so a bad value stops here
            d = fb.delays(info["positions"], info["angle"], info["shift"], info["sample_rate"])
            beam = fb.table(d), fb.filter_bytes(fb.band_filter(*band, info["sample_rate"]))
        info["start_ack"] = link.ask(START) is not None
        if band:
            info["band"] = list(band)
            info["table_ack"], info["filter_ack"] = link.set_table(beam[0]), link.set_filter(beam[1])
        if on_info:
            on_info(dict(info))
        begin = link.clock()
        raw += link.buf
        while link.clock() - begin < seconds and not (stop and stop()):
            if band and new_band and (b := new_band()):
                link.send_filter(fb.filter_bytes(fb.band_filter(*b, info["sample_rate"])))  # its reply is in the stream
                info.setdefault("band_changes", []).append([round(link.clock() - begin, 3), *b])
            piece = link.read()
            if keep:
                raw += piece
            if on_data and piece:
                on_data(piece)
        info["seconds"] = round(link.clock() - begin, 3)
        return info, redact(bytes(raw))
    finally:
        try:
            link.buf.clear()
            info["final_stop_ack"] = link.ask(STOP, 1.0) is not None
        finally:
            link.close()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seconds", type=float, default=5)
    ap.add_argument("--out", type=Path)
    ap.add_argument("--beam", nargs=2, type=float, metavar=("LOW_HZ", "HIGH_HZ"), help="send filter and delay table")
    ap.add_argument("--dry-run", action="store_true", help="print the bytes and touch nothing")
    a = ap.parse_args()
    if a.dry_run:
        for label, f in (("stop", STOP), ("hello", HELLO), ("coefficients", COEFF), ("positions, page 0", PAGES[0]),
                         ("start", START), ("stop", STOP)):
            print(f"{label:18} {f.hex(' ')}")
        return 0
    if a.out is None or not 0 < a.seconds <= MAX_SECONDS:
        ap.error(f"--out is needed, and at most {MAX_SECONDS} s")
    info, raw = capture(Link(), a.seconds, a.beam)
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_bytes(raw)
    a.out.with_suffix(".json").write_text(json.dumps(info, indent=1))
    print({k: v for k, v in info.items() if k != "positions"}, f"{len(raw)} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
