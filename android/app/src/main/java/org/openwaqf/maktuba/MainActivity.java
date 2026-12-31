package org.openwaqf.maktuba;

import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /**
     * The list of recent apps must not show a picture of the record. Android 13 and newer can hide
     * just that picture. Older ones only know "no picture of this window at all", screenshots included.
     */
    private void hideFromRecents() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) setRecentsScreenshotEnabled(false);
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        LaunchTheme.apply(this);
        registerPlugin(MaktubaPlugin.class);
        super.onCreate(savedInstanceState);
        hideFromRecents();
        // Until the page has drawn, show the app's background instead of white.
        getBridge().getWebView().setBackgroundColor(ContextCompat.getColor(this, R.color.splash_background));
    }
}
