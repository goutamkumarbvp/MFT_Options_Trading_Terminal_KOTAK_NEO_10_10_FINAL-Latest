package app.pagesetter;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The user's own ChatGPT account, asked directly: "Sign in with ChatGPT", which OpenAI offers to programs that run on the user's own device. The user signs in once, in the
 * browser, and allows their plan to be used here; the password is never seen here. By the rules of Account.cs of Page Setter for Windows. Nothing of Android is in this file,
 * so that it can be tried without a phone.
 */
final class Account {
    /** What the phone does for it. */
    interface Phone {
        String load();                                                          // what was kept, or null
        void keep(String text);                                                 // encrypted
        void open(String address) throws Exception;                             // in the browser
        void changed(JSONObject state);
        void log(String text, Throwable why);
    }

    /** Gets the answer as far as it is there. */
    interface Progress { void so(String text); }

    /** OpenAI, or the way to it, has said no. The message is for the user. */
    static final class Refused extends Exception {
        final String code;
        final int status;                                                       // 0: nothing came back
        Refused(String text, String code, int status) { super(text); this.code = code; this.status = status; }
        Refused(String text) { this(text, "", -1); }
    }

    private static final String WAY = "/auth/callback", STRANGER = "dynamic_agent_client", RIGHT = "chatgpt.tokens.use.direct", RIGHTS = "openid profile email offline_access resource.invoke " + RIGHT, RESOURCE = "https://api.openai.com/v1";
    private static final String GONE = "ChatGPT ka sign in khatam ho gaya hai. Dobara 'Sign in with ChatGPT' dabayein.", OTHER = "ChatGPT ki app se (Copy dabakar) kaam chalta rahega.";
    private static final String PLAN = "OpenAI ne is account par seedhe jawab ki ijazat nahi di. Iske liye ChatGPT ka Plus ya Pro plan chahiye. " + OTHER;
    private static final String RULES = "You answer from inside a Word document or Excel sheet on the user's phone: the answer goes into the user's file as it is, or is read beside it. So no greeting, no remarks about yourself, no offer at the end. Use Markdown for headings, lists, tables and bold text. Today is ";
    private static final Set<String> ENDED = new HashSet<>(Arrays.asList("invalid_grant", "invalid_client", "invalid_refresh_token", "token_expired", "refresh_token_expired", "refresh_token_invalidated", "refresh_token_reused"));
    private static final long DAY = 86400000L;

    private final Phone phone;
    private final String house, api, version;
    private final Object next = new Object();                                   // for the next key: there is only one way to it, and it can be gone once
    private final Map<Integer, Call> calls = new ConcurrentHashMap<>();
    private JSONObject pass = new JSONObject();                                 // { client, host, mail, access, refresh, until, asked, models: [{ id, name, low, sees }] }; never changed, only replaced
    private int stay;                                                           // another number after each signing in or out
    private volatile JSONObject places;
    private volatile ServerSocket door;                                         // open while the user signs in
    private volatile boolean busy, stop, again, barred, plain;                  // again: has to be asked for their plan once more; plain: no extras in a question

    Account(Phone phone, String house, String api, String version) {
        this.phone = phone; this.house = house; this.api = api; this.version = version;
        try { String s = phone.load(); if (s != null) pass = new JSONObject(s); } catch (JSONException e) { phone.log("account", e); }
    }

    // ---------- what is known ----------
    private synchronized JSONObject pass() { return pass; }
    private synchronized int stay() { return stay; }

    /** Changes what is known, and keeps it. False when the user has signed out, or in again, since then. */
    private synchronized boolean keep(int since, Object... pairs) throws JSONException {
        if (stay != since) return false;
        JSONObject now = new JSONObject(pass.toString());
        for (int i = 0; i < pairs.length; i += 2) now.put((String) pairs[i], pairs[i + 1]);                       // null takes it away
        pass = now;
        phone.keep(now.toString());
        return true;
    }

    /** Forgets the account. The two numbers stay: with them OpenAI knows this app again. */
    private synchronized boolean leave(int since) throws JSONException {
        if (!keep(since, "mail", null, "access", null, "refresh", null, "until", null, "asked", null, "models", null)) return false;
        stay++;
        return true;
    }

    private static String text(JSONObject o, String name) { Object v = o == null ? null : o.opt(name); return v == null || v == JSONObject.NULL || v instanceof JSONObject || v instanceof JSONArray ? "" : v.toString(); }
    private static JSONArray list(JSONObject o, String name) { JSONArray a = o == null ? null : o.optJSONArray(name); return a == null ? new JSONArray() : a; }
    private boolean on() { return !text(pass(), "refresh").isEmpty(); }
    private static boolean late(JSONObject p) { return p.optLong("until") < System.currentTimeMillis() + 120000; }
    private static boolean stale(JSONObject p) { return p.optLong("asked") < System.currentTimeMillis() - DAY; }

    /** For the page: whether the user is signed in, and with which models. */
    JSONObject state() throws JSONException {
        JSONObject p = pass();
        JSONArray models = new JSONArray(), all = list(p, "models");
        for (int i = 0; i < all.length(); i++) models.put(new JSONArray().put(text(all.getJSONObject(i), "id")).put(text(all.getJSONObject(i), "name")));
        return new JSONObject().put("on", on()).put("busy", busy).put("barred", barred).put("mail", text(p, "mail")).put("models", models);
    }

    private void changed() { try { phone.changed(state()); } catch (JSONException e) { phone.log("account", e); } }

    /** The user is about to ask: a key that has ended is replaced now. */
    void warm() {
        JSONObject p = pass();
        if (on() && (late(p) || stale(p))) new Thread(() -> { try { learn(key(null), false); } catch (Refused | JSONException e) { phone.log("warm", e); } }).start();       // the one who asks gets to know why
    }

    // ---------- signing in ----------
    /** Has the user sign in, in the browser. Returns when that is done. */
    void signIn() throws Refused, JSONException {
        synchronized (this) { if (busy || on()) return; busy = true; stop = barred = false; }
        changed();
        try { enter(); } catch (IOException e) { throw new Refused("Is phone par sign in ka raasta nahi khula: " + e.getMessage()); } finally { busy = false; changed(); }
    }

    void cancel() { stop = true; ServerSocket d = door; if (d != null) try { d.close(); } catch (IOException e) { phone.log("door", e); } }

    /** The way back from the browser: what it has to come with, and what it has come with. */
    private static final class Visit {
        String host, state, says = "";                                          // says: what the page in the browser tells the user in the end
        Map<String, String> with;
        final CountDownLatch come = new CountDownLatch(1), settled = new CountDownLatch(1);
    }

    private void enter() throws Refused, JSONException, IOException {
        int since = stay();
        JSONObject p = pass();
        if (text(p, "host").isEmpty()) { keep(since, "host", "urn:uuid:" + UUID.randomUUID()); p = pass(); }
        String client = text(p, "client"), to = place("authorization_endpoint"), nonce = secret(), proof = secret();
        Visit v = new Visit();
        try (ServerSocket d = new ServerSocket(0, 8, InetAddress.getByAddress(new byte[] { 127, 0, 0, 1 }))) {
            door = d;
            v.host = "127.0.0.1:" + d.getLocalPort(); v.state = secret();
            String back = "http://" + v.host + WAY;
            String with = form("client_id", client.isEmpty() ? STRANGER : client, "response_type", "code", "redirect_uri", back, "scope", RIGHTS, "resource", RESOURCE, "state", v.state, "nonce", nonce,
                "code_challenge_method", "S256", "code_challenge", hashed(proof), "ext_agent_host_id", text(p, "host"));
            if (client.isEmpty()) with += "&" + form("agent_name_hint", "Page Setter");
            if (again) with += "&prompt=consent";
            Thread serving = new Thread(() -> {
                while (!d.isClosed()) try { Socket s = d.accept(); new Thread(() -> serve(s, v)).start(); } catch (IOException e) { break; }        // a browser may open a line and say nothing on it
                v.come.countDown();
            });
            serving.start();
            if (stop) throw new Refused("Aapne rok diya. " + OTHER);
            try { phone.open(to + "?" + with); } catch (Exception e) { phone.log("browser", e); throw new Refused("Browser nahi khula. Play Store se Chrome lagayein ya update karein, phir dobara dabayein."); }
            boolean in = false;
            try { in = v.come.await(10, TimeUnit.MINUTES); } catch (InterruptedException e) { stop = true; }
            if (v.with == null) {
                keep(since, "client", null);                                    // OpenAI may not know the number any more; then its page could not come back
                throw new Refused(in || stop ? "Aapne rok diya. " + OTHER : "10 minute tak browser se jawab nahi aaya. Dobara koshish karein.");
            }
            try { settle(since, client, v.with, nonce, proof, back); v.says = "ChatGPT Page Setter se jud gaya."; }
            catch (Refused e) { v.says = "ChatGPT nahi juda. " + e.getMessage(); throw e; }
            finally { v.settled.countDown(); }
        } finally { door = null; }
    }

    /** Exchanges what the browser has brought for a key. */
    private void settle(int since, String client, Map<String, String> with, String nonce, String proof, String back) throws Refused, JSONException {
        String error = with.get("error"), code = with.get("code"), mine = with.containsKey("client_id") ? with.get("client_id") : client;
        if (error != null) throw new Refused(error.equals("access_denied") ? "Browser me ijazat nahi di gayi." : "OpenAI ne mana kiya: " + error.replaceAll("[^\\w. -]", ""));
        if (code == null || code.isEmpty() || !mine.matches("[A-Za-z0-9_-]{1,200}") || mine.equals(STRANGER) || !client.isEmpty() && !mine.equals(client)) { keep(since, "client", null); throw new Refused("OpenAI ne sign in poora nahi kiya. Dobara koshish karein."); }
        keep(since, "client", mine);                                            // it is good for the next time too, whatever happens now
        JSONObject a;
        try { a = ask(place("token_endpoint"), null, form("grant_type", "authorization_code", "client_id", mine, "code", code, "code_verifier", proof, "redirect_uri", back, "resource", RESOURCE), 30000); }
        catch (Refused e) {
            if (e.code.equals("invalid_client")) keep(since, "client", null);
            if (e.code.equals("invalid_grant")) { barred = true; throw new Refused(PLAN); }
            throw e;
        }
        JSONObject who = claims(text(a, "id_token"));
        String iss = text(who, "iss");
        if (!text(who, "nonce").equals(nonce) || !(iss.endsWith("/") ? iss.substring(0, iss.length() - 1) : iss).equals(house) || !text(who, "aud").equals(mine) && !has(list(who, "aud"), mine)) throw new Refused("OpenAI ka jawab is sign in ka nahi tha. Dobara koshish karein.");
        again = !Arrays.asList(text(a, "scope").split(" ")).contains(RIGHT);
        if (again) throw new Refused("Plan use karne ki ijazat nahi mili. Dobara 'Sign in with ChatGPT' dabayein aur us page par ijazat dein.");
        Object[] got = filled(a, "");
        int now;
        synchronized (this) { if (stay != since) throw new Refused("Dobara koshish karein."); now = ++stay; keep(now, "access", got[1], "refresh", got[3], "until", got[5], "mail", text(who, "email"), "models", null, "asked", null); }
        try { learn((String) got[1], true); } catch (Refused e) {               // else they are read before the first question
            if (e.status != 403) return;
            barred = PLAN.equals(e.getMessage());
            if (leave(now)) revoke(mine, (String) got[3], 10000);
            throw e;
        }
    }

    private static boolean has(JSONArray all, String s) { for (int i = 0; i < all.length(); i++) if (s.equals(all.opt(i))) return true; return false; }

    /** Answers a browser at the door. Whoever comes without what only our own page knows is sent away. */
    private void serve(Socket c, Visit v) {
        try (Socket s = c) {
            s.setSoTimeout(15000);
            InputStream in = s.getInputStream();
            StringBuilder head = new StringBuilder();
            byte[] b = new byte[8192];
            for (int n; head.indexOf("\r\n\r\n") < 0 && head.length() < 40000 && (n = in.read(b)) > 0;) head.append(new String(b, 0, n, "ISO-8859-1"));
            Matcher m = Pattern.compile("^GET ([^\\s?]*)\\??(\\S*) HTTP/1\\.[01]\\r\\n").matcher(head);
            Map<String, String> with = m.find() && WAY.equals(m.group(1)) && Pattern.compile("\\r\\nHost: *" + Pattern.quote(v.host) + " *\\r\\n", Pattern.CASE_INSENSITIVE).matcher(head).find() ? parts(m.group(2)) : null;
            String state = with == null ? null : with.get("state"), says = "Yahan kuch nahi hai.";
            boolean ours = false;
            if (state != null) synchronized (v) { if (v.with == null && MessageDigest.isEqual(state.getBytes("UTF-8"), v.state.getBytes("UTF-8"))) { v.with = with; ours = true; } }
            if (ours) { v.come.countDown(); v.settled.await(2, TimeUnit.MINUTES); says = v.says; }
            else if (state != null) says = "Yeh page purana hai. Page Setter me 'Sign in with ChatGPT' dobara dabayein.";
            byte[] page = ("<!doctype html><html lang=hi-Latn><meta charset=utf-8><meta name=viewport content=\"width=device-width\"><title>Page Setter</title><style>body{font:18px/1.6 sans-serif;max-width:34em;margin:12vh auto;padding:0 24px;color:#1f2430}h1{font-size:26px;color:#1f5fbf}" +
                "a{display:block;margin-top:28px;padding:14px;border-radius:12px;background:#1f5fbf;color:#fff;text-align:center;text-decoration:none}</style><h1>Page Setter</h1><p>" + says.replace("&", "&amp;").replace("<", "&lt;") +
                "</p><a href=\"pagesetter://back\">Page Setter par wapas jaayein</a><script>history.replaceState(null,'','/')</script></html>").getBytes("UTF-8");
            OutputStream out = s.getOutputStream();
            out.write(("HTTP/1.1 " + (ours ? "200 OK" : "404 Not Found") + "\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + page.length + "\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
            out.write(page); out.flush();
        } catch (IOException | InterruptedException e) { phone.log("browser gone", e); }
    }

    /** The names and values in an address. Null when a name stands there twice. */
    private static Map<String, String> parts(String s) throws IOException {
        Map<String, String> all = new HashMap<>();
        for (String part : s.split("&")) {
            int i = part.indexOf('=');
            try { if (all.put(i < 0 ? part : part.substring(0, i), i < 0 ? "" : URLDecoder.decode(part.substring(i + 1), "UTF-8")) != null) return null; } catch (IllegalArgumentException e) { return null; }
        }
        return all;
    }

    private static String secret() { byte[] b = new byte[32]; new SecureRandom().nextBytes(b); return sixty(b); }
    private static String hashed(String s) throws IOException { try { return sixty(MessageDigest.getInstance("SHA-256").digest(s.getBytes("UTF-8"))); } catch (java.security.NoSuchAlgorithmException e) { throw new IOException(e); } }

    // base64 for addresses: Android has the one of Java only from version 8 on
    private static final String SIGNS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    private static String sixty(byte[] b) {
        StringBuilder s = new StringBuilder();
        int bits = 0, have = 0;
        for (byte x : b) { bits = bits << 8 | x & 255; for (have += 8; have >= 6;) { have -= 6; s.append(SIGNS.charAt(bits >> have & 63)); } }
        return have > 0 ? s.append(SIGNS.charAt(bits << 6 - have & 63)).toString() : s.toString();
    }

    /** What an ID token says. It came from OpenAI itself, over a line that is secured: so its signature need not be looked at. */
    private static JSONObject claims(String token) {
        String[] p = token.split("\\.");
        if (p.length != 3) return null;
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        int bits = 0, have = 0;
        for (char c : p[1].toCharArray()) { int n = SIGNS.indexOf(c); if (n < 0) continue; bits = bits << 6 | n; have += 6; if (have >= 8) { have -= 8; o.write(bits >> have); } }
        try { return new JSONObject(o.toString("UTF-8")); } catch (IOException | JSONException e) { return null; }
    }

    // ---------- the key ----------
    /** The key for the next request. It is good for an hour; then OpenAI gives another one. refused: one that is not good any more, or null. */
    private String key(String refused) throws Refused, JSONException {
        synchronized (next) {
            int since;
            JSONObject p;
            synchronized (this) { since = stay; p = pass; }
            String client = text(p, "client"), access = text(p, "access"), refresh = text(p, "refresh");
            if (refresh.isEmpty()) throw new Refused(GONE, "signed_out", -1);
            if (!access.equals(refused) && !late(p)) return access;
            JSONObject a;
            try { a = ask(place("token_endpoint"), null, form("grant_type", "refresh_token", "client_id", client, "refresh_token", refresh, "resource", RESOURCE), 30000); }
            catch (Refused e) {
                if (!ENDED.contains(e.code)) throw e;
                if (leave(since) && e.code.equals("invalid_client")) keep(stay(), "client", null);
                changed();
                throw new Refused(GONE, "signed_out", -1);
            }
            Object[] got = filled(a, refresh);
            if (keep(since, got)) return (String) got[1];
            revoke(client, (String) got[3], 10000);                             // the user has signed out just now
            throw new Refused(GONE, "signed_out", -1);
        }
    }

    private static Object[] filled(JSONObject a, String old) throws Refused {
        String access = text(a, "access_token"), refresh = text(a, "refresh_token");
        double lasts = a.optDouble("expires_in", -1);
        if (refresh.isEmpty()) refresh = old;
        if (access.isEmpty() || refresh.isEmpty() || !(lasts >= 0)) throw new Refused("OpenAI ka jawab adhoora tha. Dobara koshish karein.");
        return new Object[] { "access", access, "refresh", refresh, "until", System.currentTimeMillis() + (long) (Math.min(lasts, 1e6) * 1000) };
    }

    /** Signs out: here at once, and at OpenAI. False when OpenAI could not be told. */
    boolean signOut() throws JSONException {
        JSONObject p = pass();
        if (!on() || !leave(stay())) return true;
        for (Integer n : calls.keySet()) hush(n);
        changed();
        return revoke(text(p, "client"), text(p, "refresh"), 15000);
    }

    private boolean revoke(String client, String refresh, int wait) {
        for (int i = 0; i < 2; i++) try { ask(place("revocation_endpoint"), null, form("token", refresh, "token_type_hint", "refresh_token", "client_id", client), wait); return true; } catch (Refused e) { if (e.status > 0 && e.status < 500) return false; }
        return false;
    }

    // ---------- asking ----------
    /** Reads which models the account has. */
    private void learn(String key, boolean now) throws Refused, JSONException {
        int since = stay();
        if (!now && !stale(pass())) return;
        JSONArray all = new JSONArray(), from = list(ask(api + "/models", key, null, 30000), "models");
        for (int i = 0; i < from.length(); i++) {
            JSONObject m = from.optJSONObject(i);
            String id = text(m, "slug"), name = text(m, "display_name"), shown = text(m, "visibility");
            if (id.isEmpty() || !shown.isEmpty() && !shown.equals("list")) continue;
            JSONArray takes = list(m, "input_modalities"), efforts = list(m, "supported_reasoning_levels");
            boolean low = false;
            for (int k = 0; k < efforts.length(); k++) low |= "low".equals(text(efforts.optJSONObject(k), "effort"));
            all.put(new JSONObject().put("id", id).put("name", name.isEmpty() ? id : name).put("low", low).put("sees", takes.length() == 0 || has(takes, "image")));
        }
        if (all.length() > 0 && keep(since, "models", all, "asked", System.currentTimeMillis())) changed();
    }

    /** The model the user has chosen, else the first: OpenAI has them in its own order. sees: it has to look at a picture. */
    private JSONObject chosen(String id, boolean sees) {
        JSONArray all = list(pass(), "models");
        JSONObject first = null;
        for (int i = 0; i < all.length(); i++) {
            JSONObject m = all.optJSONObject(i);
            if (m == null || sees && !m.optBoolean("sees")) continue;
            if (text(m, "id").equals(id)) return m;
            if (first == null) first = m;
        }
        return first;
    }

    /** A question on its way. */
    private static final class Call { volatile boolean off; volatile HttpURLConnection line; }

    /** Nobody waits for this answer any more. */
    void hush(int n) { Call c = calls.remove(n); if (c == null) return; c.off = true; HttpURLConnection l = c.line; if (l != null) new Thread(l::disconnect).start(); }             // that may take as long as something is being read

    /** Asks, and returns the complete answer. photos: pictures that go along, as "data:" addresses. free: an open question, not one about text that is there: it may look on the web, and need not think long. */
    String ask(int n, String model, String question, List<String> photos, boolean free, Progress so) throws Refused, JSONException {
        Call c = new Call();
        calls.put(n, c);
        String key = null, refused = null, asked = null;                        // refused: the key that was not taken; asked: the model, when it was not there
        boolean bare = plain, waited = false;
        try {
            for (;;) try {
                key = key(refused);
                if (list(pass(), "models").length() == 0 || asked != null) learn(key, true);
                JSONObject m = chosen(model, !photos.isEmpty());
                if (m == null || text(m, "id").equals(asked)) throw new Refused("Is account me aisa koi model nahi mila" + (photos.isEmpty() ? "." : " jo photo dekh sake."));
                asked = text(m, "id");
                String answer = hear(c, key, body(m, question, photos, free, bare), so);
                plain |= bare;
                warm();
                return answer;
            } catch (Refused e) {
                if (c.off) throw e;
                if (e.code.equals("model_not_found") && asked != null) continue;
                asked = null;
                if (e.status == 401 && refused == null) refused = key;
                else if (e.status == 401) { leave(stay()); changed(); throw e; }
                else if ((e.status == 400 || e.code.contains("unsupported")) && !e.code.contains("context") && free && !bare) bare = true;                 // something of that it does not take: the question alone
                else if ((e.status == 0 || e.status >= 500) && !waited) { waited = true; try { Thread.sleep(1000); } catch (InterruptedException x) { throw e; } }
                else throw e;
            }
        } finally { calls.remove(n, c); }
    }

    /** bare: without what not every account or model takes. */
    private static String body(JSONObject m, String question, List<String> photos, boolean free, boolean bare) throws JSONException {
        JSONArray content = new JSONArray().put(new JSONObject().put("type", "input_text").put("text", question));
        for (String p : photos) content.put(new JSONObject().put("type", "input_image").put("detail", "high").put("image_url", p));
        JSONObject b = new JSONObject().put("model", text(m, "id")).put("input", new JSONArray().put(new JSONObject().put("role", "user").put("content", content))).put("store", false).put("stream", true);
        if (free) b.put("instructions", RULES + new SimpleDateFormat("d MMMM yyyy", Locale.ENGLISH).format(new Date()) + ".");
        if (free && !bare) { b.put("tools", new JSONArray().put(new JSONObject().put("type", "web_search"))); if (m.optBoolean("low")) b.put("reasoning", new JSONObject().put("effort", "low")); }
        return b.toString();
    }

    /** Asks once, and listens until the answer is complete. */
    private String hear(Call c, String key, String body, Progress so) throws Refused {
        StringBuilder all = new StringBuilder();
        boolean aside = false, began = false;                                   // what it says to itself; there was something of the answer
        long told = 0;
        HttpURLConnection r = null;
        try {
            c.line = r = request(api + "/responses", key, 120000);
            r.setReadTimeout(300000);
            r.setRequestProperty("Accept", "text/event-stream");
            if (c.off) throw new IOException("stopped");
            BufferedReader s = new BufferedReader(new InputStreamReader(post(r, "application/json", body), "UTF-8"));
            for (String line; !c.off && (line = s.readLine()) != null;) {
                JSONObject e = null;
                if (line.startsWith("data:")) try { e = new JSONObject(line.substring(5)); } catch (JSONException x) { continue; }
                switch (text(e, "type")) {
                    case "response.output_item.added": {
                        JSONObject item = e.optJSONObject("item");
                        aside = text(item, "phase").equals("commentary");
                        if (text(item, "type").matches("message|reasoning")) break;
                        all.setLength(0); so.so("");                            // it goes and looks on the web: what it has said before was only "let me see"
                        break;
                    }
                    case "response.output_text.delta": case "response.refusal.delta":
                        if (aside) break;
                        began = true; all.append(text(e, "delta"));
                        if (System.currentTimeMillis() - told > 150) { told = System.currentTimeMillis(); so.so(all.toString()); }
                        break;
                    case "response.completed": return all.toString();
                    case "response.incomplete": throw new Refused("Jawab beech me ruk gaya. Dobara poochhein, ya sawal chhota karein.");
                    case "response.failed": throw why(e.optJSONObject("response"), 200);
                    case "error": throw why(e, 200);
                    default:
                }
            }
            throw new IOException("The answer ended too early.");
        } catch (IOException e) {
            Refused why = why(c.off ? null : r, e);
            throw why.status == 0 && began ? new Refused(why.getMessage(), "cut", -1) : why;                      // not once more, when it was nearly there
        } finally { if (r != null) r.disconnect(); }
    }

    // ---------- the web ----------
    /** An address that OpenAI has for signing in. */
    private String place(String name) throws Refused {
        if (places == null) { JSONObject all = ask(house + "/.well-known/openid-configuration", null, null, 30000); if (house.equals(text(all, "issuer"))) places = all; }
        String s = text(places, name);
        if (!s.startsWith(house + "/")) throw new Refused("OpenAI ka jawab samajh nahi aaya. Thodi der baad dobara koshish karein.");
        return s;
    }

    private static String form(String... pairs) {
        StringBuilder b = new StringBuilder();
        try { for (int i = 0; i < pairs.length; i += 2) b.append(i == 0 ? "" : "&").append(pairs[i]).append('=').append(URLEncoder.encode(pairs[i + 1], "UTF-8").replace("+", "%20")); } catch (IOException e) { throw new IllegalStateException(e); }
        return b.toString();
    }

    private HttpURLConnection request(String address, String key, int wait) throws IOException {
        HttpURLConnection r = (HttpURLConnection) new URL(address).openConnection();
        r.setInstanceFollowRedirects(false); r.setUseCaches(false); r.setConnectTimeout(Math.min(wait, 30000)); r.setReadTimeout(wait);
        r.setRequestProperty("User-Agent", "PageSetter/" + version);
        if (key != null) r.setRequestProperty("Authorization", "Bearer " + key);
        return r;
    }

    private static InputStream post(HttpURLConnection r, String type, String body) throws IOException {
        byte[] b = body.getBytes("UTF-8");
        r.setRequestMethod("POST"); r.setDoOutput(true); r.setFixedLengthStreamingMode(b.length); r.setRequestProperty("Content-Type", type);
        try (OutputStream o = r.getOutputStream()) { o.write(b); }
        if (r.getResponseCode() / 100 != 2) throw new IOException("" + r.getResponseCode());
        return r.getInputStream();
    }

    private static String whole(InputStream in) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[8192];
        for (int n; (n = in.read(b)) > 0 && o.size() < 5000000;) o.write(b, 0, n);
        return o.toString("UTF-8");
    }

    /** Asks for something short. key, form: null when there is none. */
    private JSONObject ask(String address, String key, String form, int wait) throws Refused {
        HttpURLConnection r = null;
        try {
            r = request(address, key, wait);
            if (form == null && r.getResponseCode() / 100 != 2) throw new IOException("" + r.getResponseCode());
            String said;
            try (InputStream in = form == null ? r.getInputStream() : post(r, "application/x-www-form-urlencoded", form)) { said = whole(in); }
            try { return new JSONObject(said); } catch (JSONException e) { return new JSONObject(); }
        } catch (IOException e) { throw why(r, e); } finally { if (r != null) r.disconnect(); }
    }

    /** Why it did not work: by what OpenAI has said, when it has said something. */
    private Refused why(HttpURLConnection r, IOException e) {
        int status = 0;
        JSONObject said = null;
        try { if (r != null && !(e instanceof SocketTimeoutException)) { status = Math.max(0, r.getResponseCode()); if (status / 100 == 2) status = 0; else if (r.getErrorStream() != null) said = new JSONObject(whole(r.getErrorStream())); } }
        catch (IOException | JSONException x) { phone.log("answer", x); }
        if (status != 0) return why(said, status);
        phone.log("no way to OpenAI", e);
        return new Refused("Internet ya OpenAI tak raasta band hai. Internet dekh lein, phir dobara koshish karein.", "", 0);
    }

    /** said: what OpenAI has said about it; it has more than one way to do so. */
    private Refused why(JSONObject said, int status) {
        Object error = said == null ? null : said.opt("error");
        if (error == null || error == JSONObject.NULL) error = said == null ? null : said.opt("detail");
        JSONObject x = error instanceof JSONObject ? (JSONObject) error : error == null || error == JSONObject.NULL ? said : null;
        String code = error instanceof String ? (String) error : text(x, "code"), text = text(x, "message");
        if (code.isEmpty() && !text(x, "type").equals("error")) code = text(x, "type");
        phone.log("ChatGPT: " + status + " " + code, null);
        return new Refused(status == 401 ? GONE :
            code.contains("usage_limit") || code.contains("rate_limit") || status == 429 ? "Aapke ChatGPT plan ki limit abhi poori ho gayi hai. Thodi der baad poochhein. Tab tak ChatGPT ki app se poochhein." :
            code.contains("not_eligible") ? PLAN :
            code.contains("scope_not") ? "Plan use karne ki ijazat nahi hai. Settings me sign out karke dobara sign in karein aur ijazat dein." :
            code.contains("context_length") ? "Itna lamba text ek baar me nahi padha ja sakta. Thoda hissa chunein." :
            status >= 500 || code.contains("unavailable") || code.contains("server") ? "OpenAI abhi jawab nahi de pa raha. Thodi der baad dobara poochhein." :
            "OpenAI ne mana kiya: " + (!text.isEmpty() ? text : !code.isEmpty() ? code : "" + status), code, status);
    }
}
