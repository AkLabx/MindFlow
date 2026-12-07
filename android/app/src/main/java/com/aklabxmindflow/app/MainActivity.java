package com.aklabxmindflow.app;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Guard against duplicate non-root launcher instances when first opened via Google Play Store ("Open")
        // and subsequently resumed from the Android home-screen launcher icon.
        if (!isTaskRoot()) {
            Intent launchIntent = getIntent();
            if (
                launchIntent != null &&
                launchIntent.hasCategory(Intent.CATEGORY_LAUNCHER) &&
                Intent.ACTION_MAIN.equals(launchIntent.getAction())
            ) {
                finish();
                return;
            }
        }

        registerPlugin(SharedInboxPlugin.class);
        registerPlugin(MindFlowGoogleAuthPlugin.class);
        registerPlugin(MindFlowSecurityPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
