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

        JSONArray cases = new JSONArray(new String(Files.readAllBytes(Paths.get(a[0])), "UTF-8"));
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            System.out.println(Rules.state(c.getJSONObject("d"), "app", c.getLong("now")));
        }
    }

    private static void check(boolean want, String d, String front, long now) throws Exception {
        if (Rules.blockIsland(new JSONObject(d), "app", front, now) != want) throw new AssertionError(d + " " + front);
    }
}
