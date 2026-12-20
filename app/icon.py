"""Makes app/icon.ico from two pictures: python app/icon.py small.png big.png

Windows reads the sizes up to 128 only as plain bitmaps, and electron-builder's own conversion stores
them as PNG: the program then shows a generic icon. The small picture is used up to 48 pixels. Needs ffmpeg.
"""
import os
import struct
import subprocess
import sys

small, big = sys.argv[1:3]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "icon.ico")


def scaled(file, n, *form):
    # alpha is multiplied in before scaling, so the edge does not turn dark or light
    chain = f"format=gbrap,premultiply=inplace=1,scale={n}:{n}:flags=area,unpremultiply=inplace=1,format={form[0]}"
    return subprocess.run(["ffmpeg", "-v", "error", "-i", file, "-vf", chain, "-frames:v", "1", *form[1:], "-"], check=True, stdout=subprocess.PIPE).stdout


images = []
for n in (16, 20, 24, 32, 40, 48, 64, 128):
    raw = scaled(small if n <= 48 else big, n, "bgra", "-f", "rawvideo")
    rows = [raw[y * n * 4:(y + 1) * n * 4] for y in range(n)]
    wide = (n + 31) // 32 * 4
    mask = b"".join(int("".join("1" if row[x * 4 + 3] == 0 else "0" for x in range(n)).ljust(wide * 8, "0"), 2).to_bytes(wide, "big") for row in reversed(rows))
    images.append((n, struct.pack("<IiiHHIIiiII", 40, n, n * 2, 1, 32, 0, n * n * 4 + len(mask), 0, 0, 0, 0) + b"".join(reversed(rows)) + mask))
images.append((256, scaled(big, 256, "rgba", "-f", "image2pipe", "-c:v", "png")))

at = 6 + 16 * len(images)
with open(out, "wb") as f:
    f.write(struct.pack("<HHH", 0, 1, len(images)))
    for n, data in images:
        f.write(struct.pack("<BBBBHHII", n % 256, n % 256, 0, 0, 1, 32, len(data), at))
        at += len(data)
    for _, data in images:
        f.write(data)
print(out, at, "bytes")
