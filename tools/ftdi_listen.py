"""Listen-only recorder for an FTDI data channel, through FTDI's installed D2XX driver (Windows).

Sends FTDI chip setup requests only: open/reset, USB transfer size, latency timer, read timeout, and the
volatile bit mode if --mode sync-fifo is given. It never sends data to the electronics behind the chip and has no
binding for any write or EEPROM function. Function signatures and constants: FTDI's ftd2xx.h.

    python tools/ftdi_listen.py --name ODES-162RX --seconds 10 --out FILE [--mode sync-fifo]
"""
from __future__ import annotations

import argparse
import ctypes as ct
import json
import sys
import time
from pathlib import Path

ALLOWED = ("FT_OpenEx", "FT_Close", "FT_Read", "FT_GetQueueStatus", "FT_SetTimeouts", "FT_SetUSBParameters",
           "FT_SetLatencyTimer", "FT_SetBitMode")
OPEN_BY_DESCRIPTION = 2
MODES = {"as-is": None, "sync-fifo": 0x40}


class Driver:
    """Exposes the allowed calls only. Anything else raises AttributeError."""

    def __init__(self, dll=None):
        dll = dll if dll is not None else ct.WinDLL("ftd2xx.dll")
        self._f = {n: getattr(dll, n) for n in ALLOWED}

    def call(self, name: str, *args) -> None:
        if name not in self._f:
            raise AttributeError(f"{name} is not allowed")
        status = self._f[name](*args)
        if status != 0:
            raise OSError(f"{name} failed with FTDI status {status}")


def listen(drv: Driver, name: str, seconds: float, mode: int | None, block: int = 65536,
           clock=time.monotonic) -> tuple[bytes, list[tuple[float, int]]]:
    """Return the received bytes and a (seconds since start, byte count) entry for each non-empty read."""
    h = ct.c_void_p()
    drv.call("FT_OpenEx", ct.c_char_p(name.encode()), ct.c_ulong(OPEN_BY_DESCRIPTION), ct.byref(h))
    try:
        drv.call("FT_SetTimeouts", h, ct.c_ulong(200), ct.c_ulong(200))
        drv.call("FT_SetUSBParameters", h, ct.c_ulong(65536), ct.c_ulong(4096))
        drv.call("FT_SetLatencyTimer", h, ct.c_ubyte(2))
        if mode is not None:
            drv.call("FT_SetBitMode", h, ct.c_ubyte(0xFF), ct.c_ubyte(0))
            drv.call("FT_SetBitMode", h, ct.c_ubyte(0xFF), ct.c_ubyte(mode))
        buf, got = ct.create_string_buffer(block), ct.c_ulong()
        data, log = bytearray(), []
        start = clock()
        while (now := clock() - start) < seconds:
            drv.call("FT_Read", h, buf, ct.c_ulong(block), ct.byref(got))
            if got.value:
                data += buf.raw[:got.value]
                log.append((round(clock() - start, 6), got.value))
        return bytes(data), log
    finally:
        try:
            if mode is not None:
                drv.call("FT_SetBitMode", h, ct.c_ubyte(0xFF), ct.c_ubyte(0))
        finally:
            drv.call("FT_Close", h)


def main() -> int:
    ap = argparse.ArgumentParser(description="Listen-only FTDI recorder")
    ap.add_argument("--name", required=True, help="exact USB product name")
    ap.add_argument("--seconds", type=float, default=10)
    ap.add_argument("--mode", choices=MODES, default="as-is")
    ap.add_argument("--out", type=Path, required=True)
    a = ap.parse_args()
    if a.seconds > 30:
        ap.error("30 s is the limit")
    data, log = listen(Driver(), a.name, a.seconds, MODES[a.mode])
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_bytes(data)
    a.out.with_suffix(".reads.json").write_text(json.dumps({"mode": a.mode, "seconds": a.seconds, "reads": log}))
    print(f"mode {a.mode}: {len(data)} bytes in {a.seconds} s = {len(data) / a.seconds / 1e6:.3f} MB/s, "
          f"{len(log)} non-empty reads")
    return 0


if __name__ == "__main__":
    sys.exit(main())
