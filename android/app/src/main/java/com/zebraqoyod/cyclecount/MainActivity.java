package com.zebraqoyod.cyclecount;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.RingtoneManager;
import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.tech.Ndef;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import com.getcapacitor.BridgeActivity;
import java.nio.charset.Charset;
import org.json.JSONObject;

/**
 * Reads NFC stickers while the app is in the foreground and hands the text on the sticker to the page
 * as a window "nfc-tag" event, so a tap works exactly like a barcode scan. No third-party library.
 */
public class MainActivity extends BridgeActivity implements NfcAdapter.ReaderCallback {
  private static final String DW_ACTION = "com.symbol.datawedge.api.ACTION";
  private static final String DW_PROFILE = "ZebraCycleCount";
  private static final String SCAN_ACTION = "com.zebraqoyod.cyclecount.SCAN";
  private NfcAdapter nfc;

  private static final String ALERT_CHANNEL = "manager_alerts_v1";

  /** High-importance channel: heads-up banner, sound on the alarm stream (loud), strong vibration. */
  private void createAlertChannel() {
    NotificationChannel channel = new NotificationChannel(ALERT_CHANNEL, "تنبيهات المدير", NotificationManager.IMPORTANCE_HIGH);
    channel.setDescription("مهام الجرد وتنبيهات المدير");
    channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
        new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
    channel.enableVibration(true);
    channel.setVibrationPattern(new long[] {0, 500, 250, 500, 250, 800});
    channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
    getSystemService(NotificationManager.class).createNotificationChannel(channel);
  }

  private void showAlert(String title, String text) {
    Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    PendingIntent pending = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    Notification note = new Notification.Builder(this, ALERT_CHANNEL)
        .setSmallIcon(android.R.drawable.ic_popup_reminder).setContentTitle(title).setContentText(text)
        .setStyle(new Notification.BigTextStyle().bigText(text)).setCategory(Notification.CATEGORY_ALARM)
        .setContentIntent(pending).setAutoCancel(true).build();
    getSystemService(NotificationManager.class).notify((int) (System.currentTimeMillis() & 0x7fffffff), note);
  }

  /** Called from the page: pulls the scanner trigger, same as pressing the side button. */
  public class ZebraScan {
    @JavascriptInterface
    public void notify(String title, String text) {
      showAlert(title, text);
    }

    @JavascriptInterface
    public void softScan() {
      sendToDataWedge("com.symbol.datawedge.api.SOFT_SCAN_TRIGGER", "TOGGLE_SCANNING");
    }
  }

  private void sendToDataWedge(String key, Object value) {
    Intent intent = new Intent(DW_ACTION).setPackage("com.symbol.datawedge");
    if (value instanceof Bundle) intent.putExtra(key, (Bundle) value);
    else intent.putExtra(key, (String) value);
    sendBroadcast(intent);
  }

  /** Creates the DataWedge profile for this app: barcode in, typed into the page, no manual setup. */
  private void configureDataWedge() {
    sendToDataWedge("com.symbol.datawedge.api.CREATE_PROFILE", DW_PROFILE);
    Bundle app = new Bundle();
    app.putString("PACKAGE_NAME", getPackageName());
    app.putStringArray("ACTIVITY_LIST", new String[] {"*"});
    String[][][] plugins = {
        {{"BARCODE"}, {"scanner_input_enabled", "true"}, {"scanner_selection", "auto"}},
        {{"KEYSTROKE"}, {"keystroke_output_enabled", "false"}},
        {{"INTENT"}, {"intent_output_enabled", "true"}, {"intent_action", SCAN_ACTION},
            {"intent_category", "android.intent.category.DEFAULT"}, {"intent_delivery", "2"}}};
    for (String[][] plugin : plugins) {
      Bundle params = new Bundle();
      for (int i = 1; i < plugin.length; i++) params.putString(plugin[i][0], plugin[i][1]);
      Bundle pluginConfig = new Bundle();
      pluginConfig.putString("PLUGIN_NAME", plugin[0][0]);
      pluginConfig.putString("RESET_CONFIG", "false");
      pluginConfig.putBundle("PARAM_LIST", params);
      Bundle config = new Bundle();
      config.putString("PROFILE_NAME", DW_PROFILE);
      config.putString("PROFILE_ENABLED", "true");
      config.putString("CONFIG_MODE", "UPDATE");
      config.putParcelableArray("APP_LIST", new Bundle[] {app});
      config.putBundle("PLUGIN_CONFIG", pluginConfig);
      sendToDataWedge("com.symbol.datawedge.api.SET_CONFIG", config);
    }
  }

  /** Scans arrive as a broadcast, so they work whatever has focus; the page gets a "dw-scan" event. */
  private final BroadcastReceiver scanReceiver = new BroadcastReceiver() {
    @Override
    public void onReceive(Context context, Intent intent) {
      String data = intent.getStringExtra("com.symbol.datawedge.data_string");
      if (data == null || data.isEmpty()) return;
      String js = "window.dispatchEvent(new CustomEvent('dw-scan',{detail:" + JSONObject.quote(data) + "}))";
      runOnUiThread(() -> getBridge().getWebView().evaluateJavascript(js, null));
    }
  };

  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    getBridge().getWebView().addJavascriptInterface(new ZebraScan(), "ZebraScan");
    createAlertChannel();
    if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
      requestPermissions(new String[] {"android.permission.POST_NOTIFICATIONS"}, 77);
    }
    setVolumeControlStream(AudioManager.STREAM_MUSIC);
    configureDataWedge();
  }

  @Override
  public void onResume() {
    super.onResume();
    IntentFilter filter = new IntentFilter(SCAN_ACTION);
    filter.addCategory(Intent.CATEGORY_DEFAULT);
    if (android.os.Build.VERSION.SDK_INT >= 33) registerReceiver(scanReceiver, filter, Context.RECEIVER_EXPORTED);
    else registerReceiver(scanReceiver, filter);
    nfc = NfcAdapter.getDefaultAdapter(this);
    if (nfc != null && nfc.isEnabled()) {
      nfc.enableReaderMode(this, this,
          NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B | NfcAdapter.FLAG_READER_NFC_F
              | NfcAdapter.FLAG_READER_NFC_V | NfcAdapter.FLAG_READER_NO_PLATFORM_SOUNDS, null);
    }
  }

  @Override
  public void onPause() {
    super.onPause();
    try { unregisterReceiver(scanReceiver); } catch (RuntimeException ignored) { }
    if (nfc != null) {
      try { nfc.disableReaderMode(this); } catch (RuntimeException ignored) { }
    }
  }

  @Override
  public void onTagDiscovered(Tag tag) {
    String text = "";
    Ndef ndef = Ndef.get(tag);
    if (ndef != null) {
      try {
        ndef.connect();
        NdefMessage message = ndef.getNdefMessage();
        if (message != null) {
          for (NdefRecord record : message.getRecords()) {
            text = decode(record);
            if (!text.isEmpty()) break;
          }
        }
      } catch (Exception ignored) {
      } finally {
        try { ndef.close(); } catch (Exception ignored) { }
      }
    }
    StringBuilder uid = new StringBuilder();
    for (byte b : tag.getId()) uid.append(String.format("%02X", b));
    try {
      JSONObject detail = new JSONObject().put("text", text).put("uid", uid.toString());
      String js = "window.dispatchEvent(new CustomEvent('nfc-tag',{detail:" + detail + "}))";
      runOnUiThread(() -> getBridge().getWebView().evaluateJavascript(js, null));
    } catch (Exception ignored) { }
  }

  private static String decode(NdefRecord record) {
    byte[] payload = record.getPayload();
    if (payload == null || payload.length == 0) return "";
    if (record.getTnf() == NdefRecord.TNF_WELL_KNOWN && java.util.Arrays.equals(record.getType(), NdefRecord.RTD_TEXT)) {
      int languageLength = payload[0] & 0x3F;
      Charset charset = Charset.forName((payload[0] & 0x80) == 0 ? "UTF-8" : "UTF-16");
      return new String(payload, languageLength + 1, payload.length - languageLength - 1, charset).trim();
    }
    if (record.toUri() != null) return record.toUri().toString();
    return new String(payload, Charset.forName("UTF-8")).trim();
  }
}
