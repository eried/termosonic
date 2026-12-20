"""One live recording at a time from the Fotric, the HIKMICRO or both, passed on to the web app while it runs. Attended sessions only.

It starts only when a person presses Live in the app, and stops when they press stop, when the time is up, or when the
page goes away. The commands to the Fotric are those of fotric_capture. The HIKMICRO is only opened as a normal Windows
camera; nothing is sent to it.
"""
from __future__ import annotations

import json
import queue
import shutil
import struct
import subprocess
import sys
import threading
import time
from datetime import datetime
from pathlib import Path

import fotric_capture as fc

INFO, SOUND, PICTURE, END, HEAT = 1, 2, 3, 4, 5
LOW, HIGH, NARROWEST = 2000, 50000, 4000  # Hz, the band of the device
NAMES = {"sound": "USB Camera", "heat": "UVC Camera"}  # as Windows lists the two cameras
FRAME, RAW, SUMMARY = 176128, 0x18000, 0x2A800
HIDDEN = getattr(subprocess, "CREATE_NO_WINDOW", 0)  # otherwise Windows opens a black window for each camera


def ffmpeg() -> str:
    """It reads the two cameras. Beside this program, or else as installed on this PC."""
    if sys.platform != "win32":
        raise RuntimeError("recording works on Windows only so far. Opening recordings works here.")
    found = shutil.which("ffmpeg", path=str(Path(sys.executable).parent)) or shutil.which("ffmpeg")
    if not found:
        raise RuntimeError("recording needs ffmpeg, which is not installed on this PC.")
    return found


def devices() -> list[str]:
    """Which of the two devices Windows lists now. Opens none of them."""
    r = subprocess.run([ffmpeg(), "-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"], stdin=subprocess.DEVNULL,
                       capture_output=True, timeout=15, creationflags=HIDDEN)
    text = r.stderr.decode(errors="replace")
    return [part for part, name in NAMES.items() if f'"{name}" (video)' in text]


def check_band(band) -> tuple[float, float]:
    low, high = (float(x) for x in band)
    if not (LOW <= low and high <= HIGH and high - low >= NARROWEST):
        raise ValueError(f"the band must be {NARROWEST // 1000} kHz wide or more, between {LOW // 1000} and {HIGH // 1000} kHz")
    return low, high


def pictures_in(data: bytes) -> list[bytes]:
    """All JPEG pictures of a recorded camera film. The film keeps them whole, so nothing needs to be decoded."""
    out, at = [], 0
    while (start := data.find(b"\xff\xd8\xff", at)) >= 0 and (end := data.find(b"\xff\xd9", start)) >= 0:
        out.append(data[start:end + 2])
        at = end + 2
    return out


def split_jpegs(buf: bytearray) -> list[bytes]:
    """Take all complete JPEG pictures out of buf."""
    out = []
    while True:
        start = buf.find(b"\xff\xd8\xff")
        end = buf.find(b"\xff\xd9", start) if start >= 0 else -1
        if end < 0:
            return out
        out.append(bytes(buf[start:end + 2]))
        del buf[:end + 2]


class Camera:
    """A camera through ffmpeg. `output` are ffmpeg's output options, on_data gets the bytes of its pipe."""

    def __init__(self, options: list[str], output: list[str]):
        cmd = [ffmpeg(), "-v", "error", "-f", "dshow", "-rtbufsize", "64M", *options, *output]
        self.p = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, bufsize=0, creationflags=HIDDEN)
        self.times, self.first = [], threading.Event()
        self.t = threading.Thread(target=self._run, daemon=True)
        self.t.start()

    def _run(self):
        while piece := self.p.stdout.read(65536):
            self.on_data(piece)

    def arrived(self) -> float:
        self.times.append(time.monotonic())
        self.first.set()
        return self.times[-1]

    def close(self):
        try:
            self.p.stdin.write(b"q")
            self.p.wait(5)
        except (OSError, subprocess.TimeoutExpired):
            self.p.kill()
        self.t.join(5)


LIMIT = ["-t", str(fc.MAX_SECONDS + 30)]


class Pictures(Camera):
    """The Fotric's camera: original pictures to a file and to on_picture(bytes)."""

    def __init__(self, file: Path, on_picture):
        self.buf, self.on_picture, copy = bytearray(), on_picture, ["-map", "0:v", "-c", "copy"]
        super().__init__(["-vcodec", "mjpeg", "-video_size", "640x480", "-framerate", "30", *LIMIT, "-i", f"video={NAMES['sound']}"],
                         [*copy, str(file.with_suffix(".mkv")), *copy, "-f", "mjpeg", "-flush_packets", "1", "pipe:1"])

    def on_data(self, piece):
        self.buf += piece
        for picture in split_jpegs(self.buf):
            self.arrived()
            self.on_picture(picture)


class HeatFile:
    """Cuts the HIKMICRO stream into frames: all bytes to a file, picture and summary to on_frame(time, bytes)."""

    def __init__(self, file: Path, on_frame):
        self.heat, self.file, self.on_frame = bytearray(), open(file.with_suffix(".raw"), "wb"), on_frame

    def cut(self, piece, arrived):
        self.heat += piece
        while len(self.heat) >= FRAME:
            f = bytes(self.heat[:FRAME])
            del self.heat[:FRAME]
            self.file.write(f)
            self.on_frame(arrived(), f[:RAW] + f[SUMMARY:SUMMARY + 16])


class Heat(Camera):
    """The HIKMICRO, opened as a normal Windows camera."""

    def __init__(self, file: Path, on_frame):
        self.frames = HeatFile(file, on_frame)
        super().__init__(["-pixel_format", "yuyv422", "-video_size", "256x344", "-framerate", "25", *LIMIT, "-i", f"video={NAMES['heat']}"],
                         ["-map", "0:v", "-c", "rawvideo", "-pix_fmt", "yuyv422", "-fps_mode", "passthrough", "-f", "rawvideo", "-flush_packets", "1", "pipe:1"])

    def on_data(self, piece):
        self.frames.cut(piece, self.arrived)

    def close(self):
        super().close()
        self.frames.file.close()


class PretendHeat:
    """A heat recording played round and round."""

    source: Path

    def __init__(self, file: Path, on_frame):
        self.frames, self.times, self.first, self.halt = HeatFile(file, on_frame), [], threading.Event(), threading.Event()
        self.t = threading.Thread(target=self._run, daemon=True)
        self.t.start()

    def _run(self):
        raw, i, begin = self.source.read_bytes(), 0, time.monotonic()
        while not self.halt.is_set():
            at = i % (len(raw) // FRAME) * FRAME
            self.frames.cut(raw[at:at + FRAME], self.arrived)
            i += 1
            time.sleep(max(0, begin + i / 25 - time.monotonic()))

    arrived = Camera.arrived

    def close(self):
        self.halt.set()
        self.t.join(5)
        self.frames.file.close()


def device(seconds, band, **callbacks):
    return fc.capture(fc.Link(), seconds, band, **callbacks)


def pretend(file: Path):
    """A recording played back as if it were the device. Nothing is sent anywhere."""
    def run(seconds, band, on_data, new_band, on_info, stop):
        raw, info = file.read_bytes(), json.loads(file.with_suffix(".json").read_text())
        info = {k: v for k, v in info.items() if not k.endswith("_times")} | {"band": list(band), "band_changes": [], "pretend": True}
        on_info(info)
        begin, at, rate = time.monotonic(), 0, 1_680_000
        while (t := time.monotonic() - begin) < seconds and at < len(raw) and not stop():
            if b := new_band():
                info["band_changes"].append([round(t, 3), *b])
            end = min(int(t * rate), len(raw))
            if end > at:
                on_data(raw[at:end])
            at = end
            time.sleep(0.02)
        info["seconds"] = round(time.monotonic() - begin, 3)
        return info, raw[:at]
    return run


class Live:
    def __init__(self, folder: Path, source=device, pictures=Pictures, heat=Heat, devices=devices):
        self.folder, self.source, self.pictures, self.heat, self.devices = folder, source, pictures, heat, devices
        self.lock, self.thread = threading.Lock(), None

    def start(self, seconds, band, parts=("sound",)) -> queue.Queue:
        band, seconds, parts = check_band(band), float(seconds), tuple(parts)
        if not 0 < seconds <= fc.MAX_SECONDS:
            raise ValueError(f"at most {fc.MAX_SECONDS} s")
        if not parts or not set(parts) <= set(NAMES):
            raise ValueError("choose sound, heat or both")
        with self.lock:
            if self.thread and self.thread.is_alive():
                raise RuntimeError("a live recording is already running")
            self.out, self.bands, self.halt = queue.Queue(), queue.Queue(), threading.Event()
            self.thread = threading.Thread(target=self._run, args=(seconds, band, parts))
            self.thread.start()
            return self.out

    def set_band(self, band):
        band = check_band(band)
        if not (self.thread and self.thread.is_alive()):
            raise RuntimeError("no live recording is running")
        self.bands.put(band)

    def stop(self):
        if self.thread:
            self.halt.set()

    def _new_band(self):
        band = None
        while not self.bands.empty():  # only the newest choice goes to the device
            band = self.bands.get()
        return band

    def _run(self, seconds, band, parts):
        out, cams, times, end, zero = self.out, {}, [], {}, None
        try:
            name = datetime.now().strftime("%Y%m%d-%H%M%S")
            file = self.folder / "live" / "raw" / name
            file.parent.mkdir(parents=True, exist_ok=True)

            def on_frame(t, data):
                if zero is not None:
                    out.put((HEAT, struct.pack("<d", t - zero) + data))

            # All cameras must work before anything is sent to the sound array.
            if "heat" in parts:
                cams["heat_times"] = self.heat(file, on_frame)
            if "sound" in parts and self.pictures:
                cams["camera_times"] = self.pictures(file, lambda p: out.put((PICTURE, p)))
            for key, cam in cams.items():
                if not cam.first.wait(8):
                    which = "HIKMICRO" if key == "heat_times" else "Fotric camera"
                    raise RuntimeError(f"no picture came from the {which}. Nothing was sent to the sound array.")

            def on_data(piece):
                times.append((time.monotonic(), len(piece)))
                out.put((SOUND, bytes(piece)))

            def on_info(info):
                nonlocal zero
                shown = {k: v for k, v in info.items() if k != "positions"} | {"seconds_max": seconds, "parts": parts}
                out.put((INFO, json.dumps(shown).encode()))
                zero = time.monotonic()

            if "sound" in parts:
                info, raw = self.source(seconds, band, on_data=on_data, new_band=self._new_band, on_info=on_info, stop=self.halt.is_set)
                file.with_suffix(".bin").write_bytes(raw)
                info["sound_times"] = times
            else:
                on_info({})
                self.halt.wait(seconds)
                info = {"seconds": round(time.monotonic() - zero, 3)}
            info |= {key: cam.times[:] for key, cam in cams.items()}
            file.with_suffix(".json").write_text(json.dumps(info))
            end = {"name": f"live/{name}"}
        except Exception as e:  # told to the person in the app
            end = {"error": str(e)}
        finally:
            for cam in cams.values():
                cam.close()
            out.put((END, json.dumps(end).encode()))


def frame(kind: int, body: bytes) -> bytes:
    return bytes([kind]) + len(body).to_bytes(4, "little") + body
