package com.tanmay.holdup;
import java.nio.file.*;
import org.json.*;
/** Prints Rules.java's answer for each case in the file; compare.mjs checks them against rules.js. */
public class RulesTest {
    public static void main(String[] a) throws Exception {
        // Island: only allowed while the app is in front and open
        long now = System.currentTimeMillis();
        String open = "'sessions':{'app':{'until':" + (now + 9999) + "}}", on = "'sites':['app'],'settings':{'island':true},";
        check(true, "{" + on + open + "}", "home", now);
        check(false, "{" + on + open + "}", "app", now);
        check(true, "{" + on + "'sessions':{}}", "app", now);
        check(false, "{'sites':['app']," + open + "}", "home", now);
        check(false, "{'settings':{'island':true}}", "home", now);
        check(false, "{" + on + "'brk':{'kind':'off','until':" + (now + 9999) + "}}", "home", now);
        check(true, "{" + on + "'brk':{'kind':'block','until':" + (now + 9999) + "}}", "home", now);
        System.err.println("island rules ok");

        JSONObject d = new JSONObject().put("spent", Rules.addSpent(new JSONObject(), "app", 5000, now));
        d.put("spent", Rules.addSpent(d, "app", 7000, now)).put("spent", Rules.addSpent(d, "b", 1000, now));
        JSONObject ms = d.getJSONObject("spent").getJSONObject("ms");
        if (ms.getLong("app") != 12000 || ms.getLong("b") != 1000) throw new AssertionError(d.toString());
        ms = Rules.addSpent(d, "b", 10, now + 48 * 3600000L).getJSONObject("ms");
        if (ms.has("app") || ms.getLong("b") != 10) throw new AssertionError("new day " + ms);
        System.err.println("time spent ok");

        same(0, Rules.frontWindow(new boolean[]{true}, new boolean[]{false}, new double[]{1}));            // full screen
        same(1, Rules.frontWindow(new boolean[]{true, true}, new boolean[]{true, false}, new double[]{.1, 1}));  // floating video over home
        same(1, Rules.frontWindow(new boolean[]{true, true}, new boolean[]{true, false}, new double[]{.6, 1}));  // even an enlarged one
        same(1, Rules.frontWindow(new boolean[]{true, true}, new boolean[]{false, false}, new double[]{.2, 1})); // small popup
        same(2, Rules.frontWindow(new boolean[]{false, true, true}, new boolean[]{false, true, false}, new double[]{1, .1, 1})); // keyboard or shade on top
        same(0, Rules.frontWindow(new boolean[]{true, true}, new boolean[]{false, false}, new double[]{.5, .5})); // split screen
        same(-1, Rules.frontWindow(new boolean[]{false}, new boolean[]{false}, new double[]{1}));          // lock screen
        System.err.println("front window ok");

        JSONArray cases = new JSONArray(new String(Files.readAllBytes(Paths.get(a[0])), "UTF-8"));
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            System.out.println(Rules.state(c.getJSONObject("d"), "app", c.getLong("now")));
        }
    }

    private static void same(int want, int got) { if (want != got) throw new AssertionError(want + " but got " + got); }
    private static void check(boolean want, String d, String front, long now) throws Exception {
        if (Rules.blockIsland(new JSONObject(d), "app", front, now) != want) throw new AssertionError(d + " " + front);
    }
}
