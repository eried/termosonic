"""Read-only USB descriptor dump for Windows. Standard library only.

Asks the Windows hub driver for descriptors (standard GET_DESCRIPTOR, as USBView does).
It never opens the device itself, sends no class or vendor request, changes no driver and
starts no stream. String 0xEE is never read. The serial number string is never read.

    python tools/usb_descriptors.py --list
    python tools/usb_descriptors.py --vid 2bdf --out FOLDER
"""
from __future__ import annotations

import argparse
import json
import struct
import sys
import uuid
from pathlib import Path

SPEEDS = {0: "low", 1: "full", 2: "high", 3: "super"}
TRANSFER = {0: "control", 1: "isochronous", 2: "bulk", 3: "interrupt"}
CLASSES = {0x01: "audio", 0x02: "cdc", 0x03: "hid", 0x06: "image", 0x08: "storage", 0x0A: "cdc-data",
           0x0E: "video", 0xE0: "wireless", 0xEF: "misc", 0xFE: "application", 0xFF: "vendor"}


# ---------------------------------------------------------------- parsing (works offline, any OS)

def _u16(b: bytes, o: int) -> int:
    return struct.unpack_from("<H", b, o)[0]


def _u32(b: bytes, o: int) -> int:
    return struct.unpack_from("<I", b, o)[0]


def _format_name(guid: bytes) -> str:
    """Media format GUIDs start with a FourCC. Show it when it is printable."""
    cc = guid[:4]
    text = cc.decode("ascii") if all(32 <= c < 127 for c in cc) else "?"
    return f"{text} {uuid.UUID(bytes_le=guid)}"


def _fps(b: bytes, count_at: int, list_at: int) -> list[float]:
    n = b[count_at]
    raw = [_u32(b, list_at + 4 * i) for i in range(n or 3) if list_at + 4 * i + 4 <= len(b)]
    return [round(1e7 / v, 3) for v in raw if v]


def _video_control(b: bytes) -> dict:
    s = b[2]
    if s == 1:
        return {"kind": "vc-header", "uvc": f"{b[4]:x}.{b[3]:02x}"}
    if s == 2:
        return {"kind": "input-terminal", "id": b[3], "type": f"0x{_u16(b, 4):04x}"}
    if s == 3:
        return {"kind": "output-terminal", "id": b[3], "type": f"0x{_u16(b, 4):04x}"}
    if s == 5:
        return {"kind": "processing-unit", "id": b[3]}
    if s == 6:
        pins = b[21]
        size = b[22 + pins]
        return {"kind": "extension-unit", "id": b[3], "guid": str(uuid.UUID(bytes_le=b[4:20])),
                "num_controls": b[20], "controls_bitmap": b[23 + pins:23 + pins + size].hex()}
    return {"kind": f"vc-subtype-0x{s:02x}"}


def _video_streaming(b: bytes) -> dict:
    s = b[2]
    if s == 1:
        return {"kind": "vs-input-header", "endpoint": f"0x{b[6]:02x}"}
    if s == 4:
        return {"kind": "format", "index": b[3], "format": _format_name(b[5:21]), "bits": b[21]}
    if s == 6:
        return {"kind": "format", "index": b[3], "format": "MJPEG"}
    if s == 0x10:
        return {"kind": "format", "index": b[3], "format": _format_name(b[5:21]) + " (frame-based)"}
    if s in (5, 7):
        return {"kind": "frame", "index": b[3], "width": _u16(b, 5), "height": _u16(b, 7),
                "max_frame_bytes": _u32(b, 17), "fps": _fps(b, 25, 26)}
    if s == 0x11:
        return {"kind": "frame", "index": b[3], "width": _u16(b, 5), "height": _u16(b, 7), "fps": _fps(b, 21, 26)}
    return {"kind": f"vs-subtype-0x{s:02x}"}


def _audio(b: bytes, subclass: int, protocol: int) -> dict:
    s = b[2]
    if subclass == 2 and s == 1 and protocol == 0x20:
        return {"kind": "uac2-stream", "channels": b[10]}
    if subclass == 2 and s == 2:
        if protocol == 0x20:
            return {"kind": "uac2-format", "bytes_per_sample": b[4], "bits": b[5]}
        n = b[7]
        rates = [int.from_bytes(b[8 + 3 * i:11 + 3 * i], "little") for i in range(n or 2)]
        return {"kind": "uac1-format", "channels": b[4], "bits": b[6],
                "rates_hz" if n else "rate_range_hz": rates}
    return {"kind": f"{'as' if subclass == 2 else 'ac'}-subtype-0x{s:02x}"}


def _endpoint(b: bytes) -> dict:
    size = _u16(b, 4)
    return {"address": f"0x{b[2]:02x}", "direction": "in" if b[2] & 0x80 else "out",
            "transfer": TRANSFER[b[3] & 3], "max_packet": size & 0x7FF,
            "packets_per_microframe": ((size >> 11) & 3) + 1, "interval": b[6]}


def parse_config(raw: bytes) -> dict:
    """Turn a full configuration descriptor into a dict. Unknown parts are kept as hex."""
    out = {"total_length": _u16(raw, 2), "num_interfaces": raw[4], "max_power_field": raw[8],
           "associations": [], "interfaces": [], "warnings": []}
    itf: dict | None = None
    pos = raw[0]
    while pos + 2 <= len(raw):
        length, kind = raw[pos], raw[pos + 1]
        if length < 2 or pos + length > len(raw):
            out["warnings"].append(f"bad descriptor length {length} at offset {pos}")
            break
        b = raw[pos:pos + length]
        pos += length
        try:
            if kind == 0x0B:
                out["associations"].append({"first": b[2], "count": b[3], "class": CLASSES.get(b[4], f"0x{b[4]:02x}")})
            elif kind == 0x04:
                itf = {"number": b[2], "alternate": b[3], "class": CLASSES.get(b[5], f"0x{b[5]:02x}"),
                       "class_code": f"{b[5]:02x}/{b[6]:02x}/{b[7]:02x}", "name_index": b[8],
                       "endpoints": [], "details": [], "_c": (b[5], b[6], b[7])}
                out["interfaces"].append(itf)
            elif kind == 0x05 and itf is not None:
                itf["endpoints"].append(_endpoint(b))
            elif kind == 0x24 and itf is not None:
                c, sub, proto = itf["_c"]
                if c == 0x0E and sub == 1:
                    d = _video_control(b)
                elif c == 0x0E and sub == 2:
                    d = _video_streaming(b)
                elif c == 0x01:
                    d = _audio(b, sub, proto)
                else:
                    d = {"kind": "class-specific", "hex": b.hex()}
                itf["details"].append(d)
            elif itf is not None:
                itf["details"].append({"kind": f"descriptor-0x{kind:02x}", "hex": b.hex()})
        except (IndexError, struct.error):
            out["warnings"].append(f"could not decode type 0x{kind:02x}: {b.hex()}")
    for i in out["interfaces"]:
        del i["_c"]
    return out


def parse_device(raw: bytes) -> dict:
    return {"usb": f"{raw[3]:x}.{raw[2]:02x}", "vid": f"{_u16(raw, 8):04x}", "pid": f"{_u16(raw, 10):04x}",
            "bcd_device": f"{raw[13]:x}.{raw[12]:02x}", "class_code": f"{raw[4]:02x}/{raw[5]:02x}/{raw[6]:02x}",
            "manufacturer_index": raw[14], "product_index": raw[15], "has_serial": raw[16] != 0,
            "num_configurations": raw[17]}


def to_text(dev: dict) -> str:
    d = dev["device"]
    lines = [f"{d['vid']}:{d['pid']}  USB {d['usb']}  bcdDevice {d['bcd_device']}  speed {dev['speed']}",
             f"strings: {dev['strings']}", f"has serial number: {d['has_serial']} (value never read)"]
    for c in dev["configurations"]:
        lines.append(f"configuration: {c['num_interfaces']} interfaces, {c['total_length']} bytes")
        for i in c["interfaces"]:
            lines.append(f"  interface {i['number']} alt {i['alternate']}: {i['class']} {i['class_code']}")
            for x in i["details"]:
                lines.append("    " + ", ".join(f"{k}={v}" for k, v in x.items()))
            for e in i["endpoints"]:
                lines.append(f"    endpoint {e['address']} {e['direction']} {e['transfer']} "
                             f"{e['max_packet']}x{e['packets_per_microframe']} interval {e['interval']}")
        lines += [f"  WARNING {w}" for w in c["warnings"]]
    return "\n".join(lines)


# ---------------------------------------------------------------- Windows access

def _hub_paths() -> list[str]:
    import ctypes
    from ctypes import wintypes as w

    class GUID(ctypes.Structure):
        _fields_ = [("a", w.DWORD), ("b", w.WORD), ("c", w.WORD), ("d", ctypes.c_ubyte * 8)]

    class IfData(ctypes.Structure):
        _fields_ = [("cbSize", w.DWORD), ("guid", GUID), ("flags", w.DWORD), ("reserved", ctypes.c_void_p)]

    api = ctypes.WinDLL("setupapi", use_last_error=True)
    api.SetupDiGetClassDevsW.restype = ctypes.c_void_p
    api.SetupDiGetClassDevsW.argtypes = [ctypes.POINTER(GUID), w.LPCWSTR, w.HWND, w.DWORD]
    api.SetupDiEnumDeviceInterfaces.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.POINTER(GUID), w.DWORD,
                                                ctypes.POINTER(IfData)]
    api.SetupDiGetDeviceInterfaceDetailW.argtypes = [ctypes.c_void_p, ctypes.POINTER(IfData), ctypes.c_void_p,
                                                     w.DWORD, ctypes.POINTER(w.DWORD), ctypes.c_void_p]
    api.SetupDiDestroyDeviceInfoList.argtypes = [ctypes.c_void_p]
    guid = GUID.from_buffer_copy(uuid.UUID("f18a0e88-c30c-11d0-8815-00a0c906bed8").bytes_le)
    info = api.SetupDiGetClassDevsW(ctypes.byref(guid), None, None, 0x12)  # present + device interface
    paths, n = [], 0
    while True:
        item = IfData()
        item.cbSize = ctypes.sizeof(IfData)
        if not api.SetupDiEnumDeviceInterfaces(info, None, ctypes.byref(guid), n, ctypes.byref(item)):
            break
        n += 1
        need = w.DWORD()
        api.SetupDiGetDeviceInterfaceDetailW(info, ctypes.byref(item), None, 0, ctypes.byref(need), None)
        buf = ctypes.create_string_buffer(need.value)
        struct.pack_into("<I", buf, 0, 8 if ctypes.sizeof(ctypes.c_void_p) == 8 else 6)
        if api.SetupDiGetDeviceInterfaceDetailW(info, ctypes.byref(item), buf, need, None, None):
            paths.append(ctypes.wstring_at(ctypes.addressof(buf) + 4))
    api.SetupDiDestroyDeviceInfoList(info)
    return paths


class _Hub:
    NODE_INFO, DESCRIPTOR, CONNECTION, CONNECTION_V2 = 0x220408, 0x220410, 0x220448, 0x22045C

    def __init__(self, path: str):
        import ctypes
        from ctypes import wintypes as w
        self.ct, self.w = ctypes, w
        self.k = ctypes.WinDLL("kernel32", use_last_error=True)
        self.k.CreateFileW.restype = ctypes.c_void_p
        self.k.CreateFileW.argtypes = [w.LPCWSTR, w.DWORD, w.DWORD, ctypes.c_void_p, w.DWORD, w.DWORD, ctypes.c_void_p]
        self.k.DeviceIoControl.argtypes = [ctypes.c_void_p, w.DWORD, ctypes.c_void_p, w.DWORD, ctypes.c_void_p,
                                           w.DWORD, ctypes.POINTER(w.DWORD), ctypes.c_void_p]
        self.k.CloseHandle.argtypes = [ctypes.c_void_p]
        self.h = self.k.CreateFileW(path, 0x40000000, 2, None, 3, 0, None)
        if self.h == ctypes.c_void_p(-1).value:
            raise OSError(ctypes.get_last_error(), "cannot open hub")

    def close(self):
        self.k.CloseHandle(self.h)

    def ioctl(self, code: int, data: bytes) -> bytes:
        buf = self.ct.create_string_buffer(data, len(data))
        got = self.w.DWORD()
        if not self.k.DeviceIoControl(self.h, code, buf, len(data), buf, len(data), self.ct.byref(got), None):
            raise OSError(self.ct.get_last_error(), "hub request failed")
        return buf.raw[:got.value]

    def ports(self) -> int:
        return self.ioctl(self.NODE_INFO, bytes(76))[6]

    def descriptor(self, port: int, kind: int, index: int, lang: int, size: int) -> bytes:
        assert kind in (2, 3), "only configuration and string descriptors"
        assert not (kind == 3 and index == 0xEE), "string 0xEE is never read"
        head = struct.pack("<IBBHHH", port, 0x80, 6, (kind << 8) | index, lang, size)
        return self.ioctl(self.DESCRIPTOR, head + bytes(size))[12:]


def connected() -> list[tuple[str, int, bytes, int]]:
    """(hub path, port, device descriptor, speed code) for every attached non-hub device."""
    found = []
    for path in _hub_paths():
        try:
            hub = _Hub(path)
        except OSError:
            continue
        try:
            for port in range(1, hub.ports() + 1):
                try:
                    c = hub.ioctl(hub.CONNECTION, struct.pack("<I", port) + bytes(31 + 11 * 30))
                except OSError:
                    continue
                if _u32(c, 31) == 1 and not c[24]:
                    found.append((path, port, c[4:22], c[23]))
        finally:
            hub.close()
    return found


def read_device(path: str, port: int, raw_dev: bytes, speed: int) -> tuple[dict, list[bytes]]:
    hub = _Hub(path)
    try:
        try:
            v2 = hub.ioctl(hub.CONNECTION_V2, struct.pack("<IIII", port, 16, 7, 0))
            if _u32(v2, 12) & 1:
                speed = 3
        except OSError:
            pass
        dev = parse_device(raw_dev)
        raws = []
        for n in range(dev["num_configurations"]):
            total = _u16(hub.descriptor(port, 2, n, 0, 9), 2)
            raws.append(hub.descriptor(port, 2, n, 0, total))
        configs = [parse_config(r) for r in raws]
        wanted = {dev["manufacturer_index"], dev["product_index"]}
        wanted |= {i["name_index"] for c in configs for i in c["interfaces"]}
        wanted -= {0, raw_dev[16], 0xEE}  # never the serial number
        strings: dict[str, str] = {}
        if wanted:
            try:
                lang = _u16(hub.descriptor(port, 3, 0, 0, 255), 2)
            except (OSError, struct.error):
                lang = 0x0409
            for i in sorted(wanted):
                try:
                    s = hub.descriptor(port, 3, i, lang, 255)
                    strings[str(i)] = s[2:s[0]].decode("utf-16-le", "replace")
                except (OSError, IndexError) as e:
                    strings[str(i)] = f"<not readable: {e}>"
        return {"device": dev, "speed": SPEEDS.get(speed, str(speed)), "strings": strings,
                "configurations": configs}, raws
    finally:
        hub.close()


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Read-only USB descriptor dump")
    ap.add_argument("--list", action="store_true", help="list VID:PID of attached devices and stop")
    ap.add_argument("--vid", help="vendor ID in hex, for example 2bdf")
    ap.add_argument("--pid", help="product ID in hex")
    ap.add_argument("--out", type=Path, help="folder for the text, JSON and raw files")
    a = ap.parse_args(argv)
    devices = connected()
    if a.list:
        for _, _, d, s in devices:
            p = parse_device(d)
            print(f"{p['vid']}:{p['pid']}  bcdDevice {p['bcd_device']}  {SPEEDS.get(s, s)}")
        return 0
    if not a.vid:
        ap.error("--vid is required. It keeps other devices out of the dump")
    hits = [d for d in devices if _u16(d[2], 8) == int(a.vid, 16) and (not a.pid or _u16(d[2], 10) == int(a.pid, 16))]
    if not hits:
        print("no matching device", file=sys.stderr)
        return 1
    for n, hit in enumerate(hits, 1):
        dev, raws = read_device(*hit)
        print(to_text(dev))
        if a.out:
            a.out.mkdir(parents=True, exist_ok=True)
            stem = f"descriptors-{n}"
            (a.out / f"{stem}.txt").write_text(to_text(dev) + "\n", encoding="utf-8")
            (a.out / f"{stem}.json").write_text(json.dumps(dev, indent=1, ensure_ascii=False), encoding="utf-8")
            for c, raw in enumerate(raws):
                (a.out / f"{stem}-config{c}.bin").write_bytes(raw)
    return 0


if __name__ == "__main__":
    sys.exit(main())
