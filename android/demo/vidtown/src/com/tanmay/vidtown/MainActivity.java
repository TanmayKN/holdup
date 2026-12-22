package com.tanmay.vidtown;

import android.app.Activity;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.os.Bundle;
import android.view.View;

/** Plays a bouncing ball "video", and floats it when you leave, like a real video app. */
public class MainActivity extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        setContentView(new Video(this));
    }

    @Override protected void onUserLeaveHint() {
        try {
            Activity.class.getMethod("enterPictureInPictureMode").invoke(this);
        } catch (Exception e) { android.util.Log.e("Vidtown", "Could not float", e); }
    }

    static class Video extends View {
        final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        Video(Context c) { super(c); }

        @Override protected void onDraw(Canvas c) {
            float w = getWidth(), h = getHeight(), t = (System.currentTimeMillis() % 100000) / 1000f;
            c.drawColor(Color.rgb(47, 111, 237));
            p.setColor(Color.WHITE);
            c.drawCircle(w * (.5f + .35f * (float) Math.sin(t * 1.7)), h * (.5f + .35f * (float) Math.sin(t * 2.3)), w * .08f, p);
            p.setTextAlign(Paint.Align.CENTER);
            p.setTextSize(w * .12f);
            c.drawText("Vidtown", w / 2, h * .2f, p);
            postInvalidateDelayed(16);
        }
    }
}
