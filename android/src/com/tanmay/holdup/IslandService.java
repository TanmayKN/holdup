package com.tanmay.holdup;

import android.app.Notification;
import android.content.ComponentName;
import android.content.Context;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.Looper;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.ArrayList;
import java.util.List;

/**
 * Optional. When you leave an app on your list, pauses what it is playing and hides its ongoing
 * notifications, which is what the island shows. Messages, calls and alarms are left alone.
 */
public class IslandService extends NotificationListenerService {
    private static final long HIDE_FOR = 5 * 60000; // hidden again if it comes back and is still blocked
    private static volatile IslandService running;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final List<MediaController> players = new ArrayList<MediaController>();
    private MediaSessionManager media;

    static boolean isOn() { return running != null; }

    static void sweep() {
        final IslandService s = running;
        if (s != null) s.main.post(new Runnable() { @Override public void run() { s.sweepNow(); } });
    }

    private final MediaController.Callback playing = new MediaController.Callback() {
        @Override public void onPlaybackStateChanged(PlaybackState state) { sweep(); }
    };
    private final MediaSessionManager.OnActiveSessionsChangedListener sessions =
            new MediaSessionManager.OnActiveSessionsChangedListener() {
        @Override public void onActiveSessionsChanged(List<MediaController> now) { follow(now); }
    };

    @Override public void onListenerConnected() {
        ComponentName me = new ComponentName(this, IslandService.class);
        media = (MediaSessionManager) getSystemService(Context.MEDIA_SESSION_SERVICE);
        media.removeOnActiveSessionsChangedListener(sessions);
        media.addOnActiveSessionsChangedListener(sessions, me, main);
        running = this;
        final List<MediaController> now = media.getActiveSessions(me);
        main.post(new Runnable() { @Override public void run() { follow(now); } });
    }

    @Override public void onDestroy() {
        running = null;
        if (media != null) media.removeOnActiveSessionsChangedListener(sessions);
        follow(null);
        super.onDestroy();
    }

    private void follow(List<MediaController> now) {
        for (MediaController c : players) c.unregisterCallback(playing);
        players.clear();
        if (now == null) return;
        players.addAll(now);
        for (MediaController c : players) c.registerCallback(playing, main);
        sweepNow();
    }

    @Override public void onNotificationPosted(StatusBarNotification n) { hide(n); }

    private void sweepNow() {
        if (running == null) return;
        for (MediaController c : players) {
            PlaybackState p = c.getPlaybackState();
            boolean on = p != null && (p.getState() == PlaybackState.STATE_PLAYING || p.getState() == PlaybackState.STATE_BUFFERING);
            if (on && BlockService.blockIsland(c.getPackageName())) c.getTransportControls().pause();
        }
        try {
            StatusBarNotification[] all = getActiveNotifications();
            if (all != null) for (StatusBarNotification n : all) hide(n);
        } catch (SecurityException disconnected) { /* access was just turned off */ }
    }

    private void hide(StatusBarNotification s) {
        Notification n = s.getNotification();
        boolean island = s.isOngoing() || n.extras.containsKey(Notification.EXTRA_MEDIA_SESSION);
        boolean important = Notification.CATEGORY_CALL.equals(n.category) || Notification.CATEGORY_ALARM.equals(n.category);
        if (!island || important || !BlockService.blockIsland(s.getPackageName())) return;
        try { // Android 8+: snoozing also works on notifications that can't be swiped away
            NotificationListenerService.class.getMethod("snoozeNotification", String.class, long.class).invoke(this, s.getKey(), HIDE_FOR);
        } catch (Exception e) {
            cancelNotification(s.getKey());
        }
    }
}
