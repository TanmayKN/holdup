package com.tanmay.holdup;

import android.accessibilityservice.AccessibilityService;
import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.PixelFormat;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.webkit.JavascriptInterface;
import android.widget.FrameLayout;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONObject;

/** Notices which app is in front and covers it with the wait screen when it should. */
public class BlockService extends AccessibilityService {
    private static volatile BlockService running;

    private final Handler main = new Handler(Looper.getMainLooper());
    private Set<String> homes = new HashSet<String>();
    private volatile String front = ""; // the app in front
    private String covered;       // the app our screen is covering, or null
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
        main.removeCallbacksAndMessages(null);
        uncover();
    }

    @Override public void onInterrupt() { }

    @Override public void onAccessibilityEvent(AccessibilityEvent e) {
        if (e.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED || e.getPackageName() == null) return;
        String app = e.getPackageName().toString();
        String screen = e.getClassName() == null ? "" : e.getClassName().toString();
        if (!isApp(app, screen)) return;
        front = app;
        check();
    }

    /** Keyboards, the notification shade, pop-ups and our own cover don't count as switching app. */
    private boolean isApp(String app, String screen) {
        if (app.equals(getPackageName())) return screen.endsWith("MainActivity");
        if (app.equals("android") || app.equals("com.android.systemui")) return false;
        String keyboard = Settings.Secure.getString(getContentResolver(), Settings.Secure.DEFAULT_INPUT_METHOD);
        if (keyboard != null && keyboard.startsWith(app + "/")) return false;
        if (homes.contains(app) || Rules.listed(Store.json(this), app)) return true;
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
        IslandService.sweep();
        JSONObject d = Store.json(this);
        if (!Rules.listed(d, front)) { uncover(); return; }
        if (Rules.state(d, front, System.currentTimeMillis()).equals("open")) uncover();
        else if (!front.equals(covered)) cover(front);
        PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
        main.postDelayed(tick, power.isInteractive() ? 1000 : 10000); // time runs out while you're in the app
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
                if (covered != null && covered.equals(front)) { front = ""; check(); }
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
