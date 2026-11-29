package com.aklabxmindflow.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SharedInboxPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
