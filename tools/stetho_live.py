"""One live recording at a time, passed on to the web app while it runs: a sound camera, a heat camera, a normal camera and
microphones, each if the person wants it. Attended sessions only.

It starts only when a person opens the live bar in the app. First everything is only shown. No file is written until they
press Record, or until an alarm does it for them if they asked for that. If they want, the newest seconds wait in memory and
come first in the file. It stops when they press stop or close the bar, when the time is up, or when the page goes away. The commands to the sound camera are those of fotric_capture. Everything else is only opened as a normal
camera or microphone; nothing is sent to it.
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
import zlib
from collections import deque
from datetime import datetime
from pathlib import Path

import fotric_capture as fc

INFO, SOUND, PICTURE, END, HEAT, MIC = 1, 2, 3, 4, 5, 6
LOW, HIGH, NARROWEST = 2000, 50000, 4000  # Hz, the band of the device
# What is more than a camera, by the name that Windows gives its picture. A sound camera also has a normal camera in it.
KNOWN = {"USB Camera": ("sound", "Fotric TD2 Geek"), "UVC Camera": ("heat", "HIKMICRO Mini2 V2")}
MIC_RATE, MICS = 48000, 4  # samples a second, and the most microphones at once
FRAME, RAW, SUMMARY = 176128, 0x18000, 0x2A800
# The only differences between Windows and Mac: how ffmpeg gets at the devices and what it calls them.
MAC = sys.platform == "darwin"
GRAB, BUFFER, SHORT = ("avfoundation", [], []) if MAC else ("dshow", ["-rtbufsize", "64M"], ["-audio_buffer_size", "50"])
PLACES = ["/opt/homebrew/bin", "/usr/local/bin"] if MAC else []  # a Mac program does not get the paths of the terminal
HIDDEN = getattr(subprocess, "CREATE_NO_WINDOW", 0)  # otherwise Windows opens a black window for each camera


def ffmpeg() -> str:
    """It reads cameras and microphones. Beside this program, or else as installed on this computer."""
    if sys.platform not in ("win32", "darwin"):
        raise RuntimeError("recording works on Windows and Mac only so far. Opening recordings works here.")
    found = next(filter(None, (shutil.which("ffmpeg", path=p) for p in (str(Path(sys.executable).parent), None, *PLACES))), None)
    if not found:
        raise RuntimeError("recording needs ffmpeg, which is not installed on this computer.")
    return found


def opened(source: dict, sound=False) -> list[str]:
    """ffmpeg's words for one device."""
    name = source["id"]
    return ["-i", (f":{name}" if sound else f"{name}:none") if MAC else f"{'audio' if sound else 'video'}={name}"]


def listed(text: str) -> list[dict]:
    """The cameras and microphones in ffmpeg's list: id (how it is opened), kind (sound, heat, camera or mic) and name."""
    found, word = [], None
    for line in text.splitlines() if "AVFoundation" in text else []:  # a Mac: first the cameras, then the microphones
        if head := re.search(r"AVFoundation (video|audio) devices:", line):
            word = head[1]
        elif word and (d := re.search(r"\] \[\d+\] (.+)", line)) and not d[1].startswith("Capture screen"):
            kind, name = KNOWN.get(d[1], ("camera", d[1])) if word == "video" else ("mic", d[1])
            found.append({"id": d[1], "kind": kind, "name": name})
    for name, kinds, rest in re.findall(r'"([^"\n]+)" \(([a-z, ]+)\)([^\n]*\n[^\n]*Alternative name "[^"\n]+")?', text):
        other = re.search(r'Alternative name "([^"]+)"', rest)
        for word in kinds.split(", "):
            if word in ("video", "audio"):
                kind, name = KNOWN.get(name, ("camera", name)) if word == "video" else ("mic", name)
                found.append({"id": other[1] if other else name, "kind": kind, "name": name})
    return found


def devices() -> list[dict]:
    """What the system lists now. Opens none of them."""
    r = subprocess.run([ffmpeg(), "-hide_banner", "-f", GRAB, "-list_devices", "true", "-i", "" if MAC else "dummy"], stdin=subprocess.DEVNULL,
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
    if len(out) == 1 and not out["mics"]:
        raise ValueError("choose a camera or a microphone")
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


class Stream:
    """What comes from one device. It is only passed on, until keep() gives it a file: from then on it is also written there.
    What came in the last `past` seconds waits in memory, so that a file can begin before Record was pressed."""

    file, past, packs = None, 0.0, False  # packs: what waits is made smaller, to use less memory

    def begin(self):
        self.waiting, self.times, self.first = deque(), [], threading.Event()
        self.t = threading.Thread(target=self._run, daemon=True)
        self.t.start()

    def keep(self, file):
        self.file = file

    def arrived(self, piece: bytes) -> float:
        """Called for each whole picture, frame or piece of sound."""
        t = time.monotonic()
        self.first.set()
        if self.file or self.past:
            pack = self.packs and not self.file
            self.waiting.append((t, zlib.compress(piece, 1) if pack else piece, pack))
        if self.file:
            self.write(8)  # a few at a time, so that a long past does not hold up what comes now
        else:
            forget(self.waiting, t - self.past)
        return t

    def write(self, most: int):
        while self.waiting and most:
            t, piece, packed = self.waiting.popleft()
            self.times.append(t)
            self.put(t, zlib.decompress(piece) if packed else piece)
            most -= 1

    def put(self, t: float, piece: bytes):
        self.file.write(piece)

    def finish(self):
        if self.file:
            self.write(-1)
            self.file.close()


def forget(waiting: deque, before: float):
    while waiting and waiting[0][0] < before:
        waiting.popleft()


class Camera(Stream):
    """A camera or microphone through ffmpeg. `ways` are ffmpeg's input options, tried one after the other until data comes.
    `output` are its output options, on_data gets the bytes of its pipe."""

    def __init__(self, ways: list[list[str]], output: list[str]):
        self.ways, self.output, self.closed, self.p = ways, output, False, None
        self.begin()

    def _run(self):
        for way in self.ways:
            if self.first.is_set() or self.closed:
                return
            self.p = subprocess.Popen([ffmpeg(), "-v", "error", "-y", "-f", GRAB, *way, *self.output], stdin=subprocess.PIPE, stdout=subprocess.PIPE, bufsize=0, creationflags=HIDDEN)
            while piece := self.p.stdout.read(65536):
                self.on_data(piece)

    def close(self):
        self.closed = True
        if self.p:
            try:
                self.p.stdin.write(b"q")
                self.p.wait(5)
            except (OSError, subprocess.TimeoutExpired):
                self.p.kill()
        self.t.join(5)
        self.finish()


LOOK, WATCH = 600, 7200  # seconds that everything is shown at most before Record is pressed, and while an alarm waits. So nothing stays on by mistake
LIMIT = ["-t", str(WATCH + fc.MAX_SECONDS + 30)]


class PictureStream(Stream):
    """Whole JPEG pictures: to the page, and to a .mjpeg file."""

    ending = ".mjpeg"

    def take(self, picture: bytes):
        self.arrived(picture)
        self.on_item(picture)


class MicStream(Stream):
    """Sound of one microphone, 16 bit. It also finds out when the first sample of the file was heard."""

    ending, n, start, odd = ".wav", 0, None, b""

    def keep(self, file):
        w = wave.open(file, "wb")
        w.setparams((1, 2, MIC_RATE, 0, "NONE", ""))
        w.under = file
        super().keep(w)

    def take(self, piece: bytes):
        piece = self.odd + piece
        whole = len(piece) & ~1
        piece, self.odd = piece[:whole], piece[whole:]
        if not piece:
            return
        self.arrived(piece)
        self.on_item(piece)

    def put(self, t, piece):
        self.file.writeframesraw(piece)
        self.n += len(piece) // 2
        start = t - self.n / MIC_RATE
        self.start = start if self.start is None else min(start, self.start)  # the piece with the least delay tells best

    def finish(self):
        super().finish()
        if self.file:
            self.file.under.close()


class HeatStream(Stream):
    """Frames of the heat camera: whole ones to a .raw file, time and picture and summary to the page."""

    ending, packs = ".raw", True

    def take(self, piece: bytes):
        self.part += piece
        while len(self.part) >= FRAME:
            f = bytes(self.part[:FRAME])
            del self.part[:FRAME]
            t = self.arrived(f)
            self.on_item(t, f[:RAW] + f[SUMMARY:SUMMARY + 16])


class Pictures(Camera, PictureStream):
    """A normal camera. The one in the sound camera sends JPEG pictures, kept as they are. Others are turned into JPEG here."""

    def __init__(self, on_item, source: dict):
        self.part, self.on_item = bytearray(), on_item
        pipe = ["-f", "mjpeg", "-flush_packets", "1", "pipe:1"]
        if source["kind"] == "sound" and not MAC:
            return super().__init__([[*BUFFER, "-vcodec", "mjpeg", "-video_size", "640x480", "-framerate", "30", *LIMIT, *opened(source)]], ["-map", "0:v", "-c", "copy", *pipe])
        super().__init__([[*BUFFER, *size, *LIMIT, *opened(source)] for size in (["-video_size", "1280x720", "-framerate", "30"], ["-video_size", "640x480", "-framerate", "30"], [])],
                         ["-map", "0:v", "-vf", "scale='min(1280,iw)':-2", "-c:v", "mjpeg", "-q:v", "4", *pipe])

    def on_data(self, piece):
        self.part += piece
        for picture in split_jpegs(self.part):
            self.take(picture)


class Mic(Camera, MicStream):
    """A microphone, opened as a normal one."""

    def __init__(self, on_item, source: dict):
        self.on_item, name = on_item, opened(source, sound=True)
        super().__init__([[*SHORT, *LIMIT, *name], [*LIMIT, *name]], ["-map", "0:a", "-ac", "1", "-ar", str(MIC_RATE), "-f", "s16le", "-flush_packets", "1", "pipe:1"])

    def on_data(self, piece):
        self.take(piece)


class Heat(Camera, HeatStream):
    """The heat camera, opened as a normal camera."""

    def __init__(self, on_item, source: dict):
        self.part, self.on_item = bytearray(), on_item
        super().__init__([[*BUFFER, "-pixel_format", "yuyv422", "-video_size", "256x344", "-framerate", "25", *LIMIT, *opened(source)]],
                         ["-map", "0:v", "-c", "rawvideo", "-pix_fmt", "yuyv422", "-fps_mode", "passthrough", "-f", "rawvideo", "-flush_packets", "1", "pipe:1"])

    def on_data(self, piece):
        self.take(piece)


class Pretend(Stream):
    """Something recorded before, played round and round as if it came from a device. Nothing is opened."""

    source: Path

    def __init__(self, on_item, source: dict):
        self.part, self.on_item, self.halt = bytearray(), on_item, threading.Event()
        self.begin()

    def _run(self):
        pieces, rate = self.pieces()
        begin, i = time.monotonic(), 0
        while not self.halt.wait(max(0, begin + i / rate - time.monotonic())):
            self.take(pieces[i % len(pieces)])
            i += 1

    def close(self):
        self.halt.set()
        self.t.join(5)
        self.finish()


class PretendHeat(Pretend, HeatStream):
    def pieces(self):
        raw = self.source.read_bytes()
        return [raw[i:i + FRAME] for i in range(0, len(raw) - FRAME + 1, FRAME)], 25


class PretendPictures(Pretend, PictureStream):
    def pieces(self):
        return pictures_in(self.source.read_bytes()), 30


class PretendMic(Pretend, MicStream):
    """source: a .wav with one channel, 16 bit, 48 kHz."""

    def pieces(self):
        with wave.open(str(self.source)) as w:
            b = w.readframes(w.getnframes())
        step = MIC_RATE // 20 * 2
        return [b[i:i + step] for i in range(0, len(b) - step + 1, step)], 20


class SoundFile:
    """What is kept of the sound camera. It begins with a whole packet."""

    AUDIO, SIZE = b"KG\x11", 1604  # a packet with sound, and its length. A zero may follow it

    def __init__(self):
        self.raw, self.times, self.found = bytearray(), [], False

    def take(self, piece: bytes, t: float):
        self.raw += piece
        if not self.found:
            at = self.raw.find(self.AUDIO)
            while at >= 0 and len(self.raw) > at + self.SIZE + 3:  # these bytes can also be in the middle of a packet
                after = at + self.SIZE + (self.raw[at + self.SIZE] == 0)
                if self.raw[after:after + 2] == b"KG":
                    self.found = True
                    del self.raw[:at]
                    piece = self.raw
                    break
                at = self.raw.find(self.AUDIO, at + 1)
        if self.found:
            self.times.append((t, len(piece)))


def device(seconds, band, **callbacks):
    return fc.capture(fc.Link(), seconds, band, keep=False, **callbacks)


def pretend(file: Path):
    """A recording played back as if it were the device. Nothing is sent anywhere."""
    def run(seconds, band, on_data, new_band, on_info, stop):
        raw, info = file.read_bytes(), json.loads(file.with_suffix(".json").read_text())
        info = {k: v for k, v in info.items() if not k.endswith("_times")} | {"band": list(band), "band_changes": [], "pretend": True}
        on_info(info)
        begin, at, rate = time.monotonic(), 0, 1_680_000
        while (t := time.monotonic() - begin) < seconds and not stop():
            if b := new_band():
                info["band_changes"].append([round(t, 3), *b])
            while (end := int(t * rate)) > at:  # round and round
                piece = raw[at % len(raw):][:end - at]
                on_data(piece)
                at += len(piece)
            time.sleep(0.02)
        return info, b""
    return run


class Live:
    """First everything is shown, then kept from record() on, with the last seconds before it if they were asked for."""

    past, watching = 0.0, False

    def __init__(self, folder: Path, source=device, pictures=Pictures, heat=Heat, mic=Mic, devices=devices):
        self.folder, self.source, self.pictures, self.heat, self.mic, self.devices = folder, source, pictures, heat, mic, devices
        self.lock, self.thread, self.out = threading.Lock(), None, None

    def running(self) -> bool:
        return bool(self.thread and self.thread.is_alive())

    def start(self, band, use: dict) -> queue.Queue:
        """use: the ids of the chosen devices, {sound, heat, camera, mics: []}."""
        band = check_band(band)
        if not isinstance(use, dict):
            raise ValueError("choose what to record")
        with self.lock:
            if self.thread:
                self.thread.join(8 if self.halt.is_set() else 0)  # the one before is just closing its devices
            if self.running():
                raise RuntimeError("a recording is already running")
            use = choose(self.devices(), use)
            self.out, self.bands, self.halt, self.seconds = queue.Queue(), queue.Queue(), threading.Event(), None
            self.thread = threading.Thread(target=self._run, args=(band, use))
            self.thread.start()
            return self.out

    def prepare(self, past, watching):
        """past: how many of the newest seconds wait in memory for Record. watching: an alarm may press Record, so it can stay open for longer."""
        past = float(past)
        if not 0 <= past <= fc.MAX_SECONDS:
            raise ValueError(f"at most {fc.MAX_SECONDS} s before")
        self.past, self.watching = past, bool(watching)

    def record(self, seconds):
        """Keep what comes from now on."""
        seconds = float(seconds)
        if not 0 < seconds <= fc.MAX_SECONDS:
            raise ValueError(f"at most {fc.MAX_SECONDS} s")
        if not self.running() or self.halt.is_set():
            raise RuntimeError("nothing is open to record from")
        if self.seconds:
            raise RuntimeError("a recording is already running")
        self.seconds = seconds

    def set_band(self, band):
        band = check_band(band)
        if not self.running():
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

    def _run(self, band, use):
        out, cams, mics, end = self.out, {}, [], {}
        zero = begun = file = sound = None  # zero: the second 0 of what the page gets now. begun: the same for the first one
        names = {k: use[k]["name"] for k in ("sound", "heat", "camera") if k in use}
        heard = [{"id": f"a{i + 1}", "kind": "audio", "name": m["name"]} for i, m in enumerate(use["mics"])]
        missing = busy = None  # busy: which one gave nothing, most likely because another program has it
        told, waiting = {}, deque()  # waiting: the newest pieces of the sound camera

        def on_frame(t, data):
            if zero is not None:
                out.put((HEAT, struct.pack("<d", t - zero) + data))

        def to_page(i):
            return lambda piece: out.put((MIC, bytes([i]) + piece)) if zero is not None else None

        def on_data(piece):
            piece, t = bytes(piece), time.monotonic()
            if sound:
                sound.take(piece, t)
            elif self.past:
                waiting.append((t, piece))
            forget(waiting, t - self.past)
            out.put((SOUND, piece))

        def on_info(info):
            nonlocal zero, begun, told
            told = {k: v for k, v in info.items() if k != "positions"} | {"seconds_max": self.seconds, "parts": sorted(names), "streams": heard, "recording": file is not None} | ({"missing": missing, "busy": busy} if missing else {})
            zero = time.monotonic()
            begun = begun or zero
            out.put((INFO, json.dumps(told).encode()))

        def over() -> bool:
            """Asked again and again, in between the pieces of sound."""
            nonlocal file, sound
            if self.halt.is_set():
                return True
            for c in (*cams.values(), *mics):
                c.past = self.past
            if gone := [which for cam, which in waited if not cam.t.is_alive()]:
                if file is None:
                    raise RuntimeError(f"nothing comes from {gone[0]} any more")
                return True  # what was recorded until now is saved
            if file is None and self.seconds:
                file = self.folder / "live" / "raw" / datetime.now().strftime("%Y%m%d-%H%M%S")
                file.parent.mkdir(parents=True, exist_ok=True)
                oldest = [q[0][0] for q in (waiting, *(c.waiting for c in (*cams.values(), *mics))) if self.past and q]
                told["before"] = round(max(0, time.monotonic() - min(oldest)), 1) if oldest else 0  # seconds that come first in the file
                for c, ending in [*((c, c.ending) for c in cams.values()), *((m, f".a{i + 1}{m.ending}") for i, m in enumerate(mics))]:
                    c.keep(open(f"{file}{ending}", "wb"))
                if "sound" in use:
                    sound = SoundFile()
                    for t, piece in waiting:
                        sound.take(piece, t)
                    waiting.clear()
                on_info(told)
            return time.monotonic() - zero >= (self.seconds if file else WATCH if self.watching else LOOK)

        try:
            # All of these must work before anything is sent to the sound camera.
            if "heat" in use:
                cams["heat_times"] = self.heat(on_frame, use["heat"])
            if "camera" in use:
                cams["camera_times"] = self.pictures(lambda p: out.put((PICTURE, p)) if zero is not None else None, use["camera"])
            for i, m in enumerate(use["mics"]):
                mics.append(self.mic(to_page(i), m))
            waited, until = [*((cams[k], names[w]) for k, w in (("heat_times", "heat"), ("camera_times", "camera")) if k in cams), *zip(mics, (m["name"] for m in heard))], time.monotonic() + 12
            for cam, which in waited[:]:
                while not cam.first.wait(0.05) and not self.halt.is_set():
                    if time.monotonic() < until and cam.t.is_alive():
                        continue
                    missing = f"nothing came from {which}. Is another program using it?"
                    busy = "mic" if cam in mics else next(k for k, c in cams.items() if c is cam).removesuffix("_times")
                    if cam in mics and cam is not mics[-1] or len(waited) == 1 and "sound" not in use:
                        raise RuntimeError(missing)  # the numbers of the other microphones must stay right
                    # It is left out and named. The others are shown.
                    cam.close()
                    waited.remove((cam, which))
                    if cam in mics:
                        mics.pop()
                        heard.pop()
                    else:
                        key = next(k for k, c in cams.items() if c is cam)
                        del cams[key], names[key.removesuffix("_times")]
                    break
            info = {}
            if self.halt.is_set():
                pass
            elif "sound" in use:
                info, _ = self.source(WATCH + fc.MAX_SECONDS, band, on_data=on_data, new_band=self._new_band, on_info=on_info, stop=over)
            else:
                on_info({})
                while not over():
                    self.halt.wait(0.02)
            if file is not None:
                for cam in [*cams.values(), *mics]:
                    cam.close()
                none = [(cam, which) for cam, which in waited if not cam.times]  # no data since Record was pressed
                first = min([zero, *(cam.times[0] for cam, _ in waited if cam.times), *(t for t, _ in (sound.times[:1] if sound else []))])
                info["seconds"] = round(time.monotonic() - first, 3)
                if zero - first > 0.5:
                    info["before"] = round(zero - first, 3)  # when Record was pressed
                if none and len(none) == len(waited) and not sound:
                    raise RuntimeError(f"nothing came from {none[0][1]}")
                if sound:
                    if not sound.found:
                        raise RuntimeError("the sound camera sent no sound")
                    Path(f"{file}.bin").write_bytes(fc.redact(bytes(sound.raw)))
                    info["sound_times"] = sound.times
                    late, changes = sound.times[0][0] - begun, info.pop("band_changes", [])  # seconds count from the first one kept
                    if before := [b for t, *b in changes if t <= late]:
                        info["band"] = before[-1]
                    if after := [[round(t - late, 3), *b] for t, *b in changes if t > late]:
                        info["band_changes"] = after
                info |= {key: cam.times[:] for key, cam in cams.items()} | {"recorded_with": names}
                if mics:
                    info["streams"] = [h | {"start": m.start} for h, m in zip(heard, mics)]
                Path(f"{file}.json").write_text(json.dumps(info))
                end = {"name": f"live/{file.name}"}
            elif not self.halt.is_set():
                end = {"error": f"it was open for {(WATCH if self.watching else LOOK) // 60} minutes without recording"}
        except Exception as e:  # told to the person in the app
            end = {"error": str(e)} | ({"busy": busy} if busy and str(e) == missing else {})
        finally:
            for cam in [*cams.values(), *mics]:
                cam.close()
            out.put((END, json.dumps(end).encode()))


def frame(kind: int, body: bytes) -> bytes:
    return bytes([kind]) + len(body).to_bytes(4, "little") + body
