package app.termosonic;

import java.util.Arrays;

/** Puts together the pictures of a USB camera that sends them in bulk. USB Video Class 1.1. No Android in here, so it can be tested on a PC. */
final class Uvc {
    interface Whole { void picture(byte[] b); }

    private final byte[] picture;
    private final Whole whole;
    private int n, id = -1;
    private boolean bad;

    Uvc(int size, Whole whole) { picture = new byte[size]; this.whole = whole; }

    /** One transfer: a short head, then a part of a picture. Pictures that are not whole are left out. */
    void transfer(byte[] b, int length) {
        int head = length > 1 ? b[0] & 255 : 0;
        if (head < 2 || head > length) return;
        int flags = b[1] & 255, now = flags & 1;
        if (id != now) { end(); id = now; } // the bit changes with each picture
        if ((flags & 0x40) != 0) bad = true;
        int k = length - head;
        if (n + k > picture.length) bad = true; else { System.arraycopy(b, head, picture, n, k); n += k; }
        if ((flags & 2) != 0) { end(); id = now ^ 1; } // the last part was marked
    }

    private void end() {
        if (!bad && n == picture.length) whole.picture(picture.clone());
        n = 0;
        bad = false;
    }

    /** Finds an uncompressed picture of this size in the descriptors: {format, frame, time per picture in 100 ns}, or null. */
    static int[] find(byte[] d, int width, int height) {
        int format = -1;
        for (int i = 0; i + 2 < d.length && (d[i] & 255) > 2; i += d[i] & 255) {
            int size = d[i] & 255;
            if (i + size > d.length || d[i + 1] != 0x24) continue; // only those of the video part
            if (d[i + 2] == 4 && size >= 27) format = d[i + 5] == 'Y' && d[i + 6] == 'U' && d[i + 7] == 'Y' && d[i + 8] == '2' ? d[i + 3] & 255 : -1;
            else if (d[i + 2] == 6) format = -1;
            else if (d[i + 2] == 5 && format > 0 && size >= 26 && u16(d, i + 5) == width && u16(d, i + 7) == height) return new int[]{format, d[i + 3] & 255, u32(d, i + 21)};
        }
        return null;
    }

    /** What is asked of the camera: this format, this size, this pace. */
    static byte[] ask(int[] f) {
        byte[] p = new byte[34];
        p[0] = 1;
        p[2] = (byte) f[0];
        p[3] = (byte) f[1];
        for (int i = 0; i < 4; i++) p[4 + i] = (byte) (f[2] >> 8 * i);
        return p;
    }

    static int pictureSize(byte[] p) { return u32(p, 18); }
    static int transferSize(byte[] p) { return u32(p, 22); }
    static boolean same(byte[] asked, byte[] got) { return Arrays.equals(Arrays.copyOfRange(asked, 2, 4), Arrays.copyOfRange(got, 2, 4)); }
    private static int u16(byte[] b, int i) { return b[i] & 255 | (b[i + 1] & 255) << 8; }
    private static int u32(byte[] b, int i) { return u16(b, i) | u16(b, i + 2) << 16; }
}
