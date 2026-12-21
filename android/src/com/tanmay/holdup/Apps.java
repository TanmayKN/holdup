package com.tanmay.holdup;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.telecom.TelecomManager;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The apps you can pick from. */
final class Apps {
    static Set<String> homes(Context c) {
        Set<String> out = new HashSet<String>();
        Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
        for (ResolveInfo r : c.getPackageManager().queryIntentActivities(home, 0)) out.add(r.activityInfo.packageName);
        return out;
    }

    static String name(Context c, String app) {
        PackageManager pm = c.getPackageManager();
        try { return pm.getApplicationInfo(app, 0).loadLabel(pm).toString(); }
        catch (PackageManager.NameNotFoundException e) { return app; }
    }

    static String list(Context c) {
        // Never offered, so you can't lock yourself out: home screen, Settings, phone calls, HoldUp
        Set<String> skip = homes(c);
        skip.add(c.getPackageName());
        skip.add("com.android.settings");
        TelecomManager calls = (TelecomManager) c.getSystemService(Context.TELECOM_SERVICE);
        if (calls != null && calls.getDefaultDialerPackage() != null) skip.add(calls.getDefaultDialerPackage());

        PackageManager pm = c.getPackageManager();
        JSONArray out = new JSONArray();
        Intent launch = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        for (ResolveInfo r : pm.queryIntentActivities(launch, 0)) {
            String app = r.activityInfo.packageName;
            if (!skip.add(app)) continue;
            try {
                out.put(new JSONObject().put("id", app)
                        .put("name", r.activityInfo.applicationInfo.loadLabel(pm).toString())
                        .put("icon", icon(r.loadIcon(pm))));
            } catch (JSONException e) {
                throw new IllegalStateException(e);
            }
        }
        return out.toString();
    }

    private static String icon(Drawable d) {
        Bitmap b = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888);
        d.setBounds(0, 0, 96, 96);
        d.draw(new Canvas(b));
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.PNG, 100, out);
        b.recycle();
        return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }
}
