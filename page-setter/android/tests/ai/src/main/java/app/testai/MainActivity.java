package app.testai;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Stands in for the app of an AI: it shows what Page Setter gives it, and copies the answer that the test has laid ready. */
public class MainActivity extends Activity {
    /** Lays an answer ready: am broadcast -n app.testai/.MainActivity$Answer --es text (base64) --es html (base64) */
    public static class Answer extends BroadcastReceiver {
        @Override public void onReceive(Context c, Intent i) { c.getSharedPreferences("answer", 0).edit().putString("text", of(i, "text")).putString("html", of(i, "html")).commit(); }
        private static String of(Intent i, String name) { String s = i.getStringExtra(name); return s == null ? "" : new String(Base64.decode(s, Base64.DEFAULT), java.nio.charset.StandardCharsets.UTF_8); }
    }

    private TextView asked;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout all = new LinearLayout(this);
        all.setOrientation(LinearLayout.VERTICAL); all.setFitsSystemWindows(true); all.setPadding(40, 40, 40, 40);
        TextView head = new TextView(this);
        head.setText("Test AI"); head.setTextSize(24);
        asked = new TextView(this);
        asked.setTextSize(15); asked.setTextIsSelectable(true);
        ScrollView room = new ScrollView(this);
        room.addView(asked);
        all.addView(head); all.addView(room, new LinearLayout.LayoutParams(-1, 0, 1));
        SharedPreferences answer = getSharedPreferences("answer", 0);
        button(all, "Copy", () -> {
            String text = answer.getString("text", ""), html = answer.getString("html", "");
            ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(html.isEmpty() ? ClipData.newPlainText("answer", text) : ClipData.newHtmlText("answer", text, html));
        });
        button(all, "Share", () -> startActivity(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, answer.getString("text", "")).setPackage("app.pagesetter")));
        setContentView(all);
        show(getIntent());
    }

    private void button(LinearLayout to, String text, Runnable work) { Button b = new Button(this); b.setText(text); b.setAllCaps(false); b.setOnClickListener((v) -> work.run()); to.addView(b); }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); show(i); }

    /** Shows the question and what files came with it, and writes both down for the test. */
    private void show(Intent i) {
        if (!Intent.ACTION_SEND.equals(i.getAction()) && !Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) return;
        try {
            List<Uri> all = new ArrayList<>();
            if (Intent.ACTION_SEND.equals(i.getAction())) { Uri u = i.getParcelableExtra(Intent.EXTRA_STREAM); if (u != null) all.add(u); } else all = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            JSONArray files = new JSONArray();
            StringBuilder seen = new StringBuilder();
            for (Uri u : all) {
                long n = 0;
                try (InputStream in = getContentResolver().openInputStream(u)) { byte[] b = new byte[1 << 16]; for (int k; (k = in.read(b)) >= 0;) n += k; }
                files.put(new JSONObject().put("name", u.getLastPathSegment()).put("type", getContentResolver().getType(u)).put("size", n));
                seen.append(u.getLastPathSegment()).append(" (").append(n).append(" bytes)\n");
            }
            String text = i.getStringExtra(Intent.EXTRA_TEXT);
            asked.setText(seen + "\n" + (text == null ? "" : text));
            try (FileOutputStream o = new FileOutputStream(new File(getFilesDir(), "asked.json"))) { o.write(new JSONObject().put("text", text).put("type", i.getType()).put("files", files).toString().getBytes("UTF-8")); }
        } catch (Exception e) { asked.setText("" + e); }
    }
}
