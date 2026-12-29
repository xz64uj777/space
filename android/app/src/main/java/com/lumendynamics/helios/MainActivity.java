package com.lumendynamics.helios;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewAssetLoader;

public class MainActivity extends Activity {
    private static final String PREFS = "helios";
    private static final String FLIGHT_KEY = "flight";

    private WebView webView;
    private boolean webPaused = false;
    private boolean backExit = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(Color.parseColor("#07080c"));
        getWindow().setNavigationBarColor(Color.parseColor("#07080c"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#07080c"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.addJavascriptInterface(new FlightBridge(), "HeliosBridge");
        setContentView(webView);

        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    this::onBack);
        }

        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                view.evaluateJavascript("window.__HELIOS_APK=true;", null);
            }
        });
        webView.setWebChromeClient(new WebChromeClient());

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setOffscreenPreRaster(true);

        enterImmersive();
        webView.loadUrl("https://appassets.androidplatform.net/assets/www/index.html");
    }

    private void enterImmersive() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) enterImmersive();
    }

    private void onBack() {
        if (webView == null || backExit) return;
        webView.evaluateJavascript(
                "(function(){if(!window.__heliosHost)return 'closed';return window.__heliosHost.back();})()",
                value -> {
                    if (value != null && value.contains("exit") && !isFinishing()) {
                        backExit = true;
                        finish();
                    }
                });
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        onBack();
    }

    @Override
    protected void onPause() {
        pauseWebAfterSave();
        super.onPause();
    }

    private void pauseWebAfterSave() {
        if (webView == null || webPaused) return;
        final WebView wv = webView;
        final Runnable freeze = () -> {
            if (!webPaused) {
                wv.onPause();
                webPaused = true;
            }
        };
        wv.postDelayed(freeze, 400);
        wv.evaluateJavascript(
                "window.__heliosHost?window.__heliosHost.pause():''",
                value -> wv.post(freeze));
    }

    @Override
    protected void onResume() {
        super.onResume();
        webPaused = false;
        backExit = false;
        if (webView != null) {
            webView.onResume();
            webView.evaluateJavascript(
                    "window.__heliosHost&&window.__heliosHost.resume()",
                    null);
            enterImmersive();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private final class FlightBridge {
        private final SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);

        @JavascriptInterface
        public void stash(String json) {
            if (json == null || json.isEmpty()) return;
            prefs.edit().putString(FLIGHT_KEY, json).commit();
        }

        @JavascriptInterface
        public String readFlight() {
            return prefs.getString(FLIGHT_KEY, "");
        }

        @JavascriptInterface
        public void clear() {
            prefs.edit().remove(FLIGHT_KEY).commit();
        }
    }
}
