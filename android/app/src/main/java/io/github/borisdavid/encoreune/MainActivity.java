package io.github.borisdavid.encoreune;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle state) {
        Update.check(this);
        registerPlugin(CompanionPlugin.class);
        super.onCreate(state);
    }
}
