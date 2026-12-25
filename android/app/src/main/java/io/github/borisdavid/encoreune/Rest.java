package io.github.borisdavid.encoreune;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

/** Compte à rebours silencieux dans les notifications, puis alerte sonore et vibration à la fin du repos. */
public class Rest extends BroadcastReceiver {

    private static final int COUNTDOWN = 1;
    private static final int ALERT = 2;
    private static final int FLAGS = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

    static void start(Context c, long end, String title, String text) {
        stop(c);
        channels(c);
        long left = end - System.currentTimeMillis();
        if (left <= 0) return;
        show(c, COUNTDOWN, base(c, "countdown", title, text)
            .setOngoing(true)
            .setSilent(true)
            .setWhen(end)
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            .setTimeoutAfter(left + 5000)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .build());
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        PendingIntent at = alarm(c, new Intent(c, Rest.class).putExtra("text", text));
        if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, at);
        } else {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, at);
        }
    }

    static void stop(Context c) {
        c.getSystemService(AlarmManager.class).cancel(alarm(c, new Intent(c, Rest.class)));
        NotificationManagerCompat.from(c).cancel(COUNTDOWN);
        NotificationManagerCompat.from(c).cancel(ALERT);
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        NotificationManagerCompat.from(c).cancel(COUNTDOWN);
        show(c, ALERT, base(c, "alert", "C’est reparti !", intent.getStringExtra("text"))
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setTimeoutAfter(600000)
            .build());
    }

    private static NotificationCompat.Builder base(Context c, String channel, String title, String text) {
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return new NotificationCompat.Builder(c, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(0xFFB81D2C)
            .setContentTitle(title)
            .setContentText(text)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(PendingIntent.getActivity(c, 0, open, FLAGS));
    }

    private static PendingIntent alarm(Context c, Intent i) {
        return PendingIntent.getBroadcast(c, 0, i, FLAGS);
    }

    private static void channels(Context c) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        NotificationChannel countdown = new NotificationChannel("countdown", "Compte à rebours du repos", NotificationManager.IMPORTANCE_LOW);
        countdown.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        NotificationChannel alert = new NotificationChannel("alert", "Fin du repos", NotificationManager.IMPORTANCE_HIGH);
        alert.enableVibration(true);
        alert.setVibrationPattern(new long[] { 0, 300, 150, 300, 150, 300 });
        alert.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        m.createNotificationChannel(countdown);
        m.createNotificationChannel(alert);
    }

    private static void show(Context c, int id, Notification n) {
        if (Build.VERSION.SDK_INT >= 33
            && ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManagerCompat.from(c).notify(id, n);
    }
}
