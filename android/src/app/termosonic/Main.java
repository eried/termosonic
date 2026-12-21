package app.termosonic;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.hardware.usb.UsbManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Message;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;

/** Shows the pages of web/ and stands in for the PC program: it lists recordings, keeps changes and saves files. */
public final class Main extends Activity {
    private static final String HOST = "appassets.androidplatform.net"; // the address AndroidX uses for pages inside an app
    private static final int ADD = 1, FILE = 2, MAY = 3;
    private static final Map<String, String> TYPES = Map.of("html", "text/html", "js", "text/javascript", "css", "text/css",
        "svg", "image/svg+xml", "json", "application/json", "woff2", "font/woff2");

    private FrameLayout ground;
    private WebView page, report;
    private Dialog sheet;
    private Recordings recordings;
    private Live live;
    private final BroadcastReceiver plugged = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { tell("plugged", ""); } };
    private volatile CountDownLatch answered;
    private ValueCallback<Uri[]> asked;
    private boolean ready;
    private List<Uri> early;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        File outside = getExternalFilesDir(null);
        recordings = new Recordings(new File(outside != null ? outside : getFilesDir(), "recordings"));
        live = new Live(this, this::may, recordings);
        page = web();
        page.addJavascriptInterface(new Phone(), "phone");
        ground = inside(page, getColor(R.color.ground));
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        setContentView(ground);
        page.loadUrl("https://" + HOST + "/index.html");
        if (state == null) take(getIntent());
        IntentFilter plugs = new IntentFilter(UsbManager.ACTION_USB_DEVICE_ATTACHED);
        plugs.addAction(UsbManager.ACTION_USB_DEVICE_DETACHED);
        registerReceiver(plugged, plugs); // only the system sends these
    }

    /** Keeps a page clear of the bars, the camera notch and the keyboard. From Android 15 on the window lies under all of them. */
    private FrameLayout inside(View child, int colour) {
        FrameLayout f = new FrameLayout(this);
        f.setBackgroundColor(colour);
        f.setOnApplyWindowInsetsListener((v, in) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            }
            v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
            return in.consumeSystemWindowInsets();
        });
        f.addView(child);
        return f;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView web() {
        WebView w = new WebView(this);
        w.setBackgroundColor(getColor(R.color.ground));
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        w.setWebViewClient(new Inside());
        w.setWebChromeClient(new Around());
        return w;
    }

    /** Answers every request of the page from the app itself. The app has no permission to use a network. */
    private final class Inside extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return !HOST.equals(r.getUrl().getHost());
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            String path = u.getPath();
            if (!HOST.equals(u.getHost()) || path == null) return answer(403, "text/plain", null);
            try {
                if (path.equals("/api/recordings")) return json(recordings.all());
                if (path.equals("/api/devices")) return json(live.devices());
                if (path.equals("/api/live/stream")) return answer(200, "application/octet-stream", live.stream());
                if (path.startsWith("/api/session/")) return json(recordings.kept(path.substring(13)));
                if (path.startsWith("/api/picture/")) {
                    String name = path.substring(13);
                    byte[] b = recordings.picture(name);
                    return answer(b == null ? 404 : 200, recordings.pictureKind(name), b == null ? null : new ByteArrayInputStream(b));
                }
                if (path.startsWith("/api/file/")) {
                    int cut = path.lastIndexOf('/');
                    File f = recordings.part(path.substring(10, Math.max(10, cut)), path.substring(cut + 1));
                    return answer(f == null ? 404 : 200, "application/octet-stream", f == null ? null : new FileInputStream(f));
                }
                if (path.startsWith("/api/")) return answer(404, "text/plain", null);
                String type = TYPES.get(path.substring(path.lastIndexOf('.') + 1));
                return answer(200, type == null ? "application/octet-stream" : type, getAssets().open("web" + path));
            } catch (IOException | JSONException e) {
                return answer(404, "text/plain", null);
            }
        }

        private WebResourceResponse json(String text) {
            return answer(200, "application/json", new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8)));
        }

        private WebResourceResponse answer(int code, String type, InputStream body) {
            return new WebResourceResponse(type, type.startsWith("text/") || type.endsWith("json") ? "utf-8" : null, code, code == 200 ? "OK" : "Not here",
                Collections.singletonMap("Cache-Control", "no-store"), body != null ? body : new ByteArrayInputStream(new byte[0]));
        }
    }

    private final class Around extends WebChromeClient {
        @Override public boolean onConsoleMessage(ConsoleMessage m) {
            if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.e("page", m.message() + " " + m.sourceId() + ":" + m.lineNumber());
            else if (m.message().startsWith("perf ")) Log.i("perf", m.message().substring(5)); // how smooth it runs
            return true;
        }

        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> back, FileChooserParams p) { // a style file, or sound and video for a recording
            if (asked != null) asked.onReceiveValue(null);
            asked = back;
            pick(FILE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            return true;
        }

        /** The report: a page of its own over the app. Back closes it. */
        @Override public boolean onCreateWindow(WebView v, boolean dialog, boolean tap, Message result) {
            closeReport();
            report = web();
            report.setBackgroundColor(Color.WHITE);
            sheet = new Dialog(Main.this, android.R.style.Theme_Material_Light_NoActionBar);
            sheet.setContentView(inside(report, Color.WHITE));
            sheet.setOnDismissListener(d -> closeReport());
            sheet.show();
            ((WebView.WebViewTransport) result.obj).setWebView(report);
            result.sendToTarget();
            return true;
        }

        @Override public void onCloseWindow(WebView v) { if (v == report) closeReport(); }
    }

    private void closeReport() {
        Dialog d = sheet;
        WebView w = report;
        sheet = null;
        report = null;
        if (d != null) d.dismiss();
        if (w != null) w.destroy();
    }

    /** What the page can ask of the phone. Called on a thread of the page, not on the one of the screen. */
    private final class Phone {
        private OutputStream out;
        private Uri saved;
        private String type;

        /** The page is there. What was opened from another app before can now be copied. */
        @JavascriptInterface public void ready() {
            runOnUiThread(() -> { ready = true; if (early != null) copy(early); early = null; });
        }

        @JavascriptInterface public String keep(String name, String body) {
            try { recordings.keep(name, body); return ""; } catch (IOException | JSONException e) { return String.valueOf(e.getMessage()); }
        }

        /** start, prepare, record or stop. Returns "" or what is wrong. */
        @JavascriptInterface public String live(String what, String with) {
            try {
                String wrong = live.ask(what, new JSONObject(with));
                boolean on = what.equals("start") && wrong.isEmpty();
                if (on || what.equals("stop")) runOnUiThread(() -> { // the screen stays on meanwhile
                    if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                });
                return wrong;
            } catch (JSONException e) { return String.valueOf(e.getMessage()); }
        }

        @JavascriptInterface public void add() { runOnUiThread(() -> pick(ADD, true)); }

        @JavascriptInterface public void remove(String name, boolean gone) { recordings.remove(name, gone); }

        @JavascriptInterface public boolean streamStart(String name, String file) {
            try { return recordings.streamStart(name, file); } catch (IOException e) { Log.e("stream", "start", e); return false; }
        }

        @JavascriptInterface public boolean streamPart(String part) {
            try { recordings.streamPart(Base64.decode(part, Base64.DEFAULT)); return true; } catch (IOException | RuntimeException e) { Log.e("stream", "part", e); return false; }
        }

        @JavascriptInterface public boolean streamEnd(boolean good) {
            try { return recordings.streamEnd(good); } catch (IOException e) { Log.e("stream", "end", e); return false; }
        }

        @JavascriptInterface public boolean streamRemove(String name, String part) { return recordings.streamRemove(name, part); }

        /** Pictures and videos go where the gallery finds them, all else to Download. Returns the place, or "" if it failed. */
        @JavascriptInterface public String saveStart(String name, String mime) {
            saveEnd(false);
            saved = null; // never the file of the save before
            boolean picture = mime.startsWith("image/"), video = mime.startsWith("video/");
            String place = picture ? Environment.DIRECTORY_PICTURES : video ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_DOWNLOADS;
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, place + "/" + getString(R.string.app_name));
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            try {
                saved = getContentResolver().insert(picture ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                out = saved == null ? null : getContentResolver().openOutputStream(saved);
                type = mime;
            } catch (IOException | RuntimeException e) {
                Log.e("save", "start", e);
                out = null;
            }
            if (out == null && saved != null) { getContentResolver().delete(saved, null, null); saved = null; } // leaves no empty file behind
            return out == null ? "" : place;
        }

        @JavascriptInterface public boolean savePart(String part) {
            try { out.write(Base64.decode(part, Base64.DEFAULT)); return true; } catch (IOException | RuntimeException e) { Log.e("save", "part", e); return false; }
        }

        @JavascriptInterface public boolean saveEnd(boolean good) {
            if (out == null) return false;
            try { out.close(); } catch (IOException e) { good = false; }
            out = null;
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.IS_PENDING, 0);
            if (good) getContentResolver().update(saved, v, null, null);
            else getContentResolver().delete(saved, null, null);
            return good;
        }

        @JavascriptInterface public void share() {
            if (saved == null) return;
            Intent i = new Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, saved).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            i.setClipData(ClipData.newRawUri("", saved));
            startActivity(Intent.createChooser(i, null));
        }

        @JavascriptInterface public void print() {
            runOnUiThread(() -> {
                if (report != null) getSystemService(PrintManager.class).print("Report", report.createPrintDocumentAdapter("Report"), new PrintAttributes.Builder().build());
            });
        }

        @JavascriptInterface public void ground(String colour, boolean light) {
            runOnUiThread(() -> {
                int c;
                try { c = Color.parseColor(colour); } catch (RuntimeException e) { return; }
                ground.setBackgroundColor(c);
                getWindow().setStatusBarColor(c);
                getWindow().setNavigationBarColor(c);
                ground.setSystemUiVisibility(light ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
            });
        }
    }

    /** Asks for a permission of Android and waits for the answer. Not on the thread of the screen. */
    private boolean may(String... need) throws InterruptedException {
        if (has(need)) return true;
        CountDownLatch l = answered = new CountDownLatch(1);
        runOnUiThread(() -> requestPermissions(need, MAY));
        l.await();
        return has(need);
    }

    private boolean has(String... need) {
        for (String p : need) if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) return false;
        return true;
    }

    @Override public void onRequestPermissionsResult(int why, String[] asked, int[] given) {
        super.onRequestPermissionsResult(why, asked, given);
        if (why == MAY && answered != null) answered.countDown();
    }

    private void pick(int why, boolean many) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many)
            .putExtra(DocumentsContract.EXTRA_INITIAL_URI, DocumentsContract.buildDocumentUri("com.android.providers.downloads.documents", "downloads")); // starts in Download
        try { startActivityForResult(i, why); } catch (RuntimeException e) { tell("failed", "this phone has no file picker"); }
    }

    @Override protected void onActivityResult(int why, int result, Intent data) {
        super.onActivityResult(why, result, data);
        List<Uri> picked = new ArrayList<>();
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) for (int i = 0; i < data.getClipData().getItemCount(); i++) picked.add(data.getClipData().getItemAt(i).getUri());
            else if (data.getData() != null) picked.add(data.getData());
        }
        if (why == FILE && asked != null) { asked.onReceiveValue(picked.isEmpty() ? null : picked.toArray(new Uri[0])); asked = null; }
        if (why == ADD && !picked.isEmpty()) copy(picked);
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); take(i); }

    /** A recording opened or shared from another app. */
    private void take(Intent i) {
        if (i == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        Uri u = Intent.ACTION_VIEW.equals(i.getAction()) ? i.getData() : Intent.ACTION_SEND.equals(i.getAction()) ? i.getParcelableExtra(Intent.EXTRA_STREAM) : null;
        if (u != null && "content".equals(u.getScheme())) copy(Collections.singletonList(u));
    }

    private void copy(List<Uri> picked) {
        if (!ready) { if (early == null) early = new ArrayList<>(); early.addAll(picked); return; }
        new Thread(() -> {
            try {
                tell("copying", "0");
                tell("added", String.join("\n", recordings.add(getContentResolver(), picked, bytes -> tell("copying", String.valueOf(bytes / 1000000)))));
            } catch (IOException | RuntimeException e) {
                Log.e("copy", "failed", e);
                tell("failed", String.valueOf(e.getMessage()));
            }
        }).start();
    }

    private void tell(String what, String value) {
        String call = "window.onPhone?.(" + JSONObject.quote(what) + "," + JSONObject.quote(value) + ")";
        runOnUiThread(() -> page.evaluateJavascript(call, null));
    }

    @Override public void onBackPressed() { back(); } // up to Android 15

    private void back() {
        page.evaluateJavascript("!!window.onBack?.()", done -> { if (!"true".equals(done)) moveTaskToBack(true); });
    }

    @Override protected void onStart() { super.onStart(); tell("here", ""); }

    @Override protected void onStop() { super.onStop(); live.stop(); tell("away", ""); } // nothing is filmed or heard while the app is not seen

    @Override protected void onDestroy() {
        live.stop();
        unregisterReceiver(plugged);
        if (answered != null) answered.countDown();
        closeReport();
        ground.removeAllViews();
        page.destroy();
        super.onDestroy();
    }
}
