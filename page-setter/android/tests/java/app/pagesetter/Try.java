package app.pagesetter;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Account.java without a phone: it takes a call in each line, [number, name, arguments], and tells what comes of it. See account.test.mjs. */
class Try {
    static synchronized void tell(Object... all) { System.out.println(new JSONArray(all)); System.out.flush(); }

    public static void main(String[] a) throws Exception {
        Path file = Path.of(a[1]);
        Account it = new Account(new Account.Phone() {
            public String load() { try { return Files.exists(file) ? Files.readString(file) : null; } catch (Exception e) { return null; } }
            public void keep(String text) { try { Files.move(Files.writeString(Path.of(a[1] + ".new"), text), file, java.nio.file.StandardCopyOption.ATOMIC_MOVE); } catch (Exception e) { throw new IllegalStateException(e); } }
            public void open(String address) { tell("open", address); }
            public void changed(JSONObject state) { tell("state", state); }
            public void log(String text, Throwable why) { tell("log", text + (why == null ? "" : " " + why)); }
        }, a[0], a[0] + "/v1", "test");
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, "UTF-8"));
        for (String line; (line = in.readLine()) != null;) {
            JSONArray x = new JSONArray(line);
            int n = x.getInt(0);
            JSONObject o = x.optJSONObject(2);
            new Thread(() -> {
                try {
                    Object value = null;
                    switch (x.getString(1)) {
                        case "state": value = it.state(); break;
                        case "in": it.signIn(); break;
                        case "cancel": it.cancel(); break;
                        case "out": value = it.signOut(); break;
                        case "warm": it.warm(); break;
                        case "hush": it.hush(o.getInt("n")); break;
                        case "ask": {
                            List<String> photos = new ArrayList<>();
                            if (o.has("photos")) for (Object p : o.getJSONArray("photos")) photos.add((String) p);
                            value = it.ask(n, o.optString("model"), o.getString("text"), photos, o.optBoolean("free"), t -> tell("so", n, t));
                        }
                        default:
                    }
                    tell("done", n, value == null ? JSONObject.NULL : value);
                } catch (Account.Refused e) { tell("no", n, e.getMessage(), e.code, e.status); } catch (Exception e) { tell("no", n, e.toString(), "crash", -2); }
            }).start();
        }
        System.exit(0);
    }
}
