package app.pagesetter;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewTreeObserver;
import android.view.WindowInsets;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONException;
import org.json.JSONObject;

/** The window of the app. All of what is seen in it, and what the app does, is in the pages in assets/web; Bridge does for them what only Android can do. */
public class MainActivity extends Activity {
    private static final long SPLASH = 2500;                                    // ms that the first picture is waited for at most
    private static final String GONE = "gone", ASKED = "asked";
    private static final int SCREEN = 1, RIGHT = 2;
    private String asked;                                                       // what another screen was opened for; it is kept when Android closes the app behind that screen
    private Runnable then;                                                      // waits for the user's answer about a permission
    private boolean seen, keys;                                                 // the page is seen; the keyboard is
    private Bridge bridge;
    private FrameLayout all;
    private View low;                                                           // behind the page and the bar at the lower edge: seen while the keyboard goes, until the page has grown
    WebView web;
    boolean again, gone;                                                        // Android had closed the app, and opens it as it was; the page had broken down

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        gone = state != null && state.getBoolean(GONE);
        again = state != null && !gone;
        asked = state == null ? null : state.getString(ASKED);
        all = new FrameLayout(this);
        low = new View(this);
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        all.addView(low);
        all.addView(web);
        setContentView(all);
        colours();
        edges();
        all.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener() {
            final long begin = System.currentTimeMillis();
            @Override public boolean onPreDraw() {
                if (!seen && System.currentTimeMillis() - begin < SPLASH) return false;
                all.getViewTreeObserver().removeOnPreDrawListener(this);
                return true;
            }
        });
        bridge = new Bridge(this);
        if (state == null) bridge.given(getIntent());
        page();
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, bridge::back);
    }

    /** The page has a dark and a light look, and what is around it goes with that. */
    private boolean dark() { return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES; }
    private void colours() {
        boolean light = Build.VERSION.SDK_INT >= 26 && !dark();                 // before that the signs in the lower bar are always white
        all.setBackgroundColor(getColor(R.color.bar));
        low.setBackgroundColor(Build.VERSION.SDK_INT >= 26 ? getColor(R.color.low) : Color.BLACK);
        all.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | (light ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0));
    }

    @Override public void onConfigurationChanged(Configuration now) { super.onConfigurationChanged(now); colours(); bridge.say("dark", dark()); }

    /** The window goes to the edges of the screen, but not what is in it. The keyboard takes its room from the page. */
    private void edges() {
        all.setOnApplyWindowInsetsListener((v, insets) -> {
            int left, top, right, bottom;
            boolean up;
            if (Build.VERSION.SDK_INT >= 30) {
                Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                left = i.left; top = i.top; right = i.right; bottom = i.bottom;
                up = insets.isVisible(WindowInsets.Type.ime());
            } else {
                left = insets.getSystemWindowInsetLeft(); top = insets.getSystemWindowInsetTop(); right = insets.getSystemWindowInsetRight(); bottom = insets.getSystemWindowInsetBottom();
                up = bottom > insets.getStableInsetBottom();
            }
            if (up != keys) { keys = up; bridge.say("keys", up); }
            FrameLayout.LayoutParams place = (FrameLayout.LayoutParams) web.getLayoutParams();
            place.setMargins(left, top, right, bottom); web.setLayoutParams(place);
            FrameLayout.LayoutParams under = (FrameLayout.LayoutParams) low.getLayoutParams();
            under.setMargins(left, top, right, 0); low.setLayoutParams(under);
            return insets.consumeSystemWindowInsets();
        });
    }

    private void page() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);                                                     // a page has its own sizes; the letters of the app's screens follow the phone, see app.js
        web.addJavascriptInterface(bridge, "Phone");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return bridge.load(r.getUrl()); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }                       // the app never leaves its own page
            @Override public void onPageCommitVisible(WebView v, String url) { seen = true; v.invalidate(); closeFonts(); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail why) { gone = true; recreate(); return true; }
        });
        web.loadUrl(Bridge.HOME + "index.html" + (dark() ? "#dark" : ""));
    }

    /**
     * When it starts, a WebView before version 118 takes some fonts of its own from Google Play services, and forgets to close their files. While they are open, Android
     * ends this app whenever Play services begin again, which they do by themselves. Files that are forgotten are closed when the memory is tidied up.
     */
    private void closeFonts() {
        Matcher m = Pattern.compile("Chrome/(\\d+)").matcher(web.getSettings().getUserAgentString());
        if (m.find() && Integer.parseInt(m.group(1)) < 118) for (int after : new int[] { 1500, 5000, 20000 }) web.postDelayed(() -> new Thread(() -> Runtime.getRuntime().gc()).start(), after);
    }

    /** Opens another screen for a. What the user does there goes to Bridge.came(). */
    void ask(Intent i, JSONObject a) { startActivityForResult(i, SCREEN); asked = a.toString(); }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        String a = asked;
        asked = null;
        try { if (a != null) bridge.came(new JSONObject(a), result, data); } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    /** Asks for a permission, and goes on when the user has answered. */
    void allow(String permission, Runnable work) {
        if (Build.VERSION.SDK_INT < 33 || checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED) { work.run(); return; }
        then = work;
        requestPermissions(new String[] { permission }, RIGHT);
    }

    @Override public void onRequestPermissionsResult(int code, String[] what, int[] answers) { Runnable work = then; then = null; if (work != null) work.run(); }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); bridge.given(i); }
    @Override public void onWindowFocusChanged(boolean on) { super.onWindowFocusChanged(on); if (on) bridge.say("focus", null); }
    @Override protected void onPause() { super.onPause(); bridge.say("pause", null); }
    @Override protected void onSaveInstanceState(Bundle to) { super.onSaveInstanceState(to); to.putBoolean(GONE, gone); to.putString(ASKED, asked); }
    @SuppressLint("GestureBackNavigation") @Override public void onBackPressed() { bridge.back(); }                                   // before Android 13; onCreate says it to the later ones
    @Override protected void onDestroy() { bridge.close(); web.destroy(); super.onDestroy(); }
}
