package app.termosonic;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Random;

/** Runs on a PC: the pictures of a USB camera are cut into transfers as a camera does it, and must come out whole. Started by test_android.py. */
public final class UvcTest {
    private static final int SIZE = 176128;

    private static void check(boolean good, String what) { if (!good) throw new AssertionError(what); }

    private static List<byte[]> through(List<byte[]> transfers) {
        List<byte[]> got = new ArrayList<>();
        Uvc u = new Uvc(SIZE, got::add);
        for (byte[] t : transfers) u.transfer(t, t.length);
        return got;
    }

    /** head + data transfers of at most `most` bytes; the picture bit changes each time, the last one is marked if `marks`. */
    private static List<byte[]> cut(List<byte[]> pictures, int most, boolean marks) {
        List<byte[]> out = new ArrayList<>();
        int id = 0;
        for (byte[] p : pictures) {
            for (int at = 0; at < p.length; ) {
                int k = Math.min(most - 12, p.length - at);
                byte[] t = new byte[12 + k];
                t[0] = 12;
                t[1] = (byte) (0x80 | id | (marks && at + k == p.length ? 2 : 0));
                System.arraycopy(p, at, t, 12, k);
                out.add(t);
                at += k;
            }
            id ^= 1;
        }
        return out;
    }

    public static void main(String[] a) {
        Random r = new Random(1);
        List<byte[]> pictures = new ArrayList<>();
        for (int i = 0; i < 5; i++) { byte[] p = new byte[SIZE]; r.nextBytes(p); pictures.add(p); }
        for (int most : new int[]{512, 16384, SIZE + 12, 1 << 20}) {
            List<byte[]> got = through(cut(pictures, most, true));
            check(got.size() == 5, most + ": " + got.size());
            for (int i = 0; i < 5; i++) check(Arrays.equals(got.get(i), pictures.get(i)), most + ": picture " + i);
            check(through(cut(pictures, most, false)).size() == 4, "without a mark the next picture ends the one before");
        }
        List<byte[]> t = cut(pictures, 16384, true);
        int each = t.size() / 5;
        t.remove(each + 3);
        check(through(t).size() == 4, "a picture with a hole is left out, the others stay");
        t = cut(pictures, 16384, true);
        t.get(2)[1] |= 0x40;
        check(through(t).size() == 4, "a picture that the camera calls wrong is left out");
        t = cut(pictures, 16384, true).subList(5, 5 * each);
        check(through(t).size() == 4, "it may begin in the middle of a picture");
        check(through(Arrays.asList(new byte[0], new byte[]{12}, new byte[]{40, 1, 2})).isEmpty(), "nonsense is left out");

        byte[] d = descriptors();
        check(Arrays.equals(Uvc.find(d, 256, 344), new int[]{2, 3, 400000}), "finds the measuring picture: " + Arrays.toString(Uvc.find(d, 256, 344)));
        check(Uvc.find(d, 640, 480) == null, "the size of another format does not count");
        byte[] ask = Uvc.ask(new int[]{2, 3, 400000});
        check(ask.length == 34 && ask[0] == 1 && ask[2] == 2 && ask[3] == 3 && (ask[4] & 255 | (ask[5] & 255) << 8 | ask[6] << 16) == 400000, "what is asked");
        byte[] got = ask.clone();
        got[18] = 0x00; got[19] = (byte) 0xb0; got[20] = 2;
        check(Uvc.pictureSize(got) == SIZE && Uvc.same(ask, got), "what is answered");
        got[3] = 1;
        check(!Uvc.same(ask, got), "another picture than asked for");
        System.out.println("ok");
    }

    private static byte[] descriptors() {
        java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
        o.writeBytes(new byte[]{9, 2, 0, 0, 2, 1, 0, 0, 0});
        o.writeBytes(new byte[]{11, 0x24, 6, 1, 1, 0, 0, 0, 0, 0, 0}); // MJPEG, with 640 x 480
        o.writeBytes(frame(7, 1, 640, 480));
        byte[] format = new byte[27];
        format[0] = 27; format[1] = 0x24; format[2] = 4; format[3] = 2; format[4] = 2;
        format[5] = 'Y'; format[6] = 'U'; format[7] = 'Y'; format[8] = '2';
        o.writeBytes(format);
        o.writeBytes(frame(5, 1, 256, 196));
        o.writeBytes(frame(5, 3, 256, 344));
        return o.toByteArray();
    }

    private static byte[] frame(int kind, int n, int w, int h) {
        byte[] f = new byte[30];
        f[0] = 30; f[1] = 0x24; f[2] = (byte) kind; f[3] = (byte) n;
        f[5] = (byte) w; f[6] = (byte) (w >> 8); f[7] = (byte) h; f[8] = (byte) (h >> 8);
        for (int i = 0; i < 4; i++) f[21 + i] = (byte) (400000 >> 8 * i);
        return f;
    }
}
