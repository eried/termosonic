package app.termosonic;

import android.content.ContentResolver;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/** The recordings on this phone. Same folders and rules as tools/stetho_web.py: group/raw/name.ending. */
final class Recordings {
    interface Progress { void at(long bytes); }

    private static final long THERMAL_FRAME = 176128;
    private static final String PART = "[\\p{L}\\p{N}_ ()-][\\p{L}\\p{N}_ ().-]*";
    private static final String ENDING = "(?i).*\\.(raw|bin|json|mkv|mjpeg|wav)";
    /** More sound and video beside a recording: name.a1.wav, name.v1.mjpeg. */
    private static final Pattern ADDED = Pattern.compile("(?i)(.+)\\.(a[1-9]\\d?(?=\\.wav$)|v[1-9]\\d?(?=\\.mjpeg$))\\.(wav|mjpeg)");
    private static final String ENDINGS = "raw|bin|json|mkv|mjpeg|stetho\\.json|a[1-9]\\d?\\.wav|v[1-9]\\d?\\.mjpeg";
    private final File folder;
    private File half;
    private OutputStream out;

    Recordings(File folder) {
        this.folder = folder;
        clean(folder);
    }

    /** Deletes what was left: half copied files, and recordings removed the last time. */
    private static void clean(File f) {
        File[] inside = f.listFiles();
        if (inside != null) for (File x : inside) clean(x);
        else if (f.getName().endsWith(".part") || f.getName().endsWith(".gone")) f.delete();
    }

    private static File[] list(File f) {
        File[] inside = f.listFiles();
        if (inside == null) return new File[0];
        Arrays.sort(inside);
        return inside;
    }

    private Map<String, Map<String, File>> find() {
        Map<String, Map<String, File>> found = new TreeMap<>();
        for (File group : list(folder)) for (File p : list(new File(group, "raw"))) {
            String file = p.getName();
            int dot = file.lastIndexOf('.');
            if (dot < 1 || p.length() == 0) continue;
            Matcher more = ADDED.matcher(file);
            Map<String, File> files = found.computeIfAbsent(group.getName() + "/" + stem(file), k -> new TreeMap<>());
            if (more.matches()) { files.put(more.group(2).toLowerCase(Locale.ROOT), p); continue; }
            switch (file.substring(dot).toLowerCase(Locale.ROOT)) {
                case ".bin": files.put("sound", p); break;
                case ".json": if (!file.endsWith(".stetho.json")) files.put("info", p); break;
                case ".mkv": case ".mjpeg": files.put("video", p); break;
                case ".raw": if (p.length() % THERMAL_FRAME == 0) files.put("thermal", p); break;
                default:
            }
        }
        found.values().removeIf(files -> {
            if (files.containsKey("sound") && !describesSound(files.get("info"))) files.remove("sound");
            return main(files) == null;
        });
        return found;
    }

    /** The name of the recording that a file belongs to. */
    private static String stem(String file) {
        Matcher more = ADDED.matcher(file);
        return more.matches() ? more.group(1) : file.endsWith(".stetho.json") ? file.substring(0, file.length() - 12) : file.replaceFirst("\\.[^.]+$", "");
    }

    private static boolean describesSound(File info) {
        return told(info, "sample_rate");
    }

    private static boolean told(File info, String what) {
        try {
            return info != null && new JSONObject(read(info)).has(what);
        } catch (IOException | JSONException e) {
            return false;
        }
    }

    private static String read(File f) throws IOException {
        return new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
    }

    /** The file that gives a recording its length. A microphone can do it, or the film, if it was recorded on the PC. */
    private static File main(Map<String, File> files) {
        if (files.containsKey("sound")) return files.get("sound");
        if (files.containsKey("thermal")) return files.get("thermal");
        if (files.containsKey("info")) for (Map.Entry<String, File> x : files.entrySet()) if (x.getKey().startsWith("a")) return x.getValue();
        if (files.containsKey("video") && told(files.get("info"), "recorded_with")) return files.get("video");
        return null;
    }

    private static double seconds(Map<String, File> files, File main) {
        if (main == files.get("sound")) return main.length() / 1680000.0;
        if (main == files.get("thermal")) return main.length() / (THERMAL_FRAME * 25.0);
        if (main != files.get("video")) return main.length() / 96000.0;
        try {
            return new JSONObject(read(files.get("info"))).optDouble("seconds", 0);
        } catch (IOException | JSONException e) {
            return 0;
        }
    }

    synchronized String all() throws JSONException {
        List<JSONObject> items = new ArrayList<>();
        SimpleDateFormat date = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.ROOT);
        for (Map.Entry<String, Map<String, File>> x : find().entrySet()) {
            File main = main(x.getValue());
            items.add(new JSONObject().put("name", x.getKey()).put("parts", new JSONArray(x.getValue().keySet()))
                .put("seconds", seconds(x.getValue(), main))
                .put("date", date.format(new Date(main.lastModified()))));
        }
        items.sort((a, b) -> b.optString("date").compareTo(a.optString("date")));
        return new JSONArray(items).toString();
    }

    /** Only listed files can be asked for. */
    synchronized File part(String name, String part) {
        Map<String, File> files = find().get(name);
        return files == null ? null : files.get(part);
    }

    private File session(String name) {
        Map<String, File> files = find().get(name);
        return files == null ? null : new File(main(files).getParentFile(), name.substring(name.indexOf('/') + 1) + ".stetho.json");
    }

    synchronized String kept(String name) throws IOException {
        File f = session(name);
        return f != null && f.exists() ? read(f) : "{}";
    }

    synchronized void keep(String name, String body) throws IOException, JSONException {
        File f = session(name);
        if (f == null) throw new IOException("this recording is not on the phone any more");
        new JSONObject(body);
        File part = new File(f.getPath() + ".part");
        Files.write(part.toPath(), body.getBytes(StandardCharsets.UTF_8));
        if (!part.renameTo(f)) throw new IOException("the phone did not let it be written");
    }

    /** Takes a recording off the list, or puts it back. It is deleted at the next start. */
    synchronized void remove(String name, boolean gone) {
        int cut = name.indexOf('/');
        if (cut < 1 || gone && !find().containsKey(name)) return;
        String stem = name.substring(cut + 1) + ".";
        for (File f : list(new File(new File(folder, new File(name.substring(0, cut)).getName()), "raw"))) {
            String file = f.getName(), rest = file.startsWith(stem) ? file.substring(stem.length()) : "";
            if (gone && rest.matches("(?i)" + ENDINGS)) f.renameTo(new File(f.getPath() + ".gone"));
            if (!gone && rest.matches("(?i)(" + ENDINGS + ")\\.gone")) f.renameTo(new File(f.getPath().substring(0, f.getPath().length() - 5)));
        }
    }

    /** More sound or video for a recording that is here, in pieces: start, part, part, end. Never writes over a file. */
    synchronized boolean streamStart(String name, String file) throws IOException {
        streamEnd(false);
        Map<String, File> files = find().get(name);
        if (files == null || !ADDED.matcher("x." + file).matches()) return false;
        File to = new File(main(files).getParentFile(), name.substring(name.indexOf('/') + 1) + "." + file);
        if (to.exists()) return false;
        half = new File(to.getPath() + ".part");
        out = new FileOutputStream(half);
        return true;
    }

    synchronized void streamPart(byte[] b) throws IOException { out.write(b); }

    synchronized boolean streamEnd(boolean good) throws IOException {
        if (out == null) return false;
        out.close();
        out = null;
        if (good) good = half.renameTo(new File(half.getPath().substring(0, half.getPath().length() - 5)));
        if (!good) half.delete();
        return good;
    }

    /** One stream of a recording: added sound or video, or the recorded video. Not the one that the recording lives from. */
    synchronized boolean streamRemove(String name, String part) {
        Map<String, File> files = find().get(name);
        File f = files == null || !part.matches("video|[av]\\d+") ? null : files.get(part);
        return f != null && !f.equals(main(files)) && f.delete();
    }

    /** What picture() gives: a camera picture, or a piece that the page draws (web/thumb.js). */
    synchronized String pictureKind(String name) {
        Map<String, File> files = find().get(name);
        return files == null || files.containsKey("video") ? "image/jpeg" : "application/x-" + (files.containsKey("thermal") ? "heat" : files.containsKey("sound") ? "map" : "wave");
    }

    private byte[] piece(String name) throws IOException {
        Map<String, File> files;
        synchronized (this) { files = find().get(name); }
        if (files == null) return null;
        File heat = files.get("thermal"), from = heat != null ? heat : main(files);
        try (RandomAccessFile f = new RandomAccessFile(from, "r")) {
            long size = f.length();
            byte[] b;
            if (heat != null) { b = new byte[2 * 256 * 192]; f.seek(size / THERMAL_FRAME / 2 * THERMAL_FRAME); f.readFully(b); }
            else if (files.containsKey("sound")) { b = new byte[(int) Math.min(300000, size)]; f.seek(Math.max(0, (size - b.length) / 2)); f.readFully(b); }
            else { // short pieces from start to end
                b = new byte[44 * 1024];
                for (int k = 0; k < 44; k++) { f.seek(44 + (size - 44) * k / 44 / 2 * 2); f.read(b, k * 1024, 1024); }
            }
            return b;
        }
    }

    /** One camera picture for the list, or a piece from the middle of a recording without a camera. */
    byte[] picture(String name) throws IOException {
        File video = part(name, "video");
        if (video == null) return piece(name);
        byte[] b;
        try (RandomAccessFile f = new RandomAccessFile(video, "r")) {
            long from = Math.max(0, f.length() / 2 - 500000);
            b = new byte[(int) Math.min(1000000, f.length() - from)];
            f.seek(from);
            f.readFully(b);
        }
        int start = -1;
        for (int i = 0; i + 2 < b.length; i++) {
            if ((b[i] & 255) != 255) continue;
            if (start < 0 && (b[i + 1] & 255) == 0xd8 && (b[i + 2] & 255) == 255) start = i;
            else if (start >= 0 && (b[i + 1] & 255) == 0xd9) return Arrays.copyOfRange(b, start, i + 2);
        }
        return null;
    }

    /** Copies picked files into the app: whole recordings as .zip, or their single files. Returns them as group/name without the ending. */
    java.util.Set<String> add(ContentResolver from, List<Uri> picked, Progress progress) throws IOException {
        java.util.Set<String> got = new java.util.LinkedHashSet<>();
        long[] bytes = {0};
        for (Uri uri : picked) {
            String name = nameOf(from, uri);
            try (InputStream raw = from.openInputStream(uri)) {
                if (raw == null) throw new IOException("the phone did not open " + name);
                BufferedInputStream in = new BufferedInputStream(raw, 1 << 16);
                in.mark(4);
                boolean zip = in.read() == 'P' && in.read() == 'K' && in.read() == 3 && in.read() == 4;
                in.reset();
                if (!zip) {
                    if (name.matches(PART) && name.matches(ENDING)) { store(in, "opened", name, 0, bytes, progress); got.add("opened/" + stem(name)); }
                    continue;
                }
                ZipInputStream all = new ZipInputStream(in);
                for (ZipEntry e; (e = all.getNextEntry()) != null; ) {
                    String[] path = e.getName().split("/"); // group/raw/file. Nothing else gets in.
                    if (path.length != 3 || !path[0].matches(PART) || !path[1].equals("raw") || !path[2].matches(PART) || !path[2].matches(ENDING)) continue;
                    store(all, path[0], path[2], e.getTime(), bytes, progress);
                    got.add(path[0] + "/" + stem(path[2]));
                }
            }
        }
        return got;
    }

    /** Where a new recording goes, without its ending. Its files end in .part until it is finished. */
    synchronized File fresh(String name) throws IOException {
        File raw = new File(new File(folder, "live"), "raw");
        if (!raw.isDirectory() && !raw.mkdirs()) throw new IOException("the phone did not let a folder be made");
        File base = new File(raw, name);
        for (int i = 2; new File(base.getPath() + ".json").exists(); i++) base = new File(raw, name + "-" + i);
        return base;
    }

    synchronized void finished(File base, List<String> endings) throws IOException {
        for (String e : endings) if (!new File(base.getPath() + e + ".part").renameTo(new File(base.getPath() + e))) throw new IOException("the phone did not let " + base.getName() + " be written");
    }

    private void store(InputStream in, String group, String name, long time, long[] bytes, Progress progress) throws IOException {
        File raw = new File(new File(folder, group), "raw"), part = new File(raw, name + ".part"), file = new File(raw, name);
        if (!raw.isDirectory() && !raw.mkdirs()) throw new IOException("the phone did not let a folder be made");
        try (OutputStream out = new FileOutputStream(part)) {
            byte[] b = new byte[1 << 18];
            long told = bytes[0];
            for (int k; (k = in.read(b)) > 0; ) {
                out.write(b, 0, k);
                bytes[0] += k;
                if (bytes[0] - told > 4000000) { told = bytes[0]; progress.at(told); }
            }
        } catch (IOException e) {
            part.delete();
            throw e;
        }
        synchronized (this) {
            if (name.endsWith(".stetho.json") && file.exists()) { part.delete(); return; } // what was drawn on this phone stays
            if (!part.renameTo(file)) throw new IOException("the phone did not let " + name + " be written");
        }
        if (time > 0) file.setLastModified(time);
    }

    private static String nameOf(ContentResolver from, Uri uri) {
        try (Cursor c = from.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (RuntimeException e) { /* some apps do not tell */ }
        return String.valueOf(uri.getLastPathSegment());
    }
}
