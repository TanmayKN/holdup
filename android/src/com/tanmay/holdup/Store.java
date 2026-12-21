package com.tanmay.holdup;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.Iterator;
import org.json.JSONException;
import org.json.JSONObject;

/** Everything HoldUp remembers, as one JSON object kept on the phone. */
final class Store {
    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences("holdup", Context.MODE_PRIVATE);
    }

    static synchronized String load(Context c) {
        return prefs(c).getString("data", "{}");
    }

    static JSONObject json(Context c) {
        try { return new JSONObject(load(c)); } catch (JSONException e) { return new JSONObject(); }
    }

    static synchronized void save(Context c, String changes) {
        try {
            JSONObject all = json(c), some = new JSONObject(changes);
            for (Iterator<String> i = some.keys(); i.hasNext(); ) {
                String key = i.next();
                all.put(key, some.get(key));
            }
            prefs(c).edit().putString("data", all.toString()).apply();
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
    }
}
