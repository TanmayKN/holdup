package com.tanmay.holdup;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** The app itself: setup, app list, breaks and settings. */
public class MainActivity extends Activity {
    private Page page;

    private class Bridge extends Page.Bridge {
        Bridge() { super(MainActivity.this); }

        @JavascriptInterface public boolean isOn() { return BlockService.isOn(); }
        @JavascriptInterface public String version() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; }
            catch (android.content.pm.PackageManager.NameNotFoundException e) { return ""; }
        }
        @JavascriptInterface public String apps() { return Apps.list(MainActivity.this); }
        @JavascriptInterface public void openAccessibility() { open(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)); }
        @JavascriptInterface public boolean islandOn() { return IslandService.isOn(); }
        @JavascriptInterface public void openNotificationAccess() {
            open(new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS"));
        }
        @JavascriptInterface public void openAppInfo() {
            open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
        }
    }

    private void open(final Intent i) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                try { startActivity(i); } catch (ActivityNotFoundException ignored) { }
            }
        });
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        page = new Page(this, "app.html", new Bridge());
        page.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | 0x10 /* light navigation bar */);
        page.setWebViewClient(new WebViewClient() { // the feedback link opens in the browser
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                if (url.startsWith("https://docs.google.com/forms/d/e/1FAIpQLSfhs661G2vmAGARlziRlhI8xnceNUgkcRWOkyaFgnkiKMXyfw/")) open(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                return true;
            }
        });
        setContentView(page);
    }

    @Override protected void onResume() {
        super.onResume();
        page.onResume();
        page.run("window.refresh && refresh()");
    }

    @Override protected void onPause() {
        page.onPause();
        super.onPause();
    }

    @Override protected void onDestroy() {
        page.destroy();
        super.onDestroy();
    }
}
