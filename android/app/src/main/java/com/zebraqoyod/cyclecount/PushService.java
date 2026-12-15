package com.zebraqoyod.cyclecount;

import android.content.Context;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/** Receives manager alerts while the app is closed. Messages are data-only so this code builds the loud notification. */
public class PushService extends FirebaseMessagingService {
  static final String PREFS = "push";

  @Override
  public void onMessageReceived(RemoteMessage message) {
    Map<String, String> data = message.getData();
    String title = data.get("title");
    String text = data.get("message");
    AlertNotifier.show(this, title == null || title.isEmpty() ? "تنبيه من المدير" : title, text == null ? "" : text);
  }

  @Override
  public void onNewToken(String token) {
    getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("token", token).apply();
  }
}
