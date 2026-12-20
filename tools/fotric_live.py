"""Live window for the Fotric sound map, over the camera picture if asked. Attended sessions only.

Sends the same commands as fotric_capture.py --beam. The camera is read through Windows' own driver with ffmpeg.
Map and camera picture cover the same view: checked on 2026-12-19 with a hand as the source.

    python tools/fotric_live.py --seconds 30 --beam 10000 45000 --out FILE [--camera]
    python tools/fotric_live.py --replay FILE [--replay-video FILE]
"""
from __future__ import annotations

import argparse
import json
import queue
import subprocess
import sys
import threading
import time
import tkinter as tk
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageTk

import fotric_capture as fc
import fotric_decode as fd

SIZE, RANGE_DB, QUIET_DB = (800, 600), 12, 8  # below QUIET_DB there is no clear source (seen: 4-6 dB in a quiet room)


def picture(m: np.ndarray, back: Image.Image | None = None) -> Image.Image:
    """Draw one map: the top 12 dB, with a mark on the loudest point. Only the background if no point stands out."""
    back = back.resize(SIZE) if back else Image.new("RGB", SIZE)
    ok = np.isfinite(m)
    if not ok.any():
        return back
    db = 10 * np.log10(np.where(ok, m, np.nanmin(m)))
    if db.max() - np.median(db) < QUIET_DB:
        ImageDraw.Draw(back).text((12, 10), "no clear source", fill=(255, 255, 0), font_size=22)
        return back
    g = (np.clip((db - db.max() + RANGE_DB) / RANGE_DB, 0, 1) * 255).astype(np.uint8)
    level = Image.fromarray(g).resize(SIZE, Image.Resampling.BICUBIC)
    colour = Image.merge("RGB", (level.point(lambda v: 255), level.point(lambda v: 60 + v * 3 // 4), level.point(lambda v: 0)))
    im = Image.composite(colour, back, level.point(lambda v: v * 3 // 4))
    r, c = np.unravel_index(db.argmax(), db.shape)
    x, y = (c + 0.5) * SIZE[0] / m.shape[1], (r + 0.5) * SIZE[1] / m.shape[0]
    d = ImageDraw.Draw(im)
    d.ellipse([x - 22, y - 22, x + 22, y + 22], outline=(0, 255, 255), width=5)
    d.text((12, 10), f"loudest: column {c + 1} of 32, row {r + 1} of 24, {db.max() - np.median(db):.0f} dB above middle value",
           fill=(255, 255, 0), font_size=22)
    return im


BANDS = ((2, 10), (10, 20), (20, 35), (35, 50), (10, 45))  # kHz
PLOT, TOP_DB, BOTTOM_DB, FS = (800, 230), 130, 30, 200000


def spectrum_db(x: np.ndarray, n=4096) -> np.ndarray:
    """Average spectrum of one channel, in dB relative to an arbitrary level."""
    parts = x[:len(x) // n * n].reshape(-1, n).astype(float)
    s = abs(np.fft.rfft((parts - parts.mean(1, keepdims=True)) * np.hanning(n))) ** 2
    return 10 * np.log10(s.mean(0) + 1)


def spectrum_picture(audio: np.ndarray, band) -> Image.Image:
    """Draw both audio channels from 0 to 100 kHz. The map's band is shaded."""
    im = Image.new("RGB", PLOT, (18, 18, 18))
    d, left, low = ImageDraw.Draw(im), 40, PLOT[1] - 26
    px = lambda khz: left + khz / 100 * (PLOT[0] - left - 14)
    py = lambda db: 24 + (TOP_DB - np.clip(db, BOTTOM_DB, TOP_DB)) / (TOP_DB - BOTTOM_DB) * (low - 24)
    d.rectangle([px(band[0] / 1000), 24, px(band[1] / 1000), low], fill=(45, 45, 45))
    for k in range(0, 101, 10):
        d.line([px(k), 24, px(k), low], fill=(60, 60, 60))
        d.text((px(k), low + 4), f"{k} kHz" if k in (0, 100) else str(k), fill=(190, 190, 190), font_size=13,
               anchor={0: "la", 100: "ra"}.get(k, "ma"))
    for v in range(BOTTOM_DB + 10, TOP_DB, 20):
        d.line([left, py(v), px(100), py(v)], fill=(60, 60, 60))
        d.text((left - 5, py(v)), str(v), fill=(190, 190, 190), font_size=13, anchor="rm")
    text = "Relative level, dB"
    if len(audio) >= 4096:
        lines = [spectrum_db(audio[:, c]) for c in (0, 1)]
        khz = np.arange(len(lines[0])) * FS / 4096 / 1000
        for y, colour in zip(reversed(lines), ((255, 170, 0), (90, 200, 255))):
            d.line(list(zip(px(khz).tolist(), py(y).tolist())), fill=colour, width=2)
        k = khz >= 2
        text += f". Strongest above 2 kHz: {khz[k][lines[0][k].argmax()]:.1f} kHz"
    d.text((left, 3), text, fill=(230, 230, 230), font_size=14)
    d.text((PLOT[0] - 14, 3), "aimed sound (band only)", fill=(255, 170, 0), font_size=14, anchor="ra")
    d.text((PLOT[0] - 190, 3), "one microphone", fill=(90, 200, 255), font_size=14, anchor="ra")
    return im


class Camera:
    """Newest camera picture from ffmpeg. With a live source, the original MJPEG is also saved to a file."""

    SHAPE = (480, 640, 3)

    def __init__(self, replay: Path | None, save: Path | None):
        raw = ["-map", "0:v", "-vf", "scale=640:480", "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"]
        if replay:
            src = ["-re", "-i", str(replay)]
        else:
            src = ["-f", "dshow", "-rtbufsize", "64M", "-vcodec", "mjpeg", "-video_size", "640x480", "-framerate", "30",
                   "-t", str(fc.MAX_SECONDS + 30), "-i", "video=USB Camera", "-map", "0:v", "-c", "copy", str(save)]
        self.p = subprocess.Popen(["ffmpeg", "-v", "error", *src, *raw], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        self.latest, self.times, self.first = None, [], threading.Event()
        self.t = threading.Thread(target=self._run, daemon=True)
        self.t.start()

    def _run(self):
        n = int(np.prod(self.SHAPE))
        while len(b := self.p.stdout.read(n)) == n:
            self.times.append(time.monotonic())
            self.latest = Image.frombytes("RGB", (self.SHAPE[1], self.SHAPE[0]), b)
            self.first.set()

    def close(self):
        try:
            self.p.communicate(b"q", timeout=5) if not self.t.is_alive() else self._quit()
        except (OSError, subprocess.TimeoutExpired):
            self.p.kill()
        self.t.join(5)

    def _quit(self):
        """Ask ffmpeg to finish, so that the video file is complete. The reader thread keeps emptying the pipe."""
        self.p.stdin.write(b"q")
        self.p.stdin.flush()
        self.p.wait(5)


class Maps:
    """Turns stream pieces into maps averaged over the last five, and keeps the last 0.2 s of audio."""

    def __init__(self):
        self.tail, self.last, self.audio = b"", [], np.zeros((0, 2), "i4")

    def feed(self, data: bytes) -> np.ndarray | None:
        self.tail += data
        pk, used, _ = fd.packets(self.tail)
        cut = next((p.offset for p in reversed(pk) if p.cmd == fd.MAP and p.part == 0), None)
        done = any(p.cmd == fd.MAP and p.part == 1 for p in pk)
        if not done:
            return None
        half = cut is not None and not any(p.cmd == fd.MAP and p.part == 1 and p.offset > cut for p in pk)
        end = cut if half else used
        d = fd.decode(self.tail[:end], False)
        self.last = (self.last + [m for m in d.maps if np.isfinite(m).any()])[-5:]
        self.audio = np.concatenate([self.audio, d.audio])[-FS // 5:]
        self.tail = self.tail[end:]
        return np.nanmean(self.last, axis=0) if self.last else None


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seconds", type=float, default=30)
    ap.add_argument("--beam", nargs=2, type=float, default=(10000, 45000))
    ap.add_argument("--out", type=Path)
    ap.add_argument("--replay", type=Path)
    ap.add_argument("--camera", action="store_true", help="show and record the Fotric's camera too")
    ap.add_argument("--replay-video", type=Path)
    a = ap.parse_args()
    if not a.replay and (a.out is None or a.out.exists() or not 0 < a.seconds <= fc.MAX_SECONDS):
        ap.error(f"--out must be a new file, and at most {fc.MAX_SECONDS} s")
    q, result, sound_times, wanted, band = queue.Queue(), {}, [], queue.Queue(), tuple(a.beam)
    cam = None
    if a.replay_video or (a.camera and not a.replay):
        cam = Camera(a.replay_video, a.out and a.out.with_suffix(".mkv"))
        if not cam.first.wait(8):
            cam.close()
            print("no camera picture; nothing was sent to the sound channel")
            return 1

    def on_sound(piece):
        sound_times.append((time.monotonic(), len(piece)))
        q.put(piece)

    def work():
        try:
            if a.replay:
                raw = a.replay.read_bytes()
                for i in range(0, len(raw), 67200):  # 25 pieces a second
                    q.put(raw[i:i + 67200])
                    time.sleep(0.04)
            else:
                info, raw = fc.capture(fc.Link(), a.seconds, a.beam, on_sound,
                                       lambda: None if wanted.empty() else wanted.get())
                a.out.parent.mkdir(parents=True, exist_ok=True)
                a.out.write_bytes(raw)
                info |= {"sound_times": sound_times, "camera_times": cam.times[:] if cam else []}  # arrival, same clock
                a.out.with_suffix(".json").write_text(json.dumps(info))
            result["ok"] = len(raw)
        except Exception as e:  # shown after the window closes
            result["error"] = e
        finally:
            q.put(None)

    root, maps, shown, current = tk.Tk(), Maps(), 0, None
    root.title("Fotric sound map, relative level")
    root.attributes("-topmost", True)
    root.geometry("+40+0")  # keep all of it on the screen
    row = tk.Frame(root)
    row.pack(pady=6)
    label = tk.Label(root, text="Starting...", font=("Segoe UI", 20))
    label.pack()
    plot = tk.Label(root)
    plot.pack()

    def choose(b):
        nonlocal band
        band = b
        wanted.put(b)
        for x, button in buttons.items():
            button.configure(relief="sunken" if x == b else "raised", bg="#ffd24a" if x == b else "#f0f0f0")

    tk.Label(row, text="Map band, kHz:", font=("Segoe UI", 13)).pack(side="left")
    buttons = {}
    for lo, hi in BANDS:
        b = (lo * 1000.0, hi * 1000.0)
        buttons[b] = tk.Button(row, text=f"{lo}-{hi}", font=("Segoe UI", 13), state="disabled" if a.replay else "normal",
                               command=lambda b=b: choose(b))
        buttons[b].pack(side="left", padx=4)
    t = threading.Thread(target=work)

    def tick():
        nonlocal shown, current
        pieces = []
        while not q.empty():
            pieces.append(q.get())
        m = maps.feed(b"".join(p for p in pieces if p))
        if m is not None:
            current = m
        if current is not None and (m is not None or cam):
            label.image = ImageTk.PhotoImage(picture(current, cam and cam.latest))
            label.configure(image=label.image)
            plot.image = ImageTk.PhotoImage(spectrum_picture(maps.audio, band))
            plot.configure(image=plot.image)
            shown += 1
        root.destroy() if pieces and pieces[-1] is None else root.after(30, tick)

    root.protocol("WM_DELETE_WINDOW", lambda: None)  # the recording must end with its stop command
    t.start()
    tick()
    root.mainloop()
    t.join()
    if cam:
        cam.close()
    print(result, f"pictures shown: {shown}", f"camera pictures: {len(cam.times)}" if cam else "")
    return 1 if "error" in result else 0


if __name__ == "__main__":
    sys.exit(main())
