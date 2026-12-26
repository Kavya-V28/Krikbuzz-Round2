package in.krikbuzz.roundtwo;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.speech.RecognizerIntent;
import android.text.InputType;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.EditText;
import android.widget.Toast;
import java.io.*;
import java.util.*;
import org.json.JSONObject;

public final class MatchActivity extends Activity {
    private WebView view;
    private static final int VOICE = 23;
    private static final String DEFAULT = "https://kitty-athletics-receiving-expenditure.trycloudflare.com";
    private String origin;
    private long requestedSeq;
    private void alertsChanged(){
        view.evaluateJavascript("window.dispatchEvent(new Event('krikalerts'))",null);
    }
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] results){
        super.onRequestPermissionsResult(code,names,results);
        if(code==24 && results.length>0 && results[0]==0) WicketJob.enable(this,origin,requestedSeq);
        if(code==24) alertsChanged();
    }
    @Override protected void onResume(){
        super.onResume();
        if(view!=null) alertsChanged();
    }
    private void enable(long seq){
        requestedSeq=seq;
        if(Build.VERSION.SDK_INT>=33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=0){
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},24);
        }else if(!WicketJob.allowed(this)){
            startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getPackageName()));
        }else{
            WicketJob.enable(this,origin,seq);
            alertsChanged();
        }
    }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        origin = getPreferences(MODE_PRIVATE).getString("origin", DEFAULT);
        if ("https://comics-jim-dialogue-smilies.trycloudflare.com".equals(origin)) {
            getPreferences(MODE_PRIVATE).edit().remove("origin").apply();
            origin = DEFAULT;
        }
        view = new WebView(this);
        view.setBackgroundColor(Color.rgb(7,16,30));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            view.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets edge = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(edge.left,edge.top,edge.right,edge.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(view);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        view.addJavascriptInterface(new Object(){
            @JavascriptInterface public boolean enabled(){return WicketJob.enabled(MatchActivity.this,origin);}
            @JavascriptInterface public void sync(){
                WicketJob.sync(getApplicationContext(),origin);
            }
        },"KrikAlerts");
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) {
                String url=r.getUrl().toString();
                if (r.isForMainFrame() && r.hasGesture()) {
                    if (url.equals("krikbuzz://server")) editServer();
                    if (url.equals("krikbuzz://voice")) dictate();
                    if(url.matches("krikbuzz://enable/[0-9]{1,16}")) enable(Long.parseLong(r.getUrl().getLastPathSegment()));
                    if(url.equals("krikbuzz://disable")){WicketJob.disable(MatchActivity.this);alertsChanged();}
                    if(url.equals("krikbuzz://test")) WicketJob.test(MatchActivity.this,origin);
                }
                return !localHost(r.getUrl());
            }
            // Never execute scripts returned by the remote demo. Serve the signed
            // frontend from the APK under the same origin as its API and WebSocket.
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest req) {
                Uri u=req.getUrl();
                if (!localHost(u)) return blocked();
                String path=u.getEncodedPath();
                if (path==null) return blocked();
                if (path.startsWith("/api/") && !req.isForMainFrame()) return null;
                if (req.isForMainFrame()) path="/index.html";
                if (!path.matches("/(?:assets/)?[A-Za-z0-9_.-]+") || path.contains("..")) return blocked();
                String mime=path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":
                    path.endsWith(".html")?"text/html":path.endsWith(".svg")?"image/svg+xml":
                    path.endsWith(".png")?"image/png":"application/manifest+json";
                try {
                    WebResourceResponse response=new WebResourceResponse(mime,"UTF-8",getAssets().open("web"+path));
                    response.setResponseHeaders(Collections.singletonMap("Content-Security-Policy",
                        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' "+origin.replace("https:","wss:")+"; frame-src 'none'; object-src 'none'; base-uri 'none'"));
                    return response;
                } catch (IOException missing) { return blocked(); }
            }
        });
        view.loadUrl(origin+("wicket".equals(getIntent().getAction())?"/match/live":"/"));
    }
    private boolean localHost(Uri u) {
        return "https".equals(u.getScheme()) && origin.equals("https://"+u.getEncodedAuthority());
    }
    private WebResourceResponse blocked(){
        return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
    }
    private void editServer(){
        EditText field=new EditText(this);
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        field.setText(origin);
        field.selectAll();
        AlertDialog dialog=new AlertDialog.Builder(this)
          .setTitle("Krikbuzz server")
          .setMessage("Use only a trusted Krikbuzz HTTPS address. A different server has separate accounts and match history.")
          .setView(field).setNegativeButton("Cancel",null)
          .setNeutralButton("Original",null).setPositiveButton("Connect",null).create();
        dialog.show();
        dialog.getButton(-3).setOnClickListener(v -> field.setText(DEFAULT));
        dialog.getButton(-1).setOnClickListener(v -> {
            String candidate=field.getText().toString().trim().toLowerCase(Locale.ROOT).replaceFirst("/+$","");
            if (!candidate.matches("https://[a-z0-9-]+([.][a-z0-9-]+)*[.](trycloudflare[.]com|onrender[.]com|cloudapp[.]azure[.]com)")){
                field.setError("Use a Krikbuzz HTTPS address from Cloudflare, Azure or Render.");
                return;
            }
            if(!candidate.equals(origin)) WicketJob.disable(this);
            getPreferences(MODE_PRIVATE).edit().putString("origin",candidate).apply();
            dialog.dismiss();
            recreate();
        });
    }
    private void dictate(){
        Intent intent=new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_PROMPT,"Ask about the match");
        try {startActivityForResult(intent,VOICE);}
        catch(android.content.ActivityNotFoundException e){
            Toast.makeText(this,"No speech app available. Type your question instead.",Toast.LENGTH_LONG).show();
        }
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request!=VOICE || result!=RESULT_OK || data==null)return;
        ArrayList<String> words=data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
        if(words!=null && !words.isEmpty())view.evaluateJavascript("window.dispatchEvent(new CustomEvent('krikvoice',{detail:"+JSONObject.quote(words.get(0))+"}))",null);
    }
    @Override public void onBackPressed(){
        if(view.canGoBack())view.goBack();else super.onBackPressed();
    }
    @Override protected void onDestroy(){
        view.stopLoading();
        view.destroy();
        super.onDestroy();
    }
}