package io.github.mabpet.trainingplaner;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // our own small plugins (see www/js/native.js)
        registerPlugin(PhonePlugin.class);
        registerPlugin(SpeechPlugin.class);
        registerPlugin(FolderPlugin.class);
        registerPlugin(TimerPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // The back button goes back in the web app's history, like in a browser: the app
        // uses it to close editors, the running screen and dialogs (www/js/back-button.js)
        // and to go back to the previous page. Only on the first page it leaves the app.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge().getWebView();
                if (webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                }
            }
        });
    }

    @Override
    public void onDestroy() {
        // the app is closed: a session that was open is gone, so remove its notification
        if (isFinishing()) TimerService.stop();
        super.onDestroy();
    }
}
