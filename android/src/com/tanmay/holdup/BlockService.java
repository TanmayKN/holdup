package com.tanmay.holdup;

import android.accessibilityservice.AccessibilityService;
import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.DisplayMetrics;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;
import android.webkit.JavascriptInterface;
import android.widget.FrameLayout;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONObject;

/** Notices which app is in front and covers it with the wait screen when it should. */
public class BlockService extends AccessibilityService {
    private static final long LEAVING = 900;
    private static volatile BlockService running;

    private final Handler main = new Handler(Looper.getMainLooper());
    private Set<String> homes = new HashSet<String>();
    private volatile String front = ""; // the app in front
    private String left;         // the app you just left, still animating away until leftUntil
    private long leftUntil;
    private String covered;       // the app our screen is covering, or null
    private String counting;     // the app whose time we are counting, or null
    private long countedTo, unsaved;
    private FrameLayout cover;
    private Page page;

    static boolean isOn() { return running != null; }

    static boolean blockIsland(String app) {
        BlockService s = running;
        return s != null && Rules.blockIsland(Store.json(s), app, s.front, System.currentTimeMillis());
    }

    /** Something was saved or time passed: look again. Safe from any thread. */
    static void recheck() {
        final BlockService s = running;
        if (s != null) s.main.post(new Runnable() { @Override public void run() { s.check(); } });
    }

    @Override protected void onServiceConnected() {
        homes = Apps.homes(this);
        running = this;
    }

    @Override public boolean onUnbind(android.content.Intent i) {
        stop();
        return super.onUnbind(i);
    }

    @Override public void onDestroy() {
        stop();
        super.onDestroy();
    }

    private void stop() {
        running = null;
        count(null);
        main.removeCallbacksAndMessages(null);
        uncover();
    }

    @Override public void onInterrupt() { }

    @Override public void onAccessibilityEvent(AccessibilityEvent e) {
        if (covered != null) {
            // Our cover hides the windows under it, so go by the event: has another app been opened?
            if (e.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED || e.getPackageName() == null) return;
            String app = e.getPackageName().toString();
            String screen = e.getClassName() == null ? "" : e.getClassName().toString();
            if (app.equals(covered) || !isApp(app, screen)) return;
            left = covered;
            leftUntil = SystemClock.elapsedRealtime() + LEAVING;
            front = app;
        }
        check();
        main.removeCallbacks(settle);
        boolean leaving = SystemClock.elapsedRealtime() < leftUntil;
        main.postDelayed(settle, leaving ? LEAVING + 50 : 350); // look again once the animation is over
    }

    private final Runnable settle = new Runnable() { @Override public void run() { check(); } };

    /** The app filling the screen, or null if that isn't clear right now (mid-animation, lock screen). */
    private String frontApp() {
        List<AccessibilityWindowInfo> all = getWindows();
        int n = all.size();
        boolean[] isApp = new boolean[n], floating = new boolean[n];
        double[] share = new double[n];
        DisplayMetrics m = new DisplayMetrics();
        ((WindowManager) getSystemService(WINDOW_SERVICE)).getDefaultDisplay().getRealMetrics(m);
        Rect r = new Rect();
        for (int i = 0; i < n; i++) {
            AccessibilityWindowInfo w = all.get(i);
            isApp[i] = w.getType() == AccessibilityWindowInfo.TYPE_APPLICATION;
            try {
                floating[i] = (Boolean) AccessibilityWindowInfo.class.getMethod("isInPictureInPictureMode").invoke(w);
            } catch (Exception ignored) { }
            w.getBoundsInScreen(r);
            share[i] = (double) r.width() * r.height() / ((double) m.widthPixels * m.heightPixels);
        }
        int i = Rules.frontWindow(isApp, floating, share);
        AccessibilityNodeInfo root = i < 0 ? null : all.get(i).getRoot();
        return root == null || root.getPackageName() == null ? null : root.getPackageName().toString();
    }

    /** Keyboards, the notification shade, pop-ups and our own cover don't count as switching app. */
    private boolean isApp(String app, String screen) {
        if (app.equals(getPackageName())) return screen.endsWith("MainActivity");
        if (app.equals("android") || app.equals("com.android.systemui")) return false;
        String keyboard = Settings.Secure.getString(getContentResolver(), Settings.Secure.DEFAULT_INPUT_METHOD);
        if (keyboard != null && keyboard.startsWith(app + "/")) return false;
        if (homes.contains(app)) return true;
        try {
            getPackageManager().getActivityInfo(new ComponentName(app, screen), 0);
            return true;
        } catch (PackageManager.NameNotFoundException ex) {
            return false;
        }
    }

    private final Runnable tick = new Runnable() { @Override public void run() { check(); } };

    private void check() {
        main.removeCallbacks(tick);
        if (covered == null) {
            String app = frontApp();
            boolean closing = app != null && app.equals(left) && SystemClock.elapsedRealtime() < leftUntil;
            if (app != null && !closing) front = app;
        }
        IslandService.sweep();
        JSONObject d = Store.json(this);
        boolean listed = Rules.listed(d, front), awake = isAwake();
        boolean open = listed && Rules.state(d, front, System.currentTimeMillis()).equals("open");
        count(open && awake ? front : null); // before covering, so the wait screen shows the full time
        if (!listed) { uncover(); return; }
        if (open) uncover();
        else if (!front.equals(covered)) cover(front);
        main.postDelayed(tick, awake ? 1000 : 10000); // time runs out while you're in the app
    }

    private boolean isAwake() {
        return ((PowerManager) getSystemService(Context.POWER_SERVICE)).isInteractive();
    }

    /** Counts today's time in an app. Called at least once a second while one is open. */
    private void count(String app) {
        long now = SystemClock.elapsedRealtime();
        if (counting != null) unsaved += Math.min(now - countedTo, 3000); // a longer gap means the phone slept
        countedTo = now;
        if (counting != null && unsaved > 0 && (!counting.equals(app) || unsaved >= 15000)) {
            try {
                long clock = System.currentTimeMillis();
                Store.save(this, new JSONObject().put("spent", Rules.addSpent(Store.json(this), counting, unsaved, clock)).toString());
            } catch (org.json.JSONException e) { throw new IllegalStateException(e); }
            unsaved = 0;
        }
        counting = app;
    }

    private class Bridge extends Page.Bridge {
        final String app, name;
        Bridge(String app) { super(BlockService.this); this.app = app; name = Apps.name(BlockService.this, app); }

        @JavascriptInterface public String app() { return app; }
        @JavascriptInterface public String name() { return name; }
        @JavascriptInterface public void go() { recheck(); }
        @JavascriptInterface public void leave() {
            main.post(new Runnable() { @Override public void run() { goHome(); } });
        }
    }

    private void goHome() {
        performGlobalAction(GLOBAL_ACTION_HOME);
        // The home screen's own event takes the cover off. This is in case it never comes.
        main.postDelayed(new Runnable() {
            @Override public void run() {
                if (covered != null && covered.equals(front)) { uncover(); front = ""; check(); }
            }
        }, 1500);
    }

    private void cover(String app) {
        uncover();
        cover = new FrameLayout(this) {
            @Override public boolean dispatchKeyEvent(KeyEvent k) {
                if (k.getKeyCode() != KeyEvent.KEYCODE_BACK) return super.dispatchKeyEvent(k);
                if (k.getAction() == KeyEvent.ACTION_UP) goHome();
                return true;
            }
        };
        cover.setBackgroundColor(0xFFFBFAF7);
        cover.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | 0x10 /* light navigation bar */);
        page = new Page(this, "pause.html", new Bridge(app));
        cover.addView(page);

        WindowManager.LayoutParams p = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                PixelFormat.OPAQUE);
        p.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE;
        try { // Android 11+: go under the system bars and camera hole, but stay above the keyboard
            WindowManager.LayoutParams.class.getField("layoutInDisplayCutoutMode").setInt(p, 3);
            WindowManager.LayoutParams.class.getMethod("setFitInsetsTypes", int.class).invoke(p, 8);
        } catch (Exception older) { /* the bars stay visible, which is fine */ }

        ((WindowManager) getSystemService(WINDOW_SERVICE)).addView(cover, p);
        covered = app;
        ((AudioManager) getSystemService(AUDIO_SERVICE)) // pauses whatever is playing underneath
                .requestAudioFocus(quiet, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT);
    }

    private final AudioManager.OnAudioFocusChangeListener quiet = new AudioManager.OnAudioFocusChangeListener() {
        @Override public void onAudioFocusChange(int change) { }
    };

    private void uncover() {
        if (cover == null) return;
        ((WindowManager) getSystemService(WINDOW_SERVICE)).removeView(cover);
        cover.removeAllViews();
        page.destroy();
        cover = null; page = null; covered = null;
        ((AudioManager) getSystemService(AUDIO_SERVICE)).abandonAudioFocus(quiet);
    }
}
