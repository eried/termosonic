"""One live recording at a time, passed on to the web app while it runs: a sound camera, a heat camera, a normal camera and
microphones, each if the person wants it. Attended sessions only.

It starts only when a person presses Record in the app, and stops when they press stop, when the time is up, or when the
page goes away. The commands to the sound camera are those of fotric_capture. Everything else is only opened as a normal
Windows camera or microphone; nothing is sent to it.
"""
from __future__ import annotations

import json
import queue
import re
import shutil
import struct
import subprocess
import sys
import threading
import time
import wave
from datetime import datetime
from pathlib import Path

import fotric_capture as fc

INFO, SOUND, PICTURE, END, HEAT, MIC = 1, 2, 3, 4, 5, 6
LOW, HIGH, NARROWEST = 2000, 50000, 4000  # Hz, the band of the device
# What is more than a camera, by the name that Windows gives its picture. A sound camera also has a normal camera in it.
KNOWN = {"USB Camera": ("sound", "Fotric TD2 Geek"), "UVC Camera": ("heat", "HIKMICRO Mini2 V2")}
MIC_RATE, MICS = 48000, 4  # samples a second, and the most microphones at once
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


def listed(text: str) -> list[dict]:
    """The cameras and microphones in ffmpeg's list: id (how it is opened), kind (sound, heat, camera or mic) and name."""
    found = []
    for name, kinds, rest in re.findall(r'"([^"\n]+)" \(([a-z, ]+)\)([^\n]*\n[^\n]*Alternative name "[^"\n]+")?', text):
        other = re.search(r'Alternative name "([^"]+)"', rest)
        for word in kinds.split(", "):
            if word in ("video", "audio"):
                kind, name = KNOWN.get(name, ("camera", name)) if word == "video" else ("mic", name)
                found.append({"id": other[1] if other else name, "kind": kind, "name": name})
    return found


def devices() -> list[dict]:
    """What Windows lists now. Opens none of them."""
    r = subprocess.run([ffmpeg(), "-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"], stdin=subprocess.DEVNULL,
                       capture_output=True, timeout=15, creationflags=HIDDEN)
    return listed(r.stderr.decode(errors="replace"))


def choose(found: list[dict], use: dict) -> dict:
    """What the person chose, as the devices themselves. Only listed ones can be opened."""
    by = {d["id"]: d for d in found}
    ask = {"sound": use.get("sound"), "heat": use.get("heat"), "camera": use.get("camera")}
    mics = use.get("mics") or []
    if not isinstance(mics, list) or len(mics) > MICS or len(set(mics)) < len(mics):
        raise ValueError(f"at most {MICS} different microphones")
    out = {k: by.get(v) for k, v in ask.items() if v} | {"mics": [by.get(m) for m in mics]}
    if any(d is None for d in [*(out[k] for k in ask if k in out), *out["mics"]]):
        raise ValueError("a chosen device is not connected any more")
    if any(out[k]["kind"] != k for k in ("sound", "heat") if k in out) or any(m["kind"] != "mic" for m in out["mics"]) \
            or ("camera" in out and out["camera"]["kind"] not in ("camera", "sound")):
        raise ValueError("a device was chosen for something that it is not")
    if not ("sound" in out or "heat" in out or out["mics"]):
        raise ValueError("choose a sound camera, a heat camera or a microphone")
    return out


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
    """A camera or microphone through ffmpeg. `ways` are ffmpeg's input options, tried one after the other until data comes.
    `output` are its output options, on_data gets the bytes of its pipe."""

    def __init__(self, ways: list[list[str]], output: list[str]):
        self.ways, self.output, self.closed = ways, output, False
        self.times, self.first, self.p = [], threading.Event(), None
        self.t = threading.Thread(target=self._run, daemon=True)
        self.t.start()

    def _run(self):
        for way in self.ways:
            if self.first.is_set() or self.closed:
                return
            self.p = subprocess.Popen([ffmpeg(), "-v", "error", "-y", "-f", "dshow", *way, *self.output], stdin=subprocess.PIPE, stdout=subprocess.PIPE, bufsize=0, creationflags=HIDDEN)
            while piece := self.p.stdout.read(65536):
                self.on_data(piece)

    def arrived(self) -> float:
        self.times.append(time.monotonic())
        self.first.set()
        return self.times[-1]

    def close(self):
        self.closed = True
        if self.p:
            try:
                self.p.stdin.write(b"q")
                self.p.wait(5)
            except (OSError, subprocess.TimeoutExpired):
                self.p.kill()
        self.t.join(5)


LIMIT = ["-t", str(fc.MAX_SECONDS + 30)]


class Pictures(Camera):
    """A normal camera. The one in the sound camera sends JPEG pictures, kept as they are. Others are turned into JPEG here."""

    def __init__(self, file: Path, on_picture, source: dict):
        self.buf, self.on_picture, self.file, name = bytearray(), on_picture, None, f"video={source['id']}"
        pipe, start = ["-f", "mjpeg", "-flush_packets", "1", "pipe:1"], ["-rtbufsize", "64M"]
        if source["kind"] == "sound":
            copy = ["-map", "0:v", "-c", "copy"]
            return super().__init__([[*start, "-vcodec", "mjpeg", "-video_size", "640x480", "-framerate", "30", *LIMIT, "-i", name]], [*copy, str(file.with_suffix(".mkv")), *copy, *pipe])
        self.file = open(file.with_suffix(".mjpeg"), "wb")
        super().__init__([[*start, *size, *LIMIT, "-i", name] for size in (["-video_size", "1280x720", "-framerate", "30"], ["-video_size", "640x480", "-framerate", "30"], [])],
                         ["-map", "0:v", "-vf", "scale='min(1280,iw)':-2", "-c:v", "mjpeg", "-q:v", "4", *pipe])

    def on_data(self, piece):
        self.buf += piece
        for picture in split_jpegs(self.buf):
            self.arrived()
            if self.file:
                self.file.write(picture)
            self.on_picture(picture)

    def close(self):
        super().close()
        if self.file:
            self.file.close()


class MicFile:
    """Keeps the sound of one microphone as .wav and finds out when its first sample was heard."""

    def __init__(self, file: Path, on_sound):
        self.on_sound, self.n, self.start, self.odd = on_sound, 0, None, b""
        self.file = wave.open(str(file), "wb")
        self.file.setparams((1, 2, MIC_RATE, 0, "NONE", ""))

    def take(self, piece: bytes, now: float):
        piece = self.odd + piece
        whole = len(piece) & ~1
        piece, self.odd = piece[:whole], piece[whole:]
        if not piece:
            return
        self.file.writeframesraw(piece)
        self.n += len(piece) // 2
        start = now - self.n / MIC_RATE
        self.start = start if self.start is None else min(start, self.start)  # the piece with the least delay tells best
        self.on_sound(piece)


class Mic(Camera):
    """A microphone, opened as a normal Windows microphone."""

    def __init__(self, file: Path, on_sound, source: dict):
        self.sound = MicFile(file, on_sound)
        name = ["-i", f"audio={source['id']}"]
        super().__init__([["-audio_buffer_size", "50", *LIMIT, *name], [*LIMIT, *name]], ["-map", "0:a", "-ac", "1", "-ar", str(MIC_RATE), "-f", "s16le", "-flush_packets", "1", "pipe:1"])

    def on_data(self, piece):
        self.sound.take(piece, self.arrived())

    def close(self):
        super().close()
        self.sound.file.close()


class HeatFile:
    """Cuts the stream of the heat camera into frames: all bytes to a file, picture and summary to on_frame(time, bytes)."""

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
    """The heat camera, opened as a normal Windows camera."""

    def __init__(self, file: Path, on_frame, source: dict):
        self.frames = HeatFile(file, on_frame)
        super().__init__([["-rtbufsize", "64M", "-pixel_format", "yuyv422", "-video_size", "256x344", "-framerate", "25", *LIMIT, "-i", f"video={source['id']}"]],
                         ["-map", "0:v", "-c", "rawvideo", "-pix_fmt", "yuyv422", "-fps_mode", "passthrough", "-f", "rawvideo", "-flush_packets", "1", "pipe:1"])

    def on_data(self, piece):
        self.frames.cut(piece, self.arrived)

    def close(self):
        super().close()
        self.frames.file.close()


class Pretend:
    """Something recorded before, played round and round as if it came from a device. Nothing is opened."""

    source: Path
    arrived = Camera.arrived

    def begin(self):
        self.times, self.first, self.halt = [], threading.Event(), threading.Event()
        self.t = threading.Thread(target=self._run, daemon=True)
        self.t.start()

    def _run(self):
        pieces, rate = self.pieces()
        begin, i = time.monotonic(), 0
        while not self.halt.wait(max(0, begin + i / rate - time.monotonic())):
            self.on_data(pieces[i % len(pieces)])
            i += 1

    def close(self):
        self.halt.set()
        self.t.join(5)


class PretendHeat(Pretend):
    def __init__(self, file: Path, on_frame, source: dict):
        self.frames = HeatFile(file, on_frame)
        self.begin()

    def pieces(self):
        raw = self.source.read_bytes()
        return [raw[i:i + FRAME] for i in range(0, len(raw) - FRAME + 1, FRAME)], 25

    def on_data(self, piece):
        self.frames.cut(piece, self.arrived)

    def close(self):
        super().close()
        self.frames.file.close()


class PretendPictures(Pretend):
    def __init__(self, file: Path, on_picture, source: dict):
        self.file, self.on_picture = open(file.with_suffix(".mjpeg"), "wb"), on_picture
        self.begin()

    def pieces(self):
        return pictures_in(self.source.read_bytes()), 30

    def on_data(self, piece):
        self.arrived()
        self.file.write(piece)
        self.on_picture(piece)

    def close(self):
        super().close()
        self.file.close()


class PretendMic(Pretend):
    """source: a .wav with one channel, 16 bit, 48 kHz."""

    def __init__(self, file: Path, on_sound, source: dict):
        self.sound = MicFile(file, on_sound)
        self.begin()

    def pieces(self):
        with wave.open(str(self.source)) as w:
            b = w.readframes(w.getnframes())
        step = MIC_RATE // 20 * 2
        return [b[i:i + step] for i in range(0, len(b) - step + 1, step)], 20

    def on_data(self, piece):
        self.sound.take(piece, self.arrived())

    def close(self):
        super().close()
        self.sound.file.close()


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
    def __init__(self, folder: Path, source=device, pictures=Pictures, heat=Heat, mic=Mic, devices=devices):
        self.folder, self.source, self.pictures, self.heat, self.mic, self.devices = folder, source, pictures, heat, mic, devices
        self.lock, self.thread = threading.Lock(), None

    def start(self, seconds, band, use: dict) -> queue.Queue:
        """use: the ids of the chosen devices, {sound, heat, camera, mics: []}."""
        band, seconds = check_band(band), float(seconds)
        if not 0 < seconds <= fc.MAX_SECONDS:
            raise ValueError(f"at most {fc.MAX_SECONDS} s")
        if not isinstance(use, dict):
            raise ValueError("choose what to record")
        with self.lock:
            if self.thread and self.thread.is_alive():
                raise RuntimeError("a recording is already running")
            use = choose(self.devices(), use)
            self.out, self.bands, self.halt = queue.Queue(), queue.Queue(), threading.Event()
            self.thread = threading.Thread(target=self._run, args=(seconds, band, use))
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

    def _run(self, seconds, band, use):
        out, cams, mics, times, end, zero = self.out, {}, [], [], {}, None
        try:
            name = datetime.now().strftime("%Y%m%d-%H%M%S")
            file = self.folder / "live" / "raw" / name
            file.parent.mkdir(parents=True, exist_ok=True)

            def on_frame(t, data):
                if zero is not None:
                    out.put((HEAT, struct.pack("<d", t - zero) + data))

            def to_page(i):
                return lambda piece: out.put((MIC, bytes([i]) + piece)) if zero is not None else None

            # All of these must work before anything is sent to the sound camera.
            if "heat" in use:
                cams["heat_times"] = self.heat(file, on_frame, use["heat"])
            if "camera" in use:
                cams["camera_times"] = self.pictures(file, lambda p: out.put((PICTURE, p)), use["camera"])
            for i, m in enumerate(use["mics"]):
                mics.append(self.mic(file.with_name(f"{name}.a{i + 1}.wav"), to_page(i), m))
            waited = [*((cams[k], use[w]["name"]) for k, w in (("heat_times", "heat"), ("camera_times", "camera")) if k in cams), *zip(mics, (m["name"] for m in use["mics"]))]
            for cam, which in waited:
                if not cam.first.wait(12):
                    raise RuntimeError(f"nothing came from {which}. Is another program using it?" + (" Nothing was sent to the sound camera." if "sound" in use else ""))

            def on_data(piece):
                times.append((time.monotonic(), len(piece)))
                out.put((SOUND, bytes(piece)))

            names = {k: use[k]["name"] for k in ("sound", "heat", "camera") if k in use}
            heard = [{"id": f"a{i + 1}", "kind": "audio", "name": m["name"]} for i, m in enumerate(use["mics"])]

            def on_info(info):
                nonlocal zero
                shown = {k: v for k, v in info.items() if k != "positions"} | {"seconds_max": seconds, "parts": sorted(names), "streams": heard}
                out.put((INFO, json.dumps(shown).encode()))
                zero = time.monotonic()

            if "sound" in use:
                info, raw = self.source(seconds, band, on_data=on_data, new_band=self._new_band, on_info=on_info, stop=self.halt.is_set)
                file.with_suffix(".bin").write_bytes(raw)
                info["sound_times"] = times
            else:
                on_info({})
                self.halt.wait(seconds)
                info = {"seconds": round(time.monotonic() - zero, 3)}
            info |= {key: cam.times[:] for key, cam in cams.items()} | {"recorded_with": names}
            if mics:
                info["streams"] = [h | {"start": m.sound.start} for h, m in zip(heard, mics)]
            file.with_suffix(".json").write_text(json.dumps(info))
            end = {"name": f"live/{name}"}
        except Exception as e:  # told to the person in the app
            end = {"error": str(e)}
        finally:
            for cam in [*cams.values(), *mics]:
                cam.close()
            out.put((END, json.dumps(end).encode()))


def frame(kind: int, body: bytes) -> bytes:
    return bytes([kind]) + len(body).to_bytes(4, "little") + body
