package com.tanmay.holdup;

import java.util.Calendar;
import org.json.JSONArray;
import org.json.JSONObject;

/** Same rules as extension/rules.js. test/ checks that the two always agree. */
final class Rules {
    static final long GRACE = 60000;

    static String today(long now) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(now);
        return c.get(Calendar.YEAR) + "-" + (c.get(Calendar.MONTH) + 1) + "-" + c.get(Calendar.DAY_OF_MONTH);
    }

    static boolean listed(JSONObject d, String app) {
        JSONArray a = d.optJSONArray("sites");
        for (int i = 0; a != null && i < a.length(); i++) if (app.equals(a.optString(i))) return true;
        return false;
    }

    /** open, ended, locked, done or wait */
    static String state(JSONObject d, String app, long now) {
        JSONObject brk = d.optJSONObject("brk");
        if (brk != null && now < brk.optLong("until")) return "off".equals(brk.optString("kind")) ? "open" : "locked";

        JSONObject set = obj(d, "settings"), last = obj(d, "sessions").optJSONObject(app);
        if (downtime(set, now)) return "locked";
        if (last != null) {
            long until = last.optLong("until");
            if (now < until) return "open";
            boolean decided = last.has("lock") && !last.isNull("lock");
            boolean canExtra = set.optBoolean("extra", true) && !last.optBoolean("extraUsed");
            boolean canPick = "slider".equals(set.optString("lockMode", "fixed"));
            if (!decided && (canExtra || canPick) && now < until + GRACE) return "ended";
            long lock = decided ? last.optLong("lock") : set.optLong("lock", 10);
            if (now < until + lock * 60000) return "locked";
        }
        JSONObject usage = obj(d, "usage");
        int used = today(now).equals(usage.optString("day")) ? obj(usage, "counts").optInt(app) : 0;
        return used >= set.optInt("opens", 10) ? "done" : "wait";
    }

    /** Downtime locks everything every day between two times. It can run past midnight. */
    static boolean downtime(JSONObject set, long now) {
        if (!set.optBoolean("down")) return false;
        int from = minutes(set.optString("downFrom", "22:00")), to = minutes(set.optString("downTo", "07:00"));
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(now);
        int m = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
        return from < to ? m >= from && m < to : from > to && (m >= from || m < to);
    }

    private static int minutes(String t) {
        return Integer.parseInt(t.substring(0, 2)) * 60 + Integer.parseInt(t.substring(3, 5));
    }

    /** Should this app's island (media and other ongoing notifications) be blocked right now? */
    static boolean blockIsland(JSONObject d, String app, String front, long now) {
        if (!obj(d, "settings").optBoolean("island") || !listed(d, app)) return false;
        JSONObject brk = d.optJSONObject("brk");
        if (brk != null && now < brk.optLong("until") && "off".equals(brk.optString("kind"))) return false;
        return !app.equals(front) || !state(d, app, now).equals("open");
    }

    /**
     * Which window is the app you're really using? Windows come topmost first. Floating videos and
     * small popups are skipped, so they never count as opening the app. -1 if there is none.
     */
    static int frontWindow(boolean[] isApp, boolean[] floating, double[] shareOfScreen) {
        for (int i = 0; i < isApp.length; i++) if (isApp[i] && !floating[i] && shareOfScreen[i] >= 0.4) return i;
        return -1;
    }

    /** Adds time to today's total for this app and returns the "spent" value to save. */
    static JSONObject addSpent(JSONObject d, String app, long ms, long now) throws org.json.JSONException {
        JSONObject spent = obj(d, "spent");
        JSONObject totals = today(now).equals(spent.optString("day")) ? obj(spent, "ms") : new JSONObject();
        totals.put(app, totals.optLong(app) + ms);
        return new JSONObject().put("day", today(now)).put("ms", totals);
    }

    private static JSONObject obj(JSONObject d, String key) {
        JSONObject o = d.optJSONObject(key);
        return o != null ? o : new JSONObject();
    }
}
