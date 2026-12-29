package app.pagesetter;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.FutureTask;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** What the pages of the app ask of the phone, see phone.js: files, the clipboard, other apps, the printer. */
public class Bridge {
    static final String HOME = "https://pagesetter.invalid/";                   // an address that nobody can have; load() answers it
    private static final Object LATER = new Object();                           // the answer comes by itself
    private static final Set<String> FAR = new HashSet<>(Arrays.asList("take", "save", "account", "signin", "signout", "hear", "pages"));
    private static final int NOTE = 1;
    private static final String CHANNEL = "answers", PIECE = "piece", HELD = "held";                             // in the cache: files that come in pieces, and one that waits until the user has chosen its place
    private static final int GRANT = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    private final MainActivity app;
    private final ExecutorService work = Executors.newSingleThreadExecutor();   // the app's own files, one after the other: none is written twice at once
    private final ExecutorService far = Executors.newCachedThreadPool();        // files of other apps, which may first have to come from the Drive
    private final Map<Integer, OutputStream> pieces = new ConcurrentHashMap<>();
    private int count;
    private int waits;                                                          // the call whose answer another screen gives
    private JSONObject given;                                                   // from another app, before the page was there
    private volatile boolean there;                                             // the page is

    private static Account account;                                             // one for as long as the app runs: its key can be renewed only once
    private static volatile Bridge now;                                         // the one of the window that is there

    Bridge(MainActivity app) { this.app = app; now = this; }

    // ---------- the page ----------
    @JavascriptInterface public void call(int id, String name, String json) {
        (FAR.contains(name) ? far : work).execute(() -> {
            try {
                Object value = run(id, name, new JSONObject(json));
                if (value != LATER) done(id, value);
            } catch (Exception e) { failed(id, e); }
        });
    }

    /** A piece of a file that the page gives to us. */
    @JavascriptInterface public void piece(int id, String text) throws IOException { OutputStream o = pieces.get(id); if (o != null) o.write(Base64.decode(text, Base64.DEFAULT)); }

    private void done(int id, Object value) { reply(id, "", value); }
    private void failed(int id, Exception e) { reply(id, problem(e), null); }
    private void reply(int id, String problem, Object value) { script("phoneDone(" + id + "," + JSONObject.quote(problem) + "," + json(value) + ")"); }
    /** What the user is told when something did not work. */
    private static String problem(Exception e) {
        Log.w("PageSetter", e);
        String s = e instanceof ActivityNotFoundException ? "app nahi mila" : e instanceof SecurityException ? "ijazat nahi hai" : e instanceof FileNotFoundException ? "file nahi mili" : e.getMessage();
        return s == null || s.isEmpty() ? e.getClass().getSimpleName() : s;
    }
    private static String json(Object v) { return v == null ? "null" : v instanceof String ? JSONObject.quote((String) v) : v.toString(); }
    private void script(String s) { app.web.post(() -> app.web.evaluateJavascript(s.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"), null)); }

    /** Tells the page something. */
    void say(String name, Object value) { if (there) script("phoneSays('" + name + "'," + json(value) + ")"); }

    /** The back key: the page closes what is open in it. */
    void back() { if (there) say("back", null); else app.moveTaskToBack(true); }

    void close() { there = false; work.shutdown(); far.shutdown(); }

    // ---------- what can be asked for ----------
    private Object run(int id, String name, JSONObject a) throws Exception {
        switch (name) {
            case "start": return start();
            case "begin": pieces.put(++count, new FileOutputStream(piece(count))); return count;
            case "put": put(a); return null;
            case "take": copy(app.getContentResolver().openInputStream(Uri.parse(a.getString("uri"))), a.getString("name")); return null;
            case "remove": remove(Files.my(app, a.getString("name"))); return null;
            case "time": return Files.my(app, a.getString("name")).lastModified();
            case "save": save(Uri.parse(a.getString("uri")), whole(a)); return null;
            case "takes": return takes(a);
            case "apps": return apps();
            case "account": account().warm(); return account().state();
            case "signin": try { account().signIn(); } finally { app.web.postDelayed(this::front, 1200); } return account().state();       // the page in the browser has told how it went
            case "stop": account().cancel(); return null;
            case "signout": return account().signOut();
            case "hear": return hear(a);
            case "hush": account().hush(a.getInt("n")); return null;
            case "pages": return Pictures.pages(Files.my(app, a.getString("file")));
            default:
        }
        app.runOnUiThread(() -> { try { ask(id, name, a); } catch (Exception e) { failed(id, e); } });
        return LATER;
    }

    /** What has to do with the screen. */
    private void ask(int id, String name, JSONObject a) throws Exception {
        switch (name) {
            case "pick": case "camera": case "create": {
                Intent i = name.equals("pick") ? pick(a) : name.equals("camera") ? camera(a.getString("name")) : create(a);
                app.ask(i, a.put("call", name)); waits = id; return;
            }
            case "clip": done(id, clip()); return;
            case "copy": {
                String label = app.getString(R.string.app), text = a.getString("text"), html = a.optString("html");
                clipboard().setPrimaryClip(html.isEmpty() ? ClipData.newPlainText(label, text) : ClipData.newHtmlText(label, text, html)); break;
            }
            case "wait": note(id, a); return;
            case "send": app.startActivity(send(a).setPackage(a.getString("app"))); break;
            case "share": app.startActivity(Intent.createChooser(send(a), null)); break;
            case "launch": launch(a.getString("app")); break;
            case "browse": browse(a.getString("url")); break;
            case "update": update(); break;
            case "view": view(a); break;
            case "print": print(id, a); return;
            case "finish": app.moveTaskToBack(true); break;
            default: throw new IOException(name + "?");
        }
        done(id, null);
    }

    /** The user comes back from the screen that was opened for a. Behind it, above all behind a camera, Android may have closed this app: then the page that asked is gone, and the new one gets the answer together with what was asked for. */
    void came(JSONObject a, int result, Intent data) {
        int id = waits;
        waits = 0;
        far.execute(() -> {
            Map<String, Object> x = new HashMap<>();
            Object value = null;
            String problem = "";
            try { value = chosen(a, result == Activity.RESULT_OK, data); } catch (Exception e) { problem = problem(e); }
            if (id != 0) { reply(id, problem, value); return; }
            x.put("late", a); x.put("value", value); x.put("problem", problem);
            give(new JSONObject(x));
        });
    }

    private Object chosen(JSONObject a, boolean ok, Intent data) throws Exception {
        switch (a.getString("call")) {
            case "camera": return ok && Files.my(app, a.getString("name")).length() > 0;
            case "pick": {
                JSONArray found = new JSONArray();
                if (ok && data != null) for (Uri u : uris(data)) { keep(u); found.put(about(u, true)); }
                return found;
            }
            default: {
                File from = new File(app.getCacheDir(), HELD);
                if (!ok || data == null || data.getData() == null) { from.delete(); return null; }
                keep(data.getData()); save(data.getData(), from); return about(data.getData(), true);
            }
        }
    }

    /** Gives the page something it has not asked for: at once, or when it is there. */
    private void give(JSONObject x) { work.execute(() -> { if (there) say("given", x); else given = x; }); }

    // ---------- ChatGPT ----------
    private Account account() {
        synchronized (Bridge.class) {
            if (account != null) return account;
            Vault vault = new Vault(app.getApplicationContext());
            String version = "";
            try { version = app.getPackageManager().getPackageInfo(app.getPackageName(), 0).versionName; } catch (PackageManager.NameNotFoundException e) { Log.w("PageSetter", e); }
            return account = new Account(new Account.Phone() {
                @Override public String load() { return vault.load(); }
                @Override public void keep(String text) { vault.keep(text); }
                @Override public void open(String address) throws Exception {
                    FutureTask<Void> t = new FutureTask<>(() -> { now.browse(address); return null; });
                    now.app.runOnUiThread(t); t.get();
                }
                @Override public void changed(JSONObject state) { now.say("account", state); }
                @Override public void log(String text, Throwable why) { Log.w("PageSetter", text, why); }
            }, app.getString(R.string.openai), app.getString(R.string.openai_api), version);
        }
    }

    /** Closes the tab of the browser that lies over this app. */
    private void front() { if (!app.isFinishing() && !app.hasWindowFocus()) try { app.startActivity(new Intent(app, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP)); } catch (RuntimeException e) { Log.w("PageSetter", e); } }

    /** Asks ChatGPT. photos: { file, page }: files of the app; page: of a PDF. */
    private JSONObject hear(JSONObject a) throws Exception {
        int n = a.getInt("n");
        List<String> photos = new ArrayList<>();
        JSONArray from = a.getJSONArray("photos");
        for (int i = 0; i < from.length(); i++) { JSONObject p = from.getJSONObject(i); File f = Files.my(app, p.getString("file")); photos.add(p.has("page") ? Pictures.page(f, p.getInt("page")) : Pictures.photo(f)); }
        try { return new JSONObject().put("text", account().ask(n, a.optString("model"), a.getString("text"), photos, a.optBoolean("free"), text -> now.say("heard", new JSONArray(Arrays.asList(n, text))))); }
        catch (Account.Refused e) { return new JSONObject().put("problem", e.getMessage()).put("code", e.code).put("status", e.status); }
    }

    // ---------- the app's own files ----------
    private JSONObject start() throws Exception {
        JSONObject texts = new JSONObject();
        File[] left = app.getCacheDir().listFiles((d, n) -> n.startsWith(PIECE));
        if (left != null) for (File f : left) if (!pieces.containsKey(Integer.parseInt(f.getName().substring(PIECE.length())))) f.delete();
        File[] all = new File(app.getFilesDir(), "my").listFiles((d, n) -> n.endsWith(".json"));
        if (all != null) for (File f : all) texts.put(f.getName(), new String(bytes(new FileInputStream(f)), "UTF-8"));
        there = true;
        JSONObject from = given; given = null;
        return new JSONObject().put("version", app.getPackageManager().getPackageInfo(app.getPackageName(), 0).versionName).put("texts", texts).put("given", from).put("again", app.again).put("gone", app.gone)
            .put("letters", app.getResources().getConfiguration().fontScale);
    }

    private File piece(int id) { return new File(app.getCacheDir(), PIECE + id); }

    /** The file that was given to us in pieces. */
    private File whole(JSONObject a) throws Exception {
        int id = a.getInt("piece");
        FileOutputStream o = (FileOutputStream) pieces.remove(id);
        o.getFD().sync(); o.close();
        File f = piece(id);
        if (f.length() != a.getLong("size")) throw new IOException("file adhoori hai");
        return f;
    }

    /** Writes beside the old file, which stays as it is until the new one is complete. */
    private void put(JSONObject a) throws Exception {
        File to = Files.my(app, a.getString("name")), from;
        if (a.has("text")) {
            from = new File(app.getCacheDir(), "text");
            try (FileOutputStream o = new FileOutputStream(from)) { o.write(a.getString("text").getBytes("UTF-8")); o.getFD().sync(); }
        } else from = whole(a);
        move(from, to);
    }

    private static void move(File from, File to) throws IOException {
        File dir = to.getParentFile();
        if (dir != null && !dir.isDirectory() && !dir.mkdirs()) throw new IOException("folder nahi bana");
        if (!from.renameTo(to)) throw new IOException("jagah kam hai");
    }

    private void copy(InputStream from, String name) throws IOException {
        if (from == null) throw new FileNotFoundException(name);
        File f = File.createTempFile("taken", null, app.getCacheDir());
        try (InputStream in = from; FileOutputStream out = new FileOutputStream(f)) { pour(in, out); out.getFD().sync(); move(f, Files.my(app, name)); } finally { f.delete(); }
    }

    private void remove(File f) throws IOException {
        if (f.exists() && !f.delete()) throw new IOException("nahi hata");
        File dir = f.getParentFile();
        String[] left = dir == null ? null : dir.list();
        if (left != null && left.length == 0) dir.delete();                     // the folder of a file for the AI
    }

    private static void pour(InputStream in, OutputStream out) throws IOException { byte[] b = new byte[1 << 16]; for (int n; (n = in.read(b)) >= 0;) out.write(b, 0, n); }
    private static byte[] bytes(InputStream from) throws IOException { try (InputStream in = from) { ByteArrayOutputStream o = new ByteArrayOutputStream(); pour(in, o); return o.toByteArray(); } }

    /** Answers the page: its own files, those of the app's folder under my/, and under uri/ what the user has chosen. */
    WebResourceResponse load(Uri u) {
        List<String> path = u.getPathSegments();
        try {
            if (!HOME.startsWith(u.getScheme() + "://" + u.getHost() + "/") || path.isEmpty()) throw new FileNotFoundException("" + u);
            String rest = u.getPath().substring(1), kind = path.get(0);
            if (kind.equals("my")) return answer(rest, new FileInputStream(Files.my(app, rest.substring(3))));
            if (kind.equals("uri")) return answer("", app.getContentResolver().openInputStream(Uri.parse(path.get(1))));
            return answer(rest, app.getAssets().open("web/" + rest));
        } catch (IOException | RuntimeException e) {
            Log.w("PageSetter", "" + u, e);
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
    }

    private static WebResourceResponse answer(String name, InputStream in) throws FileNotFoundException {
        if (in == null) throw new FileNotFoundException(name);
        WebResourceResponse r = new WebResourceResponse(type(name), "utf-8", in);
        r.setResponseHeaders(Collections.singletonMap("Cache-Control", "no-store"));
        return r;
    }

    static String type(String name) {
        String end = name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        switch (end) {
            case "js": return "text/javascript";
            case "css": return "text/css";
            case "html": return "text/html";
            case "woff2": return "font/woff2";
            default: String t = MimeTypeMap.getSingleton().getMimeTypeFromExtension(end); return t == null ? "application/octet-stream" : t;
        }
    }

    // ---------- files of the user ----------
    /** What the page has to know of a file. */
    private JSONObject about(Uri u, boolean write) throws JSONException {
        ContentResolver r = app.getContentResolver();
        String name = u.getLastPathSegment(), type = null;
        long size = -1;
        boolean told = false;
        try (Cursor c = r.query(u, null, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int n = c.getColumnIndex(OpenableColumns.DISPLAY_NAME), s = c.getColumnIndex(OpenableColumns.SIZE), f = c.getColumnIndex(DocumentsContract.Document.COLUMN_FLAGS);
                if (n >= 0 && !c.isNull(n)) name = c.getString(n);
                if (s >= 0 && !c.isNull(s)) size = c.getLong(s);
                told = f < 0 || (c.getLong(f) & DocumentsContract.Document.FLAG_SUPPORTS_WRITE) != 0;
            }
        } catch (RuntimeException e) { Log.w("PageSetter", e); }                // some apps give files without telling about them
        if (write && !told) try (ParcelFileDescriptor p = r.openFileDescriptor(u, "rw")) { write = p != null; } catch (IOException | RuntimeException e) { write = false; }       // the files in Downloads can be written, but Android does not say so
        try { type = r.getType(u); } catch (RuntimeException e) { Log.w("PageSetter", e); }
        name = name == null ? "file" : name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]+", " ").trim();
        if (type == null || type.equals("application/octet-stream")) type = type(name);
        if (name.indexOf('.') < 0) { String end = MimeTypeMap.getSingleton().getExtensionFromMimeType(type); if (end != null) name += "." + end; }
        return new JSONObject().put("uri", u.toString()).put("name", name).put("type", type).put("size", size).put("write", write);
    }

    private static Intent pick(JSONObject a) throws JSONException {
        JSONArray types = a.getJSONArray("types");
        String[] all = new String[types.length()];
        for (int i = 0; i < all.length; i++) all[i] = types.getString(i);
        return new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(all.length == 1 ? all[0] : "*/*").putExtra(Intent.EXTRA_MIME_TYPES, all).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, a.optBoolean("many"));
    }

    /** That the file can still be opened tomorrow. */
    private void keep(Uri u) {
        for (int right : new int[] { GRANT, Intent.FLAG_GRANT_READ_URI_PERMISSION }) try { app.getContentResolver().takePersistableUriPermission(u, right); return; } catch (SecurityException e) { Log.w("PageSetter", "not for long: " + u); }
    }

    private static List<Uri> uris(Intent i) {
        List<Uri> all = new ArrayList<>();
        ClipData c = i.getClipData();
        if (c != null) for (int n = 0; n < c.getItemCount(); n++) if (c.getItemAt(n).getUri() != null) all.add(c.getItemAt(n).getUri());
        if (all.isEmpty() && i.getData() != null) all.add(i.getData());
        return all;
    }

    /** A photo from the camera, into a file of the app. */
    private Intent camera(String name) throws IOException {
        File f = Files.my(app, name);
        if (f.getParentFile() != null) f.getParentFile().mkdirs();
        f.createNewFile();
        Uri u = Files.uri(name, f.getName());
        Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, u).addFlags(GRANT);
        i.setClipData(ClipData.newRawUri(null, u));
        return i;
    }

    private Intent create(JSONObject a) throws Exception {
        move(whole(a), new File(app.getCacheDir(), HELD));
        return new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(a.getString("type")).putExtra(Intent.EXTRA_TITLE, a.getString("name"));
    }

    /** Writes a file of the user. */
    private void save(Uri u, File from) throws IOException {
        OutputStream to;
        try { to = app.getContentResolver().openOutputStream(u, "wt"); } catch (FileNotFoundException | IllegalArgumentException | UnsupportedOperationException e) { to = app.getContentResolver().openOutputStream(u, "rwt"); }
        if (to == null) throw new FileNotFoundException("" + u);
        try (InputStream in = new FileInputStream(from); OutputStream out = to) { pour(in, out); } finally { from.delete(); }
    }

    // ---------- other apps ----------
    /** Whether an app takes over a text and files of these types from us. null: it is not on this phone. */
    private Object takes(JSONObject a) throws JSONException {
        PackageManager p = app.getPackageManager();
        String name = a.getString("app");
        return p.getLaunchIntentForPackage(name) == null ? null : (Object) (p.resolveActivity(send(a).setPackage(name), 0) != null);
    }

    /** The apps that the user can start. */
    private JSONArray apps() throws JSONException {
        PackageManager p = app.getPackageManager();
        List<String[]> all = new ArrayList<>();
        for (ResolveInfo r : p.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)) if (!r.activityInfo.packageName.equals(app.getPackageName())) all.add(new String[] { r.activityInfo.packageName, r.loadLabel(p).toString() });
        Collections.sort(all, (x, y) -> x[1].compareToIgnoreCase(y[1]));
        JSONArray found = new JSONArray();
        for (String[] x : all) found.put(new JSONObject().put("app", x[0]).put("name", x[1]));
        return found;
    }

    /** Text and files for another app. */
    private Intent send(JSONObject a) throws JSONException {
        JSONArray files = a.optJSONArray("files");
        ArrayList<Uri> all = new ArrayList<>();
        String type = null;
        for (int i = 0; files != null && i < files.length(); i++) {
            JSONObject f = files.getJSONObject(i);
            String t = f.optString("type", "application/octet-stream");
            all.add(Files.uri(f.getString("file"), f.getString("name")));
            type = type == null || type.equals(t) ? t : type.startsWith("image/") && t.startsWith("image/") ? "image/*" : "*/*";
        }
        Intent i = new Intent(all.size() > 1 ? Intent.ACTION_SEND_MULTIPLE : Intent.ACTION_SEND).setType(type == null ? "text/plain" : type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        String text = a.optString("text");
        if (!text.isEmpty()) i.putExtra(Intent.EXTRA_TEXT, text);
        if (all.size() == 1) i.putExtra(Intent.EXTRA_STREAM, all.get(0)); else if (!all.isEmpty()) i.putParcelableArrayListExtra(Intent.EXTRA_STREAM, all);
        if (!all.isEmpty()) {
            ClipData c = ClipData.newRawUri(null, all.get(0));                  // the right to read them goes with this
            for (Uri u : all.subList(1, all.size())) c.addItem(new ClipData.Item(u));
            i.setClipData(c);
        }
        return i;
    }

    private void launch(String name) {
        Intent i = app.getPackageManager().getLaunchIntentForPackage(name);
        if (i == null) throw new ActivityNotFoundException(name);
        app.startActivity(i);
    }

    /** Opens a page in the browser, in a tab over this app where it can do that. */
    private void browse(String url) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        if (url.startsWith("http")) {
            ResolveInfo r = app.getPackageManager().resolveActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.example.com")).addCategory(Intent.CATEGORY_BROWSABLE), PackageManager.MATCH_DEFAULT_ONLY);
            if (r != null && !r.activityInfo.packageName.equals("android")) i.setPackage(r.activityInfo.packageName);                 // the browser itself, not the app that a page belongs to
            Bundle tab = new Bundle();
            tab.putBinder("android.support.customtabs.extra.SESSION", null);
            i.putExtras(tab).putExtra("android.support.customtabs.extra.TOOLBAR_COLOR", app.getColor(R.color.bar)).putExtra("android.support.customtabs.extra.SHARE_MENU_ITEM", true);
        }
        app.startActivity(i);
    }

    /** Opens the page of the store where that is updated which shows the pages of all apps: Chrome, on most phones with Android 7 to 9, or else Android System WebView. */
    @SuppressLint("PrivateApi")
    private void update() {
        PackageInfo p = null;
        try { p = Build.VERSION.SDK_INT >= 26 ? WebView.getCurrentWebViewPackage() : (PackageInfo) Class.forName("android.webkit.WebViewFactory").getMethod("getLoadedPackageInfo").invoke(null); } catch (ReflectiveOperationException e) { /* then it is the second one */ }
        String name = p != null && p.packageName.contains("chrome") ? p.packageName : "com.google.android.webview";
        try { browse("market://details?id=" + name); } catch (ActivityNotFoundException e) { browse("https://play.google.com/store/apps/details?id=" + name); }
    }

    /** Opens a document in Word or Excel, or in another app that can do it. */
    private void view(JSONObject a) throws JSONException {
        Uri u = Files.uri(a.getString("file"), a.getString("name"));
        Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(u, a.getString("type")).addFlags(GRANT);
        i.setClipData(ClipData.newRawUri(null, u));
        try { app.startActivity(new Intent(i).setPackage(a.getString("app"))); } catch (ActivityNotFoundException e) {
            boolean other = false;
            for (ResolveInfo r : app.getPackageManager().queryIntentActivities(i, 0)) other |= !r.activityInfo.packageName.equals(app.getPackageName());
            if (!other) throw e;
            app.startActivity(Intent.createChooser(i, null));
        }
    }

    /** Another app has given us something. */
    void given(Intent i) {
        String action = i == null || i.getAction() == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0 ? "" : i.getAction();
        work.execute(() -> {
            try {
                JSONObject x = new JSONObject();
                boolean write = (i.getFlags() & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != 0;
                switch (action) {
                    case "app.pagesetter.PAGE": x.put("make", "docx"); break;
                    case "app.pagesetter.SHEET": x.put("make", "xlsx"); break;
                    case Intent.ACTION_VIEW: case Intent.ACTION_EDIT: if (i.getData() == null || "pagesetter".equals(i.getData().getScheme())) return; keep(i.getData()); x.put("open", about(i.getData(), write)); break;
                    case Intent.ACTION_PROCESS_TEXT: x.put("text", "" + i.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)); break;
                    case Intent.ACTION_SEND: case Intent.ACTION_SEND_MULTIPLE: {
                        JSONArray files = new JSONArray();
                        List<Uri> all = action.equals(Intent.ACTION_SEND) ? Collections.singletonList(i.<Uri>getParcelableExtra(Intent.EXTRA_STREAM)) : i.<Uri>getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                        if (all != null) for (Uri u : all) if (u != null) files.put(about(u, false));
                        CharSequence text = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
                        if (files.length() > 0) x.put("files", files); else if (text != null) x.put("text", text.toString()).put("html", i.getStringExtra(Intent.EXTRA_HTML_TEXT)); else return;
                        break;
                    }
                    default: return;
                }
                give(x);
            } catch (Exception e) { Log.w("PageSetter", e); }
        });
    }

    // ---------- clipboard ----------
    private ClipboardManager clipboard() { return (ClipboardManager) app.getSystemService(Context.CLIPBOARD_SERVICE); }

    private JSONObject clip() throws JSONException {
        ClipData c = clipboard().getPrimaryClip();
        if (c == null || c.getItemCount() == 0) return null;
        ClipDescription d = c.getDescription();
        StringBuilder text = new StringBuilder();
        String html = c.getItemAt(0).getHtmlText();
        for (int i = 0; i < c.getItemCount(); i++) { CharSequence t = c.getItemAt(i).getText(); if (t == null && i == 0 && html != null) t = c.getItemAt(0).coerceToText(app); if (t != null) text.append(i > 0 ? "\n" : "").append(t); }
        JSONObject x = new JSONObject().put("text", text.toString()).put("html", html == null ? "" : html).put("own", d != null && app.getString(R.string.app).contentEquals(d.getLabel() == null ? "" : d.getLabel()));
        if (Build.VERSION.SDK_INT >= 26 && d != null && d.getTimestamp() > 0) x.put("time", d.getTimestamp());
        return x;
    }

    // ---------- the note that a question waits ----------
    private void note(int id, JSONObject a) throws JSONException {
        NotificationManager m = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (!a.getBoolean("on")) { m.cancel(NOTE); done(id, null); return; }
        String title = a.getString("title"), text = a.getString("text");
        app.allow("android.permission.POST_NOTIFICATIONS", () -> {
            Notification.Builder b;
            if (Build.VERSION.SDK_INT >= 26) {
                m.createNotificationChannel(new NotificationChannel(CHANNEL, app.getString(R.string.answers), NotificationManager.IMPORTANCE_LOW));
                b = new Notification.Builder(app, CHANNEL).setTimeoutAfter(20 * 60000);
            } else b = new Notification.Builder(app);
            PendingIntent back = PendingIntent.getActivity(app, 0, new Intent(app, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            m.notify(NOTE, b.setSmallIcon(R.drawable.note).setColor(app.getColor(R.color.bar)).setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text)).setContentIntent(back).setAutoCancel(true).build());
            done(id, null);
        });
    }

    // ---------- paper ----------
    /** Prints what is laid out for it in the page, or makes a PDF of it, as the user chooses. */
    private void print(int id, JSONObject a) throws JSONException {
        PrintAttributes.MediaSize paper = PrintAttributes.MediaSize.ISO_A4;
        PrintDocumentAdapter page = app.web.createPrintDocumentAdapter(a.getString("name"));
        ((PrintManager) app.getSystemService(Context.PRINT_SERVICE)).print(a.getString("name"), new PrintDocumentAdapter() {
            @Override public void onStart() { page.onStart(); }
            @Override public void onLayout(PrintAttributes old, PrintAttributes now, CancellationSignal stop, LayoutResultCallback back, Bundle extras) { page.onLayout(old, now, stop, back, extras); }
            @Override public void onWrite(PageRange[] pages, ParcelFileDescriptor to, CancellationSignal stop, WriteResultCallback back) { page.onWrite(pages, to, stop, back); }
            @Override public void onFinish() { page.onFinish(); done(id, null); }                                    // now the page may take it away
        }, new PrintAttributes.Builder().setMediaSize(a.optBoolean("lying") ? paper.asLandscape() : paper.asPortrait()).setMinMargins(PrintAttributes.Margins.NO_MARGINS).build());
    }
}
