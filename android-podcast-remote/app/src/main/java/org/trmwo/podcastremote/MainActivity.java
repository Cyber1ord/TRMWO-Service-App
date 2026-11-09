package org.trmwo.podcastremote;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONObject;
import java.util.ArrayList;

/** The phone controller for TRMWO Podcast Recorder: the podcast remote page in a full-screen window, plus the phone's own speech
 *  recognition so a spoken verse ("John 3:16") goes straight to the computer. */
public class MainActivity extends Activity {
    private WebView web;
    private SpeechRecognizer rec;
    private boolean wantListen = false;
    private boolean onRemote = false;
    private SharedPreferences prefs;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        prefs = getSharedPreferences("trmwo-podcast", Context.MODE_PRIVATE);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0c1015"));
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new Bridge(), "TRMWO_NATIVE");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public void onReceivedError(WebView v, int code, String desc, String url) {
                if (onRemote) { onRemote = false; v.loadUrl("file:///android_asset/connect.html?err=" + android.net.Uri.encode("Couldn't reach the computer. Check that the phone is on the same Wi-Fi and Phone remote is on in TRMWO Podcast Recorder.")); }
            }
        });
        Intent in = getIntent();
        String link = in != null && in.getData() != null ? in.getData().toString() : null;
        String saved = prefs.getString("url", "");
        if (link != null && link.startsWith("http")) open(link);
        else if (!saved.isEmpty()) open(saved);
        else web.loadUrl("file:///android_asset/connect.html");
    }

    private void open(String url) {
        onRemote = true;
        prefs.edit().putString("url", url).apply();
        web.loadUrl(url);
    }

    private void js(final String code) { runOnUiThread(() -> web.evaluateJavascript(code, null)); }
    private static String q(String t) { return JSONObject.quote(t == null ? "" : t); }

    private void say(String text, boolean fin, String err) {
        js("window.__nativeSpeech&&window.__nativeSpeech(" + q(text) + "," + fin + "," + (err == null ? "null" : q(err)) + ")");
    }

    private void startListening() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            wantListen = true;
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 7);
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { say("", true, "This phone has no speech recognition service. Install or enable Google speech services, or type the verse."); return; }
        if (rec != null) { try { rec.destroy(); } catch (Exception e) {} }
        rec = SpeechRecognizer.createSpeechRecognizer(this);
        rec.setRecognitionListener(new RecognitionListener() {
            public void onReadyForSpeech(Bundle p) {}
            public void onBeginningOfSpeech() {}
            public void onRmsChanged(float v) {}
            public void onBufferReceived(byte[] b) {}
            public void onEndOfSpeech() {}
            public void onEvent(int t, Bundle p) {}
            public void onError(int e) {
                String m = e == SpeechRecognizer.ERROR_NO_MATCH || e == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ? "Didn't hear anything. Try again."
                    : e == SpeechRecognizer.ERROR_NETWORK || e == SpeechRecognizer.ERROR_NETWORK_TIMEOUT ? "The phone's speech service needs internet (or a downloaded offline language)."
                    : "Speech recognition error (" + e + ").";
                say("", true, m);
            }
            public void onPartialResults(Bundle p) { ArrayList<String> r = p.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION); if (r != null && !r.isEmpty()) say(r.get(0), false, null); }
            public void onResults(Bundle p) { ArrayList<String> r = p.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION); say(r != null && !r.isEmpty() ? r.get(0) : "", true, r == null || r.isEmpty() ? "Didn't hear anything. Try again." : null); }
        });
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US");
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        rec.startListening(i);
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        if (code == 7 && wantListen) {
            wantListen = false;
            if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) startListening();
            else say("", true, "The microphone is blocked for this app. Allow it in the phone's settings, or type the verse.");
        }
    }

    @Override public boolean onKeyDown(int k, KeyEvent e) {
        if (k == KeyEvent.KEYCODE_BACK && onRemote) { onRemote = false; web.loadUrl("file:///android_asset/connect.html"); return true; }
        return super.onKeyDown(k, e);
    }

    @Override protected void onDestroy() { if (rec != null) { try { rec.destroy(); } catch (Exception e) {} } super.onDestroy(); }

    /** What the pages can call. */
    public class Bridge {
        @JavascriptInterface public void listen() { runOnUiThread(() -> startListening()); }
        @JavascriptInterface public void stop() { runOnUiThread(() -> { if (rec != null) rec.stopListening(); }); }
        @JavascriptInterface public String saved() { return prefs.getString("url", ""); }
        @JavascriptInterface public void connect(final String url) { runOnUiThread(() -> open(url)); }
        @JavascriptInterface public void forget() { prefs.edit().remove("url").apply(); }
    }
}
