package com.aklabxmindflow.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.tasks.Task;
import org.json.JSONObject;

/**
 * First-party Capacitor Google Sign-In plugin engineered specifically for Supabase OIDC `idToken` auth.
 *
 * Eliminates all legacy defects in `@codetrix-studio/capacitor-google-auth`:
 * 1. Requests ONLY `idToken`, `email`, and `profile` — zero `requestServerAuthCode(..., true)` forced consent loops.
 * 2. Zero headless `AccountManager.getAuthToken` calls and zero blocking `googleapis.com/oauth2/v1/tokeninfo` requests.
 * 3. Zero Logcat token or user email PII leakage.
 * 4. Survives Android low-RAM / Play Store first-launch `MainActivity` destruction (`CALLBACK_ID_DANGLING`)
 *    and task-cancelled `SignInHubActivity` returns via 90-second TTL pending-token recovery.
 */
@CapacitorPlugin(name = "MindFlowGoogleAuth")
public class MindFlowGoogleAuthPlugin extends Plugin {

    private static final String PREFS_NAME = "mindflow_native_google_auth";
    private static final String KEY_PENDING_STARTED_AT = "pending_started_at";
    private static final String KEY_PENDING_PAYLOAD = "pending_payload";
    private static final String KEY_PENDING_SAVED_AT = "pending_saved_at";
    private static final long PENDING_TTL_MS = 90_000L;

    private static final int SIGN_IN_CANCELLED = 12501;

    private GoogleSignInClient googleSignInClient;
    private String activeServerClientId;

    @Override
    public void load() {
        super.load();
        ensureGoogleClient(null);
    }

    private synchronized GoogleSignInClient ensureGoogleClient(String overrideServerClientId) {
        String resolvedClientId = overrideServerClientId;
        if (resolvedClientId == null || resolvedClientId.trim().isEmpty()) {
            resolvedClientId = getConfig().getString("serverClientId", null);
        }
        if (resolvedClientId == null || resolvedClientId.trim().isEmpty()) {
            resolvedClientId = getContext().getString(R.string.server_client_id);
        }
        resolvedClientId = resolvedClientId.trim();

        if (googleSignInClient != null && resolvedClientId.equals(activeServerClientId)) {
            return googleSignInClient;
        }

        GoogleSignInOptions options = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
            .requestIdToken(resolvedClientId)
            .requestEmail()
            .requestProfile()
            .build();

        Context targetContext = getActivity() != null ? getActivity() : getContext();
        googleSignInClient = GoogleSignIn.getClient(targetContext, options);
        activeServerClientId = resolvedClientId;
        return googleSignInClient;
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Android activity is not ready for Google Sign-In.", "ACTIVITY_UNAVAILABLE");
            return;
        }

        String callClientId = call.getString("serverClientId", null);
        GoogleSignInClient client = ensureGoogleClient(callClientId);

        markPendingAttemptStarted();
        Intent signInIntent = client.getSignInIntent();
        startActivityForResult(call, signInIntent, "handleSignInResult");
    }

    @ActivityCallback
    protected void handleSignInResult(PluginCall call, ActivityResult result) {
        Intent data = result != null ? result.getData() : null;
        Task<GoogleSignInAccount> completedTask = GoogleSignIn.getSignedInAccountFromIntent(data);

        try {
            GoogleSignInAccount account = completedTask.getResult(ApiException.class);
            resolveOrPersistAccount(call, account);
        } catch (ApiException apiEx) {
            int statusCode = apiEx.getStatusCode();

            // Recovery guard for Play Store first-launch task routing:
            // If GMS completed account consent and cached a valid non-expired idToken before SignInHubActivity
            // was cancelled by task re-parenting, recover it immediately on Attempt #1.
            // Safe against genuine user cancellation because fresh installs and explicit sign-outs have null last account.
            GoogleSignInAccount cachedAccount = GoogleSignIn.getLastSignedInAccount(getContext());
            if (isUsableAccount(cachedAccount) && wasAttemptStartedRecently()) {
                resolveOrPersistAccount(call, cachedAccount);
                return;
            }

            clearPendingPrefs();

            if (call != null && !PluginCall.CALLBACK_ID_DANGLING.equals(call.getCallbackId())) {
                if (statusCode == SIGN_IN_CANCELLED) {
                    call.reject("Google sign-in was cancelled.", String.valueOf(SIGN_IN_CANCELLED));
                } else {
                    call.reject(mapStatusCodeMessage(statusCode), String.valueOf(statusCode));
                }
            }
        } catch (Exception ex) {
            clearPendingPrefs();
            if (call != null && !PluginCall.CALLBACK_ID_DANGLING.equals(call.getCallbackId())) {
                call.reject("Unexpected native Google sign-in error.", "NATIVE_EXCEPTION", ex);
            }
        }
    }

    @PluginMethod
    public void consumePendingSignIn(PluginCall call) {
        SharedPreferences prefs = getPrefs();
        if (prefs == null) {
            JSObject empty = new JSObject();
            empty.put("pending", false);
            call.resolve(empty);
            return;
        }

        long now = System.currentTimeMillis();
        String savedPayloadJson = prefs.getString(KEY_PENDING_PAYLOAD, null);
        long savedAt = prefs.getLong(KEY_PENDING_SAVED_AT, 0L);

        if (savedPayloadJson != null && (now - savedAt) <= PENDING_TTL_MS) {
            clearPendingPrefs();
            try {
                JSONObject raw = new JSONObject(savedPayloadJson);
                JSObject restored = JSObject.fromJSONObject(raw);
                restored.put("pending", true);
                call.resolve(restored);
                return;
            } catch (Exception ignored) {
                // Fall through to silentSignIn check
            }
        }

        long startedAt = prefs.getLong(KEY_PENDING_STARTED_AT, 0L);
        clearPendingPrefs();

        if (startedAt > 0L && (now - startedAt) <= PENDING_TTL_MS) {
            GoogleSignInAccount lastAccount = GoogleSignIn.getLastSignedInAccount(getContext());
            if (isUsableAccount(lastAccount)) {
                JSObject recovered = buildAccountPayload(lastAccount);
                recovered.put("pending", true);
                call.resolve(recovered);
                return;
            }

            GoogleSignInClient client = ensureGoogleClient(null);
            client
                .silentSignIn()
                .addOnSuccessListener(account -> {
                    if (isUsableAccount(account)) {
                        JSObject recovered = buildAccountPayload(account);
                        recovered.put("pending", true);
                        call.resolve(recovered);
                    } else {
                        JSObject none = new JSObject();
                        none.put("pending", false);
                        call.resolve(none);
                    }
                })
                .addOnFailureListener(err -> {
                    JSObject none = new JSObject();
                    none.put("pending", false);
                    call.resolve(none);
                });
            return;
        }

        JSObject none = new JSObject();
        none.put("pending", false);
        call.resolve(none);
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        clearPendingPrefs();
        try {
            GoogleSignInClient client = ensureGoogleClient(null);
            client
                .signOut()
                .addOnCompleteListener(task -> call.resolve());
        } catch (Exception ignored) {
            call.resolve();
        }
    }

    private void resolveOrPersistAccount(PluginCall call, GoogleSignInAccount account) {
        if (!isUsableAccount(account)) {
            clearPendingPrefs();
            if (call != null && !PluginCall.CALLBACK_ID_DANGLING.equals(call.getCallbackId())) {
                call.reject(
                    "Google did not return an ID token. Please verify Google Play Services is up to date and retry.",
                    "MISSING_ID_TOKEN"
                );
            }
            return;
        }

        JSObject payload = buildAccountPayload(account);
        boolean isDangling = call == null || PluginCall.CALLBACK_ID_DANGLING.equals(call.getCallbackId());

        if (isDangling) {
            persistPendingPayload(payload);
            notifyListeners("pendingGoogleSignInReady", payload, true);
        } else {
            clearPendingPrefs();
            call.resolve(payload);
        }
    }

    private boolean isUsableAccount(GoogleSignInAccount account) {
        if (account == null || account.isExpired()) return false;
        String idToken = account.getIdToken();
        return idToken != null && !idToken.trim().isEmpty();
    }

    private JSObject buildAccountPayload(GoogleSignInAccount account) {
        String idToken = account.getIdToken();
        JSObject authentication = new JSObject();
        authentication.put("idToken", idToken);

        JSObject payload = new JSObject();
        payload.put("idToken", idToken);
        payload.put("authentication", authentication);
        payload.put("email", account.getEmail());
        payload.put("displayName", account.getDisplayName());
        payload.put("givenName", account.getGivenName());
        payload.put("familyName", account.getFamilyName());
        payload.put("imageUrl", account.getPhotoUrl() != null ? account.getPhotoUrl().toString() : null);
        return payload;
    }

    private String mapStatusCodeMessage(int statusCode) {
        switch (statusCode) {
            case 7:
                return "Network error while connecting to Google Play Services. Check your internet connection and try again.";
            case 10:
                return "Google Sign-In app configuration mismatch (code 10). Please update MindFlow from Play Store or use Email Sign-In.";
            case 12500:
                return "Google Play Services could not complete sign-in right now. Please update Google Play Services or retry.";
            case 12502:
                return "Google Sign-In is already in progress. Please complete the open Google prompt.";
            default:
                return "Google Sign-In encountered an interruption (code " + statusCode + "). Please try again.";
        }
    }

    private SharedPreferences getPrefs() {
        Context ctx = getContext();
        return ctx != null ? ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE) : null;
    }

    private void markPendingAttemptStarted() {
        SharedPreferences prefs = getPrefs();
        if (prefs == null) return;
        prefs
            .edit()
            .putLong(KEY_PENDING_STARTED_AT, System.currentTimeMillis())
            .remove(KEY_PENDING_PAYLOAD)
            .remove(KEY_PENDING_SAVED_AT)
            .apply();
    }

    private boolean wasAttemptStartedRecently() {
        SharedPreferences prefs = getPrefs();
        if (prefs == null) return false;
        long startedAt = prefs.getLong(KEY_PENDING_STARTED_AT, 0L);
        return startedAt > 0L && (System.currentTimeMillis() - startedAt) <= PENDING_TTL_MS;
    }

    private void persistPendingPayload(JSObject payload) {
        SharedPreferences prefs = getPrefs();
        if (prefs == null || payload == null) return;
        prefs
            .edit()
            .putString(KEY_PENDING_PAYLOAD, payload.toString())
            .putLong(KEY_PENDING_SAVED_AT, System.currentTimeMillis())
            .remove(KEY_PENDING_STARTED_AT)
            .apply();
    }

    private void clearPendingPrefs() {
        SharedPreferences prefs = getPrefs();
        if (prefs == null) return;
        prefs
            .edit()
            .remove(KEY_PENDING_STARTED_AT)
            .remove(KEY_PENDING_PAYLOAD)
            .remove(KEY_PENDING_SAVED_AT)
            .apply();
    }
}
