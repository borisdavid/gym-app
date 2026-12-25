package io.github.borisdavid.encoreune;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle state) {
        registerPlugin(CompanionPlugin.class);
        super.onCreate(state);
        // Derrière les barres système quand la page ne s'étend pas dessous (WebView ancienne).
        getWindow().getDecorView().setBackgroundColor(getColor(R.color.ic_launcher_background));
    }
}
