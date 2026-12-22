package app.termosonic;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.ImageFormat;
import android.graphics.Rect;
import android.graphics.YuvImage;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
import android.hardware.usb.UsbRequest;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.Image;
import android.media.ImageReader;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Log;
import android.util.Size;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.zip.DataFormatException;
import java.util.zip.Deflater;
import java.util.zip.Inflater;

/**
 * Shows and records with this phone: its cameras, its microphones, and a heat camera on USB. Same rules and same words to the
 * page as tools/stetho_live.py. Nothing is written until Record is pressed, by a person or by an alarm they have set.
 */
final class Live {
    /** Asks the person for a permission of Android and waits for the answer. */
    interface Asker { boolean may(String... permissions) throws InterruptedException; }

    private static final int INFO = 1, PICTURE = 3, END = 4, HEAT = 5, MIC = 6;
    private static final long LATE = 250; // ms. A picture older than this, with a newer one behind it, is not shown
    private static final int RATE = 48000, MICS = 4, FRAME = 176128, RAW = 0x18000, SUMMARY = 0x2A800, LOOK = 600, WATCH = 7200, MOST = 60;
    private static final int HEAT_VENDOR = 0x2bdf, HEAT_PRODUCT = 0x0102;
    private final Activity app;
    private final Asker asker;
    private final Recordings recordings;
    private volatile double past;
    private volatile boolean watching, halt;
    private volatile int seconds;
    private volatile Thread thread;
    private volatile Out out;

    Live(Activity app, Asker asker, Recordings recordings) { this.app = app; this.asker = asker; this.recordings = recordings; }

    private static double now() { return System.nanoTime() / 1e9; }

    // ---------- what there is ----------
    private static JSONObject device(String id, String kind, String name) throws JSONException { return new JSONObject().put("id", id).put("kind", kind).put("name", name); }

    /** What can be chosen now. Opens nothing. */
    String devices() throws JSONException {
        JSONArray all = new JSONArray();
        for (UsbDevice d : app.getSystemService(UsbManager.class).getDeviceList().values())
            if (d.getVendorId() == HEAT_VENDOR && d.getProductId() == HEAT_PRODUCT) all.put(device("usb:" + d.getDeviceName(), "heat", "Heat camera"));
        CameraManager cameras = app.getSystemService(CameraManager.class);
        try {
            int back = 0, front = 0;
            for (String id : cameras.getCameraIdList()) {
                Integer side = cameras.getCameraCharacteristics(id).get(CameraCharacteristics.LENS_FACING);
                boolean self = side != null && side == CameraCharacteristics.LENS_FACING_FRONT, other = side != null && side == CameraCharacteristics.LENS_FACING_EXTERNAL;
                int n = self ? ++front : other ? 1 : ++back;
                all.put(device("camera:" + id, "camera", (self ? "Front camera" : other ? "Camera on USB" : "Back camera") + (n > 1 ? " " + n : "")));
            }
        } catch (CameraAccessException e) { Log.w("live", "cameras", e); }
        boolean own = false;
        for (AudioDeviceInfo d : app.getSystemService(AudioManager.class).getDevices(AudioManager.GET_DEVICES_INPUTS)) {
            int t = d.getType();
            if (t == AudioDeviceInfo.TYPE_BUILTIN_MIC) { if (!own) all.put(device("mic:" + d.getId(), "mic", "Microphone")); own = true; }
            else if (t == AudioDeviceInfo.TYPE_WIRED_HEADSET) all.put(device("mic:" + d.getId(), "mic", "Headset microphone"));
            else if (t == AudioDeviceInfo.TYPE_USB_DEVICE || t == AudioDeviceInfo.TYPE_USB_HEADSET) all.put(device("mic:" + d.getId(), "mic", String.valueOf(d.getProductName())));
        }
        return all.toString();
    }

    private Map<String, JSONObject> choose(JSONObject use) throws JSONException {
        Map<String, JSONObject> by = new LinkedHashMap<>(), got = new LinkedHashMap<>();
        JSONArray there = new JSONArray(devices()), mics = use.optJSONArray("mics");
        for (int i = 0; i < there.length(); i++) by.put(there.getJSONObject(i).getString("id"), there.getJSONObject(i));
        if (mics != null && mics.length() > MICS) throw new IllegalArgumentException("at most " + MICS + " different microphones");
        Map<String, String> ask = new LinkedHashMap<>();
        for (String k : new String[]{"heat", "camera"}) if (!use.optString(k).isEmpty()) ask.put(k, use.getString(k));
        for (int i = 0; mics != null && i < mics.length(); i++) ask.put("a" + (i + 1), mics.getString(i));
        for (Map.Entry<String, String> x : ask.entrySet()) {
            JSONObject d = by.get(x.getValue());
            if (d == null) throw new IllegalArgumentException("a chosen device is not connected any more");
            if (!d.getString("kind").equals(x.getKey().startsWith("a") ? "mic" : x.getKey())) throw new IllegalArgumentException("a device was chosen for something that it is not");
            got.put(x.getKey(), d);
        }
        if (got.isEmpty()) throw new IllegalArgumentException("choose a camera or a microphone");
        return got;
    }

    // ---------- what the page asks for ----------
    /** Returns "" or what is wrong. */
    String ask(String what, JSONObject with) {
        try {
            switch (what) {
                case "start": start(with.getJSONObject("use")); break;
                case "prepare":
                    double p = with.getDouble("past");
                    if (!(p >= 0 && p <= MOST)) throw new IllegalArgumentException("at most " + MOST + " s before");
                    past = p;
                    watching = with.optBoolean("watching");
                    break;
                case "record":
                    int s = with.getInt("seconds");
                    if (s <= 0 || s > MOST) throw new IllegalArgumentException("at most " + MOST + " s");
                    if (!running() || halt) throw new IllegalStateException("nothing is open to record from");
                    if (seconds > 0) throw new IllegalStateException("a recording is already running");
                    seconds = s;
                    break;
                case "stop": stop(); break;
                case "band": break; // only a sound camera has one
                default: return "unknown";
            }
            return "";
        } catch (JSONException | RuntimeException e) { return String.valueOf(e.getMessage()); }
    }

    private boolean running() { Thread t = thread; return t != null && t.isAlive(); }

    private synchronized void start(JSONObject use) throws JSONException {
        if (running() && halt) join(thread, 8000); // the one before is just closing its devices
        if (running()) throw new IllegalStateException("a recording is already running");
        Map<String, JSONObject> chosen = choose(use);
        Out to = out = new Out();
        halt = false;
        seconds = 0;
        thread = new Thread(() -> run(chosen, to), "live");
        thread.start();
    }

    void stop() { halt = true; }

    /** What start() began, for the page to read. */
    InputStream stream() { return out; }

    /** A pipe to the page: kind, length, content, again and again until END. */
    private final class Out extends InputStream {
        private final LinkedBlockingQueue<Object[]> waiting = new LinkedBlockingQueue<>(); // the message, and when it came
        private byte[] b = new byte[0];
        private int at;
        private boolean last;
        volatile boolean open; // the page knows what will come
        // For the log: what went to the page, and what was left out because the page was behind.
        private long since = System.nanoTime(), bytes, longest; private int sent, late, full, most;

        void put(int kind, byte[]... parts) {
            boolean data = kind != INFO && kind != END;
            if (data && open && waiting.size() > 150) full++;
            if (data && (!open || waiting.size() > 150)) return; // when the page is behind, the file still gets everything
            int n = 0;
            for (byte[] p : parts) n += p.length;
            ByteBuffer all = ByteBuffer.allocate(n + 5).order(ByteOrder.LITTLE_ENDIAN).put((byte) kind).putInt(n);
            for (byte[] p : parts) all.put(p);
            waiting.add(new Object[]{all.array(), System.nanoTime()});
            most = Math.max(most, waiting.size());
            if (kind == INFO) open = true;
        }

        @Override public int read() throws IOException { byte[] one = new byte[1]; return read(one, 0, 1) < 1 ? -1 : one[0] & 255; }

        @Override public int read(byte[] to, int off, int len) throws IOException {
            if (at == b.length) {
                if (last) return -1;
                long age;
                do { // a picture that waited too long is left out: Live shows now, not a while ago
                    Object[] m;
                    try { m = waiting.take(); } catch (InterruptedException e) { throw new IOException(e); }
                    b = (byte[]) m[0]; age = (System.nanoTime() - (long) m[1]) / 1000000;
                } while ((b[0] == PICTURE || b[0] == HEAT) && age > LATE && !waiting.isEmpty() && ++late > 0);
                at = 0;
                last = b[0] == END;
                sent++; bytes += b.length; longest = Math.max(longest, age);
                long now = System.nanoTime();
                if (now - since > 2000000000L || last) {
                    Log.i("live", String.format(Locale.ROOT, "to the page in %.1f s: %d messages, %.1f MB, longest wait %d ms, most waiting %d, left out as late %d, as too many %d",
                        (now - since) / 1e9, sent, bytes / 1e6, longest, most, late, full));
                    since = now; sent = late = full = most = 0; bytes = longest = 0;
                }
            }
            int n = Math.min(len, b.length - at);
            System.arraycopy(b, at, to, off, n);
            at += n;
            return n;
        }

        @Override public void close() { if (!last && out == this) Live.this.stop(); } // the page went away
    }

    // ---------- one device ----------
    /** What comes from one device. It is only passed on, until keep() gives it a file. The newest `past` seconds wait in memory. */
    private abstract static class Stream {
        final String name, ending;
        final CountDownLatch first = new CountDownLatch(1);
        final List<Double> times = new ArrayList<>();
        private final ArrayDeque<Object[]> waiting = new ArrayDeque<>();
        volatile double past;
        volatile boolean closed, ended;
        volatile String wrong;
        boolean packs; // what waits is made smaller, to use less memory
        OutputStream file;
        File part;

        Stream(String name, String ending) { this.name = name; this.ending = ending; }

        abstract void open() throws Exception;
        abstract void shut();

        /** When the oldest piece came that still waits. */
        synchronized double oldest() { return waiting.isEmpty() ? now() : (double) waiting.peek()[0]; }

        synchronized void keep(File f) throws IOException { part = f; file = new BufferedOutputStream(new FileOutputStream(f), 1 << 18); }

        synchronized double arrived(byte[] piece) throws IOException {
            double t = now();
            first.countDown();
            if (file != null || past > 0) {
                boolean pack = packs && file == null;
                waiting.add(new Object[]{t, pack ? packed(piece) : piece, pack ? piece.length : 0});
            }
            if (file != null) write(8); // a few at a time, so that a long past does not hold up what comes now
            else while (!waiting.isEmpty() && (double) waiting.peek()[0] < t - past) waiting.poll();
            return t;
        }

        private void write(int most) throws IOException {
            for (Object[] x; most-- != 0 && (x = waiting.poll()) != null; ) {
                times.add((double) x[0]);
                put((double) x[0], (int) x[2] > 0 ? unpacked((byte[]) x[1], (int) x[2]) : (byte[]) x[1]);
            }
        }

        void put(double t, byte[] piece) throws IOException { file.write(piece); }

        synchronized void finish() throws IOException {
            if (file == null) return;
            write(-1);
            file.close();
            file = null;
        }

        final void close() { closed = true; shut(); }

        private static byte[] packed(byte[] b) {
            Deflater d = new Deflater(1);
            d.setInput(b);
            d.finish();
            ByteArrayOutputStream to = new ByteArrayOutputStream(b.length / 2);
            byte[] x = new byte[1 << 15];
            while (!d.finished()) to.write(x, 0, d.deflate(x));
            d.end();
            return to.toByteArray();
        }

        private static byte[] unpacked(byte[] b, int size) throws IOException {
            Inflater i = new Inflater();
            i.setInput(b);
            byte[] to = new byte[size];
            try {
                for (int n = 0, k; n < size; n += k) if ((k = i.inflate(to, n, size - n)) <= 0) throw new IOException("what waited in memory could not be read");
            } catch (DataFormatException e) { throw new IOException(e); } finally { i.end(); }
            return to;
        }
    }

    /** A camera of the phone, as whole JPEG pictures the right way up. */
    private final class Pictures extends Stream {
        private final String id;
        private final Out to;
        private HandlerThread hands;
        private CameraDevice camera;
        private ImageReader reader;
        private int turn;
        private byte[] yuv, turned;

        Pictures(JSONObject d, Out to) throws JSONException { super(d.getString("name"), ".mjpeg"); id = d.getString("id").substring(7); this.to = to; }

        @SuppressLint("MissingPermission") // asked for before
        @Override void open() throws CameraAccessException {
            CameraManager all = app.getSystemService(CameraManager.class);
            CameraCharacteristics c = all.getCameraCharacteristics(id);
            Size size = null;
            for (Size s : c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP).getOutputSizes(ImageFormat.YUV_420_888)) if (size == null || far(s) < far(size)) size = s;
            Integer angle = c.get(CameraCharacteristics.SENSOR_ORIENTATION), side = c.get(CameraCharacteristics.LENS_FACING);
            int held = app.getWindowManager().getDefaultDisplay().getRotation() * 90;
            turn = angle == null ? 0 : side != null && side == CameraCharacteristics.LENS_FACING_FRONT ? (angle + held) % 360 : (angle - held + 360) % 360;
            hands = new HandlerThread("camera");
            hands.start();
            Handler h = new Handler(hands.getLooper());
            reader = ImageReader.newInstance(size.getWidth(), size.getHeight(), ImageFormat.YUV_420_888, 3);
            reader.setOnImageAvailableListener(r -> {
                if (closed) return;
                try (Image i = r.acquireLatestImage()) {
                    if (i == null) return;
                    byte[] jpeg = jpeg(i);
                    arrived(jpeg);
                    to.put(PICTURE, jpeg);
                } catch (IOException | RuntimeException e) { fail(e); }
            }, h);
            all.openCamera(id, new CameraDevice.StateCallback() {
                @Override public void onOpened(CameraDevice d) {
                    camera = d;
                    if (closed) { d.close(); return; }
                    try {
                        CaptureRequest.Builder ask = d.createCaptureRequest(CameraDevice.TEMPLATE_RECORD);
                        ask.addTarget(reader.getSurface());
                        d.createCaptureSession(Collections.singletonList(reader.getSurface()), new CameraCaptureSession.StateCallback() {
                            @Override public void onConfigured(CameraCaptureSession s) {
                                try { if (!closed) s.setRepeatingRequest(ask.build(), null, h); } catch (CameraAccessException | IllegalStateException e) { fail(e); }
                            }
                            @Override public void onConfigureFailed(CameraCaptureSession s) { fail(new IOException("the camera refused its settings")); }
                        }, h);
                    } catch (CameraAccessException | RuntimeException e) { fail(e); }
                }
                @Override public void onDisconnected(CameraDevice d) { d.close(); ended = true; }
                @Override public void onError(CameraDevice d, int error) { d.close(); fail(new IOException("the camera did not open")); }
            }, h);
        }

        private void fail(Exception e) { if (!closed) { Log.e("live", "camera", e); wrong = e.getMessage(); } ended = true; }

        /** Like the heat picture, 4 to 3, and not larger than needed. */
        private double far(Size s) { return Math.abs(s.getHeight() - 720) + 2000 * Math.abs(s.getWidth() / (double) s.getHeight() - 4 / 3.0) + (s.getWidth() > 1280 ? 5000 : 0); }

        private byte[] jpeg(Image i) {
            int w = i.getWidth(), h = i.getHeight(), n = w * h;
            if (yuv == null) { yuv = new byte[n * 3 / 2]; turned = new byte[n * 3 / 2]; }
            Image.Plane[] p = i.getPlanes();
            byte[] row = new byte[p[1].getRowStride() + w];
            ByteBuffer b = p[0].getBuffer();
            for (int y = 0; y < h; y++) { b.position(y * p[0].getRowStride()); b.get(yuv, y * w, w); }
            for (int k = 1; k < 3; k++) { // V first, then U
                ByteBuffer c = p[k].getBuffer();
                int step = p[k].getPixelStride(), stride = p[k].getRowStride(), at = k == 2 ? 0 : 1;
                for (int y = 0; y < h / 2; y++) {
                    c.position(y * stride);
                    c.get(row, 0, Math.min((w / 2 - 1) * step + 1, c.remaining()));
                    for (int x = 0, o = n + y * w + at; x < w / 2; x++, o += 2) yuv[o] = row[x * step];
                }
            }
            byte[] from = yuv;
            int W = w, H = h;
            if (turn == 180) {
                for (int k = 0; k < n; k++) turned[k] = yuv[n - 1 - k];
                for (int k = 0; k < n / 2; k += 2) { turned[n + k] = yuv[n + n / 2 - 2 - k]; turned[n + k + 1] = yuv[n + n / 2 - 1 - k]; }
                from = turned;
            } else if (turn != 0) {
                boolean right = turn == 90;
                W = h; H = w;
                for (int y = 0; y < h; y++) for (int x = 0, o = right ? h - 1 - y : (w - 1) * h + y, d = right ? h : -h; x < w; x++, o += d) turned[o] = yuv[y * w + x];
                for (int y = 0; y < h / 2; y++) for (int x = 0; x < w / 2; x++) {
                    int o = n + (right ? x * h + h - 2 - 2 * y : (w / 2 - 1 - x) * h + 2 * y), a = n + y * w + 2 * x;
                    turned[o] = yuv[a];
                    turned[o + 1] = yuv[a + 1];
                }
                from = turned;
            }
            ByteArrayOutputStream o = new ByteArrayOutputStream(1 << 17);
            new YuvImage(from, ImageFormat.NV21, W, H, null).compressToJpeg(new Rect(0, 0, W, H), 82, o);
            return o.toByteArray();
        }

        @Override void shut() {
            if (hands == null) return;
            CountDownLatch done = new CountDownLatch(1);
            boolean told = new Handler(hands.getLooper()).post(() -> { if (camera != null) camera.close(); reader.close(); done.countDown(); });
            try { if (told) done.await(3, TimeUnit.SECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            hands.quitSafely();
            hands = null;
        }
    }

    /** A microphone: one channel, 16 bit, 48 kHz, as little changed by the phone as it lets us. */
    private final class Mic extends Stream {
        private final int id;
        private final byte which;
        private final Out to;
        private Thread t;
        long n;
        double start = Double.NaN;

        Mic(JSONObject d, int which, Out to) throws JSONException {
            super(d.getString("name"), ".a" + (which + 1) + ".wav");
            id = Integer.parseInt(d.getString("id").substring(4));
            this.which = (byte) which;
            this.to = to;
        }

        @SuppressLint("MissingPermission")
        @Override void open() throws IOException {
            AudioManager m = app.getSystemService(AudioManager.class);
            boolean plain = "true".equals(m.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED));
            AudioRecord r = new AudioRecord(plain ? MediaRecorder.AudioSource.UNPROCESSED : MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT,
                Math.max(RATE / 2, 2 * AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)));
            if (r.getState() != AudioRecord.STATE_INITIALIZED) { r.release(); throw new IOException(name + " did not open"); }
            for (AudioDeviceInfo d : m.getDevices(AudioManager.GET_DEVICES_INPUTS)) if (d.getId() == id) r.setPreferredDevice(d);
            t = new Thread(() -> {
                byte[] b = new byte[RATE / 20 * 2];
                try {
                    r.startRecording();
                    for (int k; !closed && (k = r.read(b, 0, b.length)) > 0; ) {
                        byte[] piece = Arrays.copyOf(b, k & ~1);
                        arrived(piece);
                        to.put(MIC, new byte[]{which}, piece);
                    }
                } catch (IOException | RuntimeException e) { wrong = e.getMessage(); } finally { ended = true; r.release(); }
            }, "microphone");
            t.start();
        }

        @Override synchronized void keep(File f) throws IOException { super.keep(f); file.write(new byte[44]); }

        @Override void put(double t, byte[] piece) throws IOException {
            super.put(t, piece);
            n += piece.length / 2;
            double s = t - n / (double) RATE;
            start = Double.isNaN(start) ? s : Math.min(s, start); // the piece with the least delay tells best
        }

        @Override synchronized void finish() throws IOException {
            if (file == null) return;
            super.finish();
            ByteBuffer h = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN);
            h.put("RIFF".getBytes(StandardCharsets.US_ASCII)).putInt((int) (36 + 2 * n)).put("WAVEfmt ".getBytes(StandardCharsets.US_ASCII)).putInt(16).putShort((short) 1).putShort((short) 1)
                .putInt(RATE).putInt(2 * RATE).putShort((short) 2).putShort((short) 16).put("data".getBytes(StandardCharsets.US_ASCII)).putInt((int) (2 * n));
            try (RandomAccessFile f = new RandomAccessFile(part, "rw")) { f.write(h.array()); }
        }

        @Override void shut() { join(t, 3000); }
    }

    /** The heat camera on USB. It is asked for its picture the way every system asks a USB camera, and for nothing else. */
    private final class Heat extends Stream {
        private final String path;
        private final Out to;
        volatile double zero;
        private Thread t;

        Heat(JSONObject d, Out to) throws JSONException { super(d.getString("name"), ".raw"); path = d.getString("id").substring(4); this.to = to; packs = true; }

        @Override void open() throws Exception {
            UsbManager usb = app.getSystemService(UsbManager.class);
            UsbDevice d = usb.getDeviceList().get(path);
            if (d == null) throw new IOException("the heat camera is not connected any more");
            if (!usb.hasPermission(d) && !allowed(usb, d)) throw new IOException("Android was not allowed to use the heat camera");
            UsbInterface video = null;
            UsbEndpoint in = null;
            for (int i = 0; i < d.getInterfaceCount(); i++) {
                UsbInterface f = d.getInterface(i);
                if (f.getInterfaceClass() != UsbConstants.USB_CLASS_VIDEO || f.getInterfaceSubclass() != 2) continue;
                for (int k = 0; k < f.getEndpointCount(); k++)
                    if (f.getEndpoint(k).getType() == UsbConstants.USB_ENDPOINT_XFER_BULK && f.getEndpoint(k).getDirection() == UsbConstants.USB_DIR_IN) { video = f; in = f.getEndpoint(k); }
            }
            if (in == null) throw new IOException("the heat camera has no picture that Android can read");
            UsbDeviceConnection line = usb.openDevice(d);
            if (line == null) throw new IOException("the heat camera did not open");
            UsbInterface part = video;
            UsbEndpoint from = in;
            try {
                int[] mode = Uvc.find(line.getRawDescriptors(), 256, 344);
                if (mode == null) throw new IOException("the heat camera does not offer its measuring picture");
                if (!line.claimInterface(part, true)) throw new IOException("another program uses the heat camera");
                byte[] ask = Uvc.ask(mode), got = new byte[34];
                int n = part.getId();
                int sent = line.controlTransfer(0x21, 0x01, 0x0100, n, ask, ask.length, 1000), told = line.controlTransfer(0xA1, 0x81, 0x0100, n, got, got.length, 1000);
                Log.i("live", "heat camera: sent " + sent + ", told " + told + ", format " + got[2] + " frame " + got[3] + ", room for a picture " + Uvc.pictureSize(got) + ", for a transfer " + Uvc.transferSize(got));
                // It names room for its largest picture, not the size of this one.
                if (sent < 0 || told < 26) throw new IOException("the heat camera does not answer. Pull it out and plug it in again");
                if (!Uvc.same(ask, got) || Uvc.pictureSize(got) < FRAME) throw new IOException("the heat camera did not agree to send its measuring picture");
                int size = (Uvc.transferSize(got) + 511) / 512 * 512; // whole packets, or the last one would not fit
                if (size < 512 || size > 4 << 20) throw new IOException("the heat camera gave a size that cannot be right");
                if (line.controlTransfer(0x21, 0x01, 0x0200, n, got, got.length, 1000) < 0) throw new IOException("the heat camera did not start");
                t = new Thread(() -> {
                    byte[] b = new byte[size];
                    UsbRequest[] asked = new UsbRequest[Math.max(4, Math.min(64, (1 << 20) / size))]; // several at once, so that the camera never has to wait
                    Uvc whole = new Uvc(FRAME, f -> {
                        try {
                            double at = arrived(f);
                            to.put(HEAT, ByteBuffer.allocate(8).order(ByteOrder.LITTLE_ENDIAN).putDouble(at - zero).array(), Arrays.copyOf(f, RAW), Arrays.copyOfRange(f, SUMMARY, SUMMARY + 16));
                        } catch (IOException e) { wrong = e.getMessage(); closed = true; }
                    });
                    boolean good = true;
                    for (int i = 0; i < asked.length; i++) {
                        ByteBuffer room = ByteBuffer.allocateDirect(size);
                        asked[i] = new UsbRequest();
                        good &= asked[i].initialize(line, from);
                        asked[i].setClientData(room);
                        good &= asked[i].queue(room);
                    }
                    double last = now(), begun = last;
                    boolean any = false;
                    // It stands still for a moment now and then. Just plugged in, or just let go by another app, it may take several seconds to send its first picture.
                    while (good && !closed && now() - last < (any ? 3 : 10)) {
                        try {
                            UsbRequest r = line.requestWait(500);
                            if (r == null) break; // it was pulled out
                            ByteBuffer room = (ByteBuffer) r.getClientData();
                            int k = room.position();
                            room.flip();
                            room.get(b, 0, k);
                            room.clear();
                            good = r.queue(room);
                            if (k > 0) { last = now(); any = true; whole.transfer(b, k); }
                        } catch (TimeoutException e) { /* nothing for half a second */ }
                    }
                    if (!closed) Log.w("live", String.format(Locale.ROOT, "heat camera: %s after %.1f s%s", any ? "nothing more" : "nothing came", now() - begun, good ? "" : ", a transfer could not be asked for"));
                    for (UsbRequest r : asked) r.cancel();
                    line.releaseInterface(part);
                    line.close();
                    ended = true;
                }, "heat");
                t.start();
            } catch (IOException | RuntimeException e) { line.close(); throw e; }
        }

        @Override void shut() { join(t, 3000); }
    }

    private static void join(Thread t, long ms) {
        if (t != null) try { t.join(ms); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    }

    /** Android's own question for a device on USB. */
    @SuppressLint("UnspecifiedRegisterReceiverFlag")
    private boolean allowed(UsbManager usb, UsbDevice d) throws InterruptedException {
        String name = app.getPackageName() + ".USB";
        CountDownLatch told = new CountDownLatch(1);
        BroadcastReceiver r = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { told.countDown(); } };
        if (Build.VERSION.SDK_INT >= 33) app.registerReceiver(r, new IntentFilter(name), Context.RECEIVER_NOT_EXPORTED); else app.registerReceiver(r, new IntentFilter(name));
        try {
            usb.requestPermission(d, PendingIntent.getBroadcast(app, 0, new Intent(name).setPackage(app.getPackageName()), PendingIntent.FLAG_IMMUTABLE));
            while (!halt && !told.await(200, TimeUnit.MILLISECONDS)) { /* the person decides */ }
        } finally { app.unregisterReceiver(r); }
        return usb.hasPermission(d);
    }

    // ---------- one recording ----------
    private static byte[] text(JSONObject o) { return o.toString().getBytes(StandardCharsets.UTF_8); }
    private static double ms(double s) { return Math.round(s * 1000) / 1000.0; }

    private void run(Map<String, JSONObject> use, Out to) {
        List<Stream> all = new ArrayList<>();
        List<Mic> mics = new ArrayList<>();
        JSONObject end = new JSONObject();
        File base = null;
        try {
            List<String> need = new ArrayList<>();
            if (use.containsKey("camera") || use.containsKey("heat")) need.add(Manifest.permission.CAMERA); // Android wants it for cameras on USB too
            if (use.containsKey("a1")) need.add(Manifest.permission.RECORD_AUDIO);
            if (!asker.may(need.toArray(new String[0])))
                throw new IOException("Android was not allowed to use " + (need.size() > 1 ? "the camera and the microphone" : need.get(0).equals(Manifest.permission.CAMERA) ? "the camera" : "the microphone"));
            Heat heat = null;
            Pictures pictures = null;
            JSONObject names = new JSONObject();
            JSONArray heard = new JSONArray(), parts = new JSONArray();
            if (use.containsKey("heat")) { all.add(heat = new Heat(use.get("heat"), to)); names.put("heat", heat.name); }
            if (use.containsKey("camera")) { all.add(pictures = new Pictures(use.get("camera"), to)); names.put("camera", pictures.name); parts.put("camera"); }
            if (heat != null) parts.put("heat");
            for (int i = 0; use.containsKey("a" + (i + 1)); i++) {
                Mic m = new Mic(use.get("a" + (i + 1)), i, to);
                all.add(m);
                mics.add(m);
                heard.put(new JSONObject().put("id", "a" + (i + 1)).put("kind", "audio").put("name", m.name));
            }
            // One that does not work is left out and named. The others are shown.
            String missing = null, busy = null; // busy: which one gave nothing, most likely because another app has it
            Map<Stream, String> out = new LinkedHashMap<>();
            for (Stream s : all) { s.past = past; if (!halt) try { s.open(); } catch (Exception e) { if (halt) break; Log.e("live", "did not open", e); out.put(s, e.getMessage()); } }
            double late = now() + 12;
            for (Stream s : all) while (!halt && !out.containsKey(s) && !s.first.await(50, TimeUnit.MILLISECONDS))
                if (s.ended || now() > late) out.put(s, s.wrong != null ? s.wrong : "nothing came from " + s.name + ". Is another app using it?");
            for (Map.Entry<Stream, String> e : out.entrySet()) {
                Stream s = e.getKey();
                boolean lastMic = !mics.isEmpty() && s == mics.get(mics.size() - 1);
                if (halt) break;
                String why = String.valueOf(e.getValue());
                busy = why.startsWith("nothing came") || why.contains("another") || why.contains("in use") ? (s == heat ? "heat" : s instanceof Mic ? "mic" : "camera") : null;
                if (all.size() == 1 || s instanceof Mic && !lastMic) { if (busy != null) end.put("busy", busy); throw new IOException(e.getValue()); } // the numbers of the other microphones must stay right
                missing = e.getValue();
                s.close();
                all.remove(s);
                if (lastMic) { mics.remove(s); heard.remove(heard.length() - 1); continue; }
                String part = s == heat ? "heat" : "camera";
                if (s == heat) heat = null; else pictures = null;
                names.remove(part);
                for (int i = parts.length(); i-- > 0; ) if (parts.getString(i).equals(part)) parts.remove(i);
            }
            double zero = now();
            if (heat != null) heat.zero = zero;
            JSONObject told = new JSONObject().put("parts", parts).put("streams", heard).put("seconds_max", JSONObject.NULL).put("recording", false);
            if (missing != null) told.put("missing", missing).put("busy", busy);
            to.put(INFO, text(told));
            while (!halt) {
                Stream gone = null;
                for (Stream s : all) { s.past = past; if (s.ended) gone = s; }
                if (gone != null && base == null) throw new IOException("nothing comes from " + gone.name + " any more");
                if (gone != null) break; // what was recorded until now is saved
                if (base == null && seconds > 0) {
                    base = recordings.fresh(new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.ROOT).format(new Date()));
                    double oldest = now();
                    for (Stream s : all) { oldest = Math.min(oldest, s.oldest()); s.keep(new File(base.getPath() + s.ending + ".part")); }
                    zero = now();
                    told.put("before", past > 0 ? Math.round((zero - oldest) * 10) / 10.0 : 0);
                    if (heat != null) heat.zero = zero;
                    to.put(INFO, text(told.put("seconds_max", seconds).put("recording", true)));
                }
                if (now() - zero >= (base != null ? seconds : watching ? WATCH : LOOK)) break;
                Thread.sleep(20);
            }
            for (Stream s : all) s.close();
            if (base != null) {
                double stopped = now(), begin = zero;
                List<String> endings = new ArrayList<>();
                for (Stream s : all) {
                    s.finish();
                    if (s.times.isEmpty()) continue; // no data since Record was pressed
                    endings.add(s.ending);
                    begin = Math.min(begin, s.times.get(0));
                }
                if (endings.isEmpty()) throw new IOException("nothing came from " + all.get(0).name);
                JSONObject info = new JSONObject().put("parts", parts).put("recorded_with", names).put("seconds", ms(stopped - begin));
                if (zero - begin > 0.5) info.put("before", ms(zero - begin)); // when Record was pressed
                if (heat != null) info.put("heat_times", new JSONArray(heat.times));
                if (pictures != null) info.put("camera_times", new JSONArray(pictures.times));
                for (int i = 0; i < mics.size(); i++) heard.getJSONObject(i).put("start", Double.isNaN(mics.get(i).start) ? JSONObject.NULL : mics.get(i).start);
                if (!mics.isEmpty()) info.put("streams", heard);
                endings.add(".json");
                Files.write(new File(base.getPath() + ".json.part").toPath(), text(info));
                recordings.finished(base, endings);
                end.put("name", "live/" + base.getName());
            } else if (!halt) end.put("error", "it was open for " + (watching ? WATCH : LOOK) / 60 + " minutes without recording");
        } catch (Exception e) { // told to the person in the app
            Log.e("live", "stopped", e);
            try { end.put("error", e.getMessage() == null ? e.toString() : e.getMessage()); } catch (JSONException x) { /* a text always fits */ }
        } finally {
            for (Stream s : all) { s.close(); try { s.finish(); } catch (IOException e) { Log.e("live", "closing", e); } }
            to.put(END, text(end));
        }
    }
}
