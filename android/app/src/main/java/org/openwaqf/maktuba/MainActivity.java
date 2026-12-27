package org.openwaqf.maktuba;

import android.os.Bundle;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        LaunchTheme.apply(this);
        registerPlugin(MaktubaPlugin.class);
        super.onCreate(savedInstanceState);
        // Until the page has drawn, show the app's background instead of white.
        getBridge().getWebView().setBackgroundColor(ContextCompat.getColor(this, R.color.splash_background));
    }
}
