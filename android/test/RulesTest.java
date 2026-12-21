package com.tanmay.holdup;
import java.nio.file.*;
import org.json.*;
/** Prints Rules.java's answer for each case in the file; compare.mjs checks them against rules.js. */
public class RulesTest {
    public static void main(String[] a) throws Exception {
        JSONArray cases = new JSONArray(new String(Files.readAllBytes(Paths.get(a[0])), "UTF-8"));
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            System.out.println(Rules.state(c.getJSONObject("d"), "app", c.getLong("now")));
        }
    }
}
