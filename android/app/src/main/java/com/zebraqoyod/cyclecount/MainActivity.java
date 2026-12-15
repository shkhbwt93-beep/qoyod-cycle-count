package com.zebraqoyod.cyclecount;

import android.content.Intent;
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
  private NfcAdapter nfc;

  /** Called from the page: pulls the scanner trigger, same as pressing the side button. */
  public class ZebraScan {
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
    String[][] plugins = {{"BARCODE", "scanner_input_enabled", "true"},
        {"KEYSTROKE", "keystroke_output_enabled", "true"}, {"INTENT", "intent_output_enabled", "false"}};
    for (String[] plugin : plugins) {
      Bundle params = new Bundle();
      params.putString(plugin[1], plugin[2]);
      if (plugin[0].equals("BARCODE")) params.putString("scanner_selection", "auto");
      Bundle pluginConfig = new Bundle();
      pluginConfig.putString("PLUGIN_NAME", plugin[0]);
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

  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    getBridge().getWebView().addJavascriptInterface(new ZebraScan(), "ZebraScan");
    configureDataWedge();
  }

  @Override
  public void onResume() {
    super.onResume();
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
