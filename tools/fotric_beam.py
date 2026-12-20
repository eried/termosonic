"""Delay table and band filter for the Fotric TD2 Geek, calculated from the positions the device reports.

Our own calculation. Only the data layout comes from what was observed on the device.
"""
from __future__ import annotations

import numpy as np

COLS, ROWS, TAPS, SPEED = 32, 24, 143, 340.0
USED_MICS = 160  # firmware below 1.4 takes at most this many


def delays(pos_mm, angle_deg, shift_mm, fs: float, distance=1.0) -> np.ndarray:
    """Return whole-sample delays, shape (microphones, columns, rows). A nearer microphone waits longer."""
    p = np.asarray(pos_mm, float)[:USED_MICS] / 1000 * (1, -1)
    half = np.tan(np.radians(np.asarray(angle_deg, float) / 2)) * distance
    x = np.linspace(-half[0], half[0], COLS) - shift_mm[0] / 1000
    y = np.linspace(-half[1], half[1], ROWS) - shift_mm[1] / 1000
    gx, gy = np.meshgrid(x, y, indexing="ij")
    path = (p[:, 0, None, None] * gx + p[:, 1, None, None] * gy) / np.sqrt(gx**2 + gy**2 + distance**2)
    d = np.rint((path - path.min(0)) * fs / SPEED)
    if not np.isfinite(d).all() or d.max() > 255:
        raise ValueError("a delay does not fit in one byte")
    return d.astype(np.uint8)


def table(d: np.ndarray) -> bytes:
    """Pack as microphone pair, column, row, then the two microphones of the pair."""
    if len(d) % 2:
        d = np.concatenate([d, np.zeros((1, COLS, ROWS), np.uint8)])
    return d.reshape(-1, 2, COLS, ROWS).transpose(0, 2, 3, 1).tobytes()


def band_filter(low: float, high: float, fs: float) -> np.ndarray:
    """Linear-phase band-pass, Hamming window, gain 1 at the middle of the band."""
    if not 0 < low < high < fs / 2:
        raise ValueError("bad band")
    n = np.arange(TAPS) - (TAPS - 1) / 2
    h = (2 * high / fs * np.sinc(2 * high / fs * n) - 2 * low / fs * np.sinc(2 * low / fs * n)) * np.hamming(TAPS)
    return h / abs(np.sum(h * np.exp(-2j * np.pi * (low + high) / 2 / fs * n)))


def filter_bytes(h: np.ndarray) -> bytes:
    q = np.rint(h * 2**17).astype(int)
    if len(q) != TAPS or abs(q).max() >= 2**17:
        raise ValueError("filter does not fit in 18 bits")
    return b"".join(int(v & 0x3FFFF).to_bytes(3, "little") for v in q)
