package com.aklabxmindflow.app;

import android.app.Activity;
import android.view.WindowManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * SOTA #5 / Security #30: Scoped Native Android FLAG_SECURE screen-capture deterrence.
 * Activated strictly on paid mock exam & paid solution routes and cleared automatically on exit.
 */
@CapacitorPlugin(name = "MindFlowSecurity")
public class MindFlowSecurityPlugin extends Plugin {
    @PluginMethod
    public void setSecureScreen(PluginCall call) {
        final boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        final Activity activity = getActivity();
        if (activity == null) {
            JSObject res = new JSObject();
            res.put("applied", false);
            call.resolve(res);
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                if (enabled) {
                    activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                } else {
                    activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                }
                JSObject res = new JSObject();
                res.put("applied", true);
                res.put("enabled", enabled);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Failed to toggle FLAG_SECURE: " + e.getMessage());
            }
        });
    }
}
