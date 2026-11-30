package com.aklabxmindflow.app;

import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@CapacitorPlugin(name = "SharedInbox")
public class SharedInboxPlugin extends Plugin {

    private static final String EVENT_SHARE_RECEIVED = "shareReceived";
    private static final String CACHE_SUBDIR = "shared_inbox";
    private static final int MAX_SHARED_ITEMS = 10;
    private static final long MAX_FILE_BYTES = 25L * 1024L * 1024L;

    private JSObject pendingBatch = null;

    @Override
    public void load() {
        super.load();
        if (getActivity() != null && getActivity().getIntent() != null) {
            captureIntent(getActivity().getIntent(), false);
        }
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent != null) {
            captureIntent(intent, true);
        }
    }

    @PluginMethod
    public void getPendingShare(PluginCall call) {
        JSObject res = new JSObject();
        res.put("batch", pendingBatch);
        call.resolve(res);
    }

    @PluginMethod
    public void clearPendingShare(PluginCall call) {
        pendingBatch = null;
        clearSharedCacheDir();
        call.resolve();
    }

    private void captureIntent(Intent intent, boolean emitEvent) {
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            return;
        }

        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(action)) {
            Uri stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (stream != null) {
                uris.add(stream);
            }
        } else {
            ArrayList<Uri> streams = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (streams != null) {
                uris.addAll(streams);
            }
        }

        // ClipData fallback for newer Android share callers
        if (uris.isEmpty() && intent.getClipData() != null) {
            ClipData clip = intent.getClipData();
            for (int i = 0; i < clip.getItemCount(); i++) {
                Uri clipUri = clip.getItemAt(i).getUri();
                if (clipUri != null) {
                    uris.add(clipUri);
                }
            }
        }

        String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (sharedText == null) {
            CharSequence subject = intent.getCharSequenceExtra(Intent.EXTRA_SUBJECT);
            if (subject != null) {
                sharedText = subject.toString();
            }
        }
        if (sharedText == null && intent.getClipData() != null && intent.getClipData().getItemCount() > 0) {
            CharSequence seq = intent.getClipData().getItemAt(0).getText();
            if (seq != null) {
                sharedText = seq.toString();
            }
        }

        JSArray stagedItems = new JSArray();
        if (!uris.isEmpty()) {
            clearSharedCacheDir();
            File inboxDir = new File(getContext().getCacheDir(), CACHE_SUBDIR);
            if (!inboxDir.exists()) {
                inboxDir.mkdirs();
            }

            ContentResolver resolver = getContext().getContentResolver();
            int count = Math.min(uris.size(), MAX_SHARED_ITEMS);
            for (int i = 0; i < count; i++) {
                Uri uri = uris.get(i);
                try {
                    JSObject item = stageUri(resolver, uri, inboxDir);
                    if (item != null) {
                        stagedItems.put(item);
                    }
                } catch (Exception ex) {
                    Logger.error("SharedInbox", "Failed staging shared URI", ex);
                }
            }
        }

        if (stagedItems.length() == 0 && (sharedText == null || sharedText.trim().isEmpty())) {
            return;
        }

        JSObject batch = new JSObject();
        batch.put("text", sharedText != null ? sharedText : "");
        batch.put("items", stagedItems);
        batch.put("receivedAt", System.currentTimeMillis());

        pendingBatch = batch;

        // Prevent re-importing the same share payload on Activity recreation
        intent.setAction(Intent.ACTION_MAIN);
        intent.removeExtra(Intent.EXTRA_STREAM);
        intent.removeExtra(Intent.EXTRA_TEXT);

        if (emitEvent) {
            notifyListeners(EVENT_SHARE_RECEIVED, batch, true);
        }
    }

    private JSObject stageUri(ContentResolver resolver, Uri uri, File inboxDir) throws Exception {
        String mimeType = resolver.getType(uri);
        String originalName = queryDisplayName(resolver, uri);
        if (originalName == null || originalName.trim().isEmpty()) {
            String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mimeType);
            originalName = "shared_" + UUID.randomUUID().toString().substring(0, 8) + (ext != null ? "." + ext : "");
        }
        String sanitizedName = originalName.replaceAll("[^a-zA-Z0-9._-]", "_");
        String storedFileName = UUID.randomUUID().toString().substring(0, 8) + "_" + sanitizedName;
        File outFile = new File(inboxDir, storedFileName);

        long totalBytes = 0;
        try (InputStream in = resolver.openInputStream(uri); FileOutputStream out = new FileOutputStream(outFile)) {
            if (in == null) return null;
            byte[] buf = new byte[16384];
            int read;
            while ((read = in.read(buf)) != -1) {
                totalBytes += read;
                if (totalBytes > MAX_FILE_BYTES) {
                    outFile.delete();
                    return null;
                }
                out.write(buf, 0, read);
            }
        }

        JSObject item = new JSObject();
        item.put("name", sanitizedName);
        item.put("mimeType", mimeType != null ? mimeType : "application/octet-stream");
        item.put("size", totalBytes);
        item.put("cachePath", CACHE_SUBDIR + "/" + storedFileName);
        return item;
    }

    private String queryDisplayName(ContentResolver resolver, Uri uri) {
        try (Cursor cursor = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    return cursor.getString(idx);
                }
            }
        } catch (Exception ignored) {}
        return uri.getLastPathSegment();
    }

    private void clearSharedCacheDir() {
        if (getContext() == null) return;
        File inboxDir = new File(getContext().getCacheDir(), CACHE_SUBDIR);
        if (inboxDir.exists() && inboxDir.isDirectory()) {
            File[] files = inboxDir.listFiles();
            if (files != null) {
                for (File f : files) {
                    f.delete();
                }
            }
        }
    }
}
