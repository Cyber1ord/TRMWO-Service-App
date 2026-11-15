package org.trmwo.camera;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.net.http.SslError;
import org.json.JSONObject;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.net.URL;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSession;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/** Revival Studio Camera: this phone as a camera for Revival Studio on the same Wi-Fi.
 *  A connect screen (finds the computer on the Wi-Fi by itself, or type the address and code) and then the camera page that the
 *  computer serves, shown full screen with the camera and microphone allowed. The page shows the red "on air" frame, studio
 *  messages, zoom, torch and quality; this app adds what a web page cannot: it keeps the screen awake, finds the computer, and
 *  dims the screen while on air. */
public class MainActivity extends Activity {
    private WebView web;
    private SharedPreferences prefs;
    private boolean onCam = false;
    private String camHost = "";
    private volatile boolean scanning = false;
    private float savedBrightness = -1f;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        prefs = getSharedPreferences("trmwocam", Context.MODE_PRIVATE);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0a1428"));
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new Bridge(), "TRMWO_CAM_NATIVE");
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(final PermissionRequest req) {
                final String host = req.getOrigin() == null ? "" : req.getOrigin().getHost();
                runOnUiThread(() -> {
                    if (onCam && host != null && host.equals(camHost)) req.grant(req.getResources()); else req.deny();
                });
            }
        });
        web.setWebViewClient(new WebViewClient() {
            // the computer's own certificate is self-made: accept it, but only for an address on this local network
            @Override public void onReceivedSslError(WebView v, SslErrorHandler h, SslError e) {
                String host = Uri.parse(e.getUrl()).getHost();
                if (onCam && host != null && host.equals(camHost) && isLan(host)) h.proceed(); else h.cancel();
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError err) {
                if (onCam && r.isForMainFrame()) {
                    onCam = false;
                    v.loadUrl("file:///android_asset/connect.html?err=" + Uri.encode("Couldn't reach the computer. Check that Revival Studio is open there, Phone cameras is switched on, and the phone is on the same Wi-Fi."));
                }
            }
        });
        ensurePermissions();
        web.loadUrl("file:///android_asset/connect.html");
    }

    private void ensurePermissions() {
        ArrayList<String> need = new ArrayList<>();
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) need.add(Manifest.permission.CAMERA);
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) need.add(Manifest.permission.RECORD_AUDIO);
        if (!need.isEmpty()) requestPermissions(need.toArray(new String[0]), 11);
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        boolean cam = checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
        js("window.__perm&&window.__perm(" + cam + ")");
    }

    @Override public void onWindowFocusChanged(boolean f) {
        super.onWindowFocusChanged(f);
        if (f) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    private void js(final String code) { runOnUiThread(() -> web.evaluateJavascript(code, null)); }

    /** only addresses on a home or office network (never the internet) */
    static boolean isLan(String h) {
        if (h == null) return false;
        if (h.endsWith(".local")) return true;
        String[] p = h.split("\\.");
        if (p.length != 4) return false;
        try {
            int a = Integer.parseInt(p[0]), b = Integer.parseInt(p[1]);
            return a == 10 || (a == 192 && b == 168) || (a == 172 && b >= 16 && b <= 31) || (a == 169 && b == 254) || a == 127;
        } catch (NumberFormatException e) { return false; }
    }

    private void open(String url, String name) {
        Uri u = Uri.parse(url);
        String host = u.getHost();
        if (!"https".equals(u.getScheme()) || !isLan(host)) { js("window.__err&&window.__err('That address is not on this Wi-Fi network.')"); return; }
        camHost = host;
        onCam = true;
        String q = (u.getEncodedQuery() == null ? "" : u.getEncodedQuery() + "&") + "auto=1&name=" + Uri.encode(name == null ? "" : name);
        String full = u.getScheme() + "://" + u.getEncodedAuthority() + "/camera.html?" + q + (u.getFragment() != null ? "#" + Uri.encode(u.getFragment()) : "");
        web.loadUrl(full);
    }

    @Override public boolean onKeyDown(int k, KeyEvent e) {
        if (k == KeyEvent.KEYCODE_BACK && onCam) { onCam = false; dim(false); web.loadUrl("file:///android_asset/connect.html"); return true; }
        return super.onKeyDown(k, e);
    }

    @Override protected void onDestroy() { scanning = false; super.onDestroy(); }

    private void dim(final boolean on) {
        runOnUiThread(() -> {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.screenBrightness = on ? 0.03f : WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
            getWindow().setAttributes(lp);
        });
    }

    /** looks for Revival Studio on this Wi-Fi: every address of the local /24 network, on the camera ports */
    private void scan() {
        if (scanning) return;
        scanning = true;
        new Thread(() -> {
            try {
                String mine = null;
                for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                    if (!ni.isUp() || ni.isLoopback()) continue;
                    for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                        if (a instanceof Inet4Address && a.isSiteLocalAddress()) { String n = ni.getName() == null ? "" : ni.getName(); if (mine == null || n.startsWith("wlan")) mine = a.getHostAddress(); }
                    }
                }
                if (mine == null) { js("window.__scanDone&&window.__scanDone('The phone is not on a Wi-Fi network.')"); return; }
                String base = mine.substring(0, mine.lastIndexOf('.') + 1);
                final AtomicInteger found = new AtomicInteger(0);
                for (int port = 8443; port <= 8452 && found.get() == 0 && scanning; port++) {
                    final int pt = port;
                    ExecutorService ex = Executors.newFixedThreadPool(64);
                    for (int i = 1; i < 255; i++) {
                        final String ip = base + i;
                        if (ip.equals(mine)) continue;
                        ex.execute(() -> {
                            if (!scanning) return;
                            try (Socket s = new Socket()) {
                                s.connect(new InetSocketAddress(ip, pt), 350);
                            } catch (Exception e) { return; }
                            if (verify(ip, pt)) { found.incrementAndGet(); js("window.__found&&window.__found(" + JSONObject.quote(ip) + "," + pt + ")"); }
                        });
                    }
                    ex.shutdown();
                    try { ex.awaitTermination(25, TimeUnit.SECONDS); } catch (InterruptedException e) { ex.shutdownNow(); }
                }
                js("window.__scanDone&&window.__scanDone(" + (found.get() == 0 ? "'Revival Studio was not found. Open it on the computer, switch on Phone cameras, and keep both on the same Wi-Fi. Or type the address below.'" : "''") + ")");
            } catch (Exception e) {
                js("window.__scanDone&&window.__scanDone('The search failed. Type the address below.')");
            } finally { scanning = false; }
        }).start();
    }

    /** the address answers like the Revival Studio camera page (checked with the self-made certificate; nothing is sent) */
    private boolean verify(String ip, int port) {
        try {
            SSLContext sc = SSLContext.getInstance("TLS");
            sc.init(null, new TrustManager[]{ new X509TrustManager() {
                public void checkClientTrusted(X509Certificate[] c, String a) {}
                public void checkServerTrusted(X509Certificate[] c, String a) {}
                public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
            } }, null);
            HttpsURLConnection c = (HttpsURLConnection) new URL("https://" + ip + ":" + port + "/camera.html").openConnection();
            c.setSSLSocketFactory(sc.getSocketFactory());
            c.setHostnameVerifier(new HostnameVerifier() { public boolean verify(String h, SSLSession s) { return true; } });
            c.setConnectTimeout(1500); c.setReadTimeout(2000);
            if (c.getResponseCode() != 200) return false;
            InputStream in = c.getInputStream();
            byte[] buf = new byte[6000]; int n = in.read(buf); in.close();
            return n > 0 && new String(buf, 0, n, "UTF-8").contains("trmwo-cam");
        } catch (Exception e) { return false; }
    }

    /** what the pages can call */
    public class Bridge {
        @JavascriptInterface public String saved() { return prefs.getString("saved", "{}"); }
        @JavascriptInterface public void connect(final String url, final String name, final String save) { prefs.edit().putString("saved", save == null ? "{}" : save).apply(); runOnUiThread(() -> open(url, name)); }
        @JavascriptInterface public void scan() { MainActivity.this.scan(); }
        @JavascriptInterface public boolean camAllowed() { return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED; }
        @JavascriptInterface public void askPermissions() { runOnUiThread(() -> ensurePermissions()); }
        @JavascriptInterface public void home() { runOnUiThread(() -> { onCam = false; dim(false); web.loadUrl("file:///android_asset/connect.html"); }); }
        @JavascriptInterface public void dim(boolean on) { MainActivity.this.dim(on); }
        @JavascriptInterface public String info() {
            try {
                Intent i = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                int lvl = i == null ? -1 : i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), sc = i == null ? 100 : i.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
                int t = i == null ? 0 : i.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0);
                return "{\"battery\":" + (lvl < 0 ? -1 : lvl * 100 / sc) + ",\"temp\":" + (t / 10.0) + "}";
            } catch (Exception e) { return "{\"battery\":-1,\"temp\":0}"; }
        }
    }
}
