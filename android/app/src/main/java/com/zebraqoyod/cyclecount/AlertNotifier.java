package com.zebraqoyod.cyclecount;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;

/** Builds the loud "manager alert" notification; used by the page bridge and by push messages. */
final class AlertNotifier {
  static final String CHANNEL = "manager_alerts_v1";

  private AlertNotifier() { }

  static void createChannel(Context context) {
    NotificationChannel channel = new NotificationChannel(CHANNEL, "تنبيهات المدير", NotificationManager.IMPORTANCE_HIGH);
    channel.setDescription("مهام الجرد وتنبيهات المدير");
    channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
        new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
    channel.enableVibration(true);
    channel.setVibrationPattern(new long[] {0, 500, 250, 500, 250, 800});
    channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
    context.getSystemService(NotificationManager.class).createNotificationChannel(channel);
  }

  static void show(Context context, String title, String text) {
    createChannel(context);
    Intent open = new Intent(context, MainActivity.class)
        .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    PendingIntent pending = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    Notification note = new Notification.Builder(context, CHANNEL)
        .setSmallIcon(android.R.drawable.ic_popup_reminder).setContentTitle(title).setContentText(text)
        .setStyle(new Notification.BigTextStyle().bigText(text)).setCategory(Notification.CATEGORY_ALARM)
        .setContentIntent(pending).setAutoCancel(true).build();
    context.getSystemService(NotificationManager.class).notify((int) (System.currentTimeMillis() & 0x7fffffff), note);
  }
}
