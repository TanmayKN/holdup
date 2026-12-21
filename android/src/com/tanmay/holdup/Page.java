package com.tanmay.holdup;

import android.annotation.SuppressLint;
import android.content.Context;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

/** A WebView showing one of our own bundled pages. It never loads anything from the web. */
@SuppressLint({"SetJavaScriptEnabled", "ViewConstructor"})
class Page extends WebView {
    /** What the page's JavaScript can call. */
    static class Bridge {
        final Context context;
        Bridge(Context c) { context = c; }

        @JavascriptInterface public String load() { return Store.load(context); }
        @JavascriptInterface public void save(String changes) {
            Store.save(context, changes);
            BlockService.recheck();
        }
    }

    Page(Context c, String file, Bridge bridge) {
        super(c);
        setBackgroundColor(0xFFFBFAF7);
        getSettings().setJavaScriptEnabled(true);
        getSettings().setAllowFileAccess(false);
        getSettings().setAllowContentAccess(false);
        getSettings().setTextZoom(100);
        addJavascriptInterface(bridge, "Native");
        loadDataWithBaseURL(null, read(c, file), "text/html", "utf-8", null);
    }

    void run(String js) { evaluateJavascript(js, null); }

    private static String read(Context c, String file) {
        try {
            InputStream in = c.getAssets().open(file);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
            in.close();
            return out.toString("UTF-8");
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }
}
