package org.openwaqf.maktuba;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.DocumentsContract;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyInfo;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.result.ActivityResult;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.documentfile.provider.DocumentFile;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Throwaway plugin for the four tests of README.md: a copy written into a chosen folder,
 * a key locked behind the fingerprint, the record file for Android's backup, and printing.
 */
@CapacitorPlugin(name = "Spike")
public class SpikePlugin extends Plugin {

    private static final String KEY_ALIAS = "maktuba_spike_key";
    private static final int RW = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private WebView printView; // kept alive until the print job has its pages

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("spike", Context.MODE_PRIVATE);
    }

    // ---- 1. A copy in a folder ----

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(RW | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, i, "folderPicked");
    }

    @ActivityCallback
    private void folderPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (data == null || data.getData() == null) {
            call.reject("No folder was chosen.");
            return;
        }
        Uri uri = data.getData();
        try {
            getContext().getContentResolver().takePersistableUriPermission(uri, RW);
            prefs().edit().putString("tree", uri.toString()).apply();
            DocumentFile dir = DocumentFile.fromTreeUri(getContext(), uri);
            JSObject r = new JSObject();
            r.put("provider", uri.getAuthority());
            r.put("folder", dir == null ? null : dir.getName());
            r.put("canWrite", dir != null && dir.canWrite());
            r.put("rightKept", true);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("The right on the folder could not be kept: " + e);
        }
    }

    @PluginMethod
    public void writeCopy(PluginCall call) {
        String name = call.getString("name", "maktuba-copy.mkt");
        byte[] bytes = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
        int delay = call.getInt("delayMs", 0);
        main.postDelayed(() -> io.execute(() -> {
            JSObject r = writeCopyTo(getContext(), name, bytes);
            prefs().edit().putString("lastWrite", r.toString()).apply();
            if (r.has("error")) call.reject(r.getString("error")); else call.resolve(r);
        }), delay);
    }

    static JSObject writeCopyTo(Context ctx, String name, byte[] bytes) {
        JSObject r = new JSObject();
        JSArray steps = new JSArray();
        long t0 = System.currentTimeMillis();
        r.put("at", new java.util.Date().toString());
        try {
            String tree = ctx.getSharedPreferences("spike", Context.MODE_PRIVATE).getString("tree", null);
            if (tree == null) throw new IllegalStateException("No folder chosen yet.");
            DocumentFile dir = DocumentFile.fromTreeUri(ctx, Uri.parse(tree));
            if (dir == null || !dir.canWrite()) throw new IllegalStateException("The folder cannot be written any more.");
            String tmpName = name + ".new";
            DocumentFile stale = dir.findFile(tmpName);
            if (stale != null) { stale.delete(); steps.put("removed a leftover " + tmpName); }
            DocumentFile tmp = dir.createFile("application/octet-stream", tmpName);
            if (tmp == null) throw new IllegalStateException("The provider refused to create a file.");
            steps.put("created as " + tmp.getName());
            try (OutputStream out = ctx.getContentResolver().openOutputStream(tmp.getUri(), "w")) {
                if (out == null) throw new IllegalStateException("No output stream.");
                out.write(bytes);
                out.flush();
            }
            steps.put("wrote " + bytes.length + " bytes, provider says size " + tmp.length());
            DocumentFile old = dir.findFile(name);
            if (old != null) {
                String keep = name + ".old";
                DocumentFile older = dir.findFile(keep);
                if (older != null) older.delete();
                boolean moved = old.renameTo(keep);
                steps.put("old copy renamed to " + keep + ": " + moved);
                if (!moved) steps.put("old copy deleted instead: " + old.delete());
            }
            boolean renamed = tmp.renameTo(name);
            steps.put("new copy renamed to " + name + ": " + renamed + " (name is now " + tmp.getName() + ")");
            JSArray files = new JSArray();
            for (DocumentFile f : dir.listFiles()) files.put(f.getName() + " (" + f.length() + " bytes)");
            r.put("files", files);
            r.put("ok", renamed);
        } catch (Exception e) {
            r.put("error", String.valueOf(e));
        }
        r.put("steps", steps);
        r.put("ms", System.currentTimeMillis() - t0);
        return r;
    }

    /** Plans copies of the record file for later, done by Android's scheduled work with the app closed. */
    @PluginMethod
    public void planCopies(PluginCall call) {
        try {
            if (!recordFile().exists()) {
                call.reject("Write the record file first (test 3).");
                return;
            }
            androidx.work.WorkManager wm = androidx.work.WorkManager.getInstance(getContext());
            wm.cancelAllWorkByTag("spike-copy");
            prefs().edit().remove("bgLog").apply();
            JSArray planned = new JSArray();
            for (int minutes : new int[] {15, 120, 360}) {
                wm.enqueue(new androidx.work.OneTimeWorkRequest.Builder(CopyWorker.class)
                    .setInitialDelay(minutes, java.util.concurrent.TimeUnit.MINUTES)
                    .setInputData(new androidx.work.Data.Builder().putInt("planned", minutes).build())
                    .addTag("spike-copy").build());
                planned.put("in " + minutes + " minutes");
            }
            call.resolve(new JSObject().put("planned", planned).put("at", new java.util.Date().toString()));
        } catch (Exception e) {
            call.reject(String.valueOf(e));
        }
    }

    @PluginMethod
    public void folderStatus(PluginCall call) {
        io.execute(() -> {
            JSObject r = new JSObject();
            try {
                JSArray rights = new JSArray();
                for (UriPermission p : getContext().getContentResolver().getPersistedUriPermissions()) {
                    rights.put(p.getUri().getAuthority() + " read=" + p.isReadPermission() + " write=" + p.isWritePermission());
                }
                r.put("rightsKept", rights);
                String tree = prefs().getString("tree", null);
                if (tree != null) {
                    DocumentFile dir = DocumentFile.fromTreeUri(getContext(), Uri.parse(tree));
                    JSArray files = new JSArray();
                    if (dir != null) {
                        r.put("folder", dir.getName());
                        for (DocumentFile f : dir.listFiles()) {
                            files.put(f.getName() + " (" + f.length() + " bytes, " + new java.util.Date(f.lastModified()) + ")");
                        }
                    }
                    r.put("files", files);
                }
                r.put("lastWrite", prefs().getString("lastWrite", "none"));
                r.put("writtenWhileClosed", prefs().getString("bgLog", "nothing yet"));
                call.resolve(r);
            } catch (Exception e) {
                call.reject(String.valueOf(e));
            }
        });
    }

    // ---- 2. The key behind the fingerprint ----

    private BiometricPrompt.PromptInfo promptInfo(String title) {
        BiometricPrompt.PromptInfo.Builder b = new BiometricPrompt.PromptInfo.Builder().setTitle(title);
        if (Build.VERSION.SDK_INT >= 30) {
            b.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.DEVICE_CREDENTIAL);
        } else {
            b.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG).setNegativeButtonText("Cancel");
        }
        return b.build();
    }

    private interface Unlocked {
        void run(Cipher cipher) throws Exception;
    }

    private void withPrompt(PluginCall call, String title, Cipher cipher, Unlocked then) {
        main.post(() -> {
            try {
                BiometricPrompt prompt = new BiometricPrompt(getActivity(), ContextCompat.getMainExecutor(getContext()),
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                            try {
                                BiometricPrompt.CryptoObject co = result.getCryptoObject();
                                then.run(co != null && co.getCipher() != null ? co.getCipher() : cipher);
                            } catch (Exception e) {
                                call.reject("After unlock: " + e);
                            }
                        }

                        @Override
                        public void onAuthenticationError(int code, CharSequence msg) {
                            call.reject("Unlock refused (" + code + "): " + msg);
                        }
                    });
                prompt.authenticate(promptInfo(title), new BiometricPrompt.CryptoObject(cipher));
            } catch (Exception e) {
                call.reject("Prompt: " + e);
            }
        });
    }

    @PluginMethod
    public void keyMake(PluginCall call) {
        try {
            byte[] secret = Base64.decode(call.getString("secret", ""), Base64.DEFAULT);
            KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
            ks.load(null);
            if (ks.containsAlias(KEY_ALIAS)) ks.deleteEntry(KEY_ALIAS);
            KeyGenParameterSpec.Builder spec = new KeyGenParameterSpec.Builder(KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setUserAuthenticationRequired(true)
                // A new fingerprint must not destroy the key: the printed key is the last resort, not the first.
                .setInvalidatedByBiometricEnrollment(false);
            if (Build.VERSION.SDK_INT >= 30) {
                spec.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG | KeyProperties.AUTH_DEVICE_CREDENTIAL);
            } else {
                spec.setUserAuthenticationValidityDurationSeconds(-1);
            }
            KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            kg.init(spec.build());
            SecretKey key = kg.generateKey();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key);
            withPrompt(call, "Lock the key", cipher, (c) -> {
                byte[] ct = c.doFinal(secret);
                prefs().edit()
                    .putString("wrapped", Base64.encodeToString(ct, Base64.NO_WRAP))
                    .putString("iv", Base64.encodeToString(c.getIV(), Base64.NO_WRAP)).apply();
                JSObject r = new JSObject();
                r.put("locked", true);
                r.put("keptBytes", ct.length);
                try {
                    KeyInfo info = (KeyInfo) SecretKeyFactory.getInstance(key.getAlgorithm(), "AndroidKeyStore").getKeySpec(key, KeyInfo.class);
                    if (Build.VERSION.SDK_INT >= 31) {
                        int lvl = info.getSecurityLevel();
                        r.put("where", lvl == KeyProperties.SECURITY_LEVEL_STRONGBOX ? "StrongBox chip"
                            : lvl == KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT ? "trusted hardware (TEE)"
                            : lvl == KeyProperties.SECURITY_LEVEL_SOFTWARE ? "software only" : "level " + lvl);
                    } else {
                        r.put("where", info.isInsideSecureHardware() ? "secure hardware" : "software only");
                    }
                } catch (Exception e) {
                    r.put("where", "not known: " + e);
                }
                r.put("android", Build.VERSION.SDK_INT);
                call.resolve(r);
            });
        } catch (Exception e) {
            call.reject("Key: " + e);
        }
    }

    @PluginMethod
    public void keyOpen(PluginCall call) {
        try {
            String wrapped = prefs().getString("wrapped", null);
            String iv = prefs().getString("iv", null);
            if (wrapped == null || iv == null) {
                call.reject("No locked key on this phone.");
                return;
            }
            KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
            ks.load(null);
            SecretKey key = (SecretKey) ks.getKey(KEY_ALIAS, null);
            if (key == null) {
                call.reject("The phone no longer has the key (the locked data is still there).");
                return;
            }
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            withPrompt(call, "Unlock the key", cipher, (c) -> {
                byte[] secret = c.doFinal(Base64.decode(wrapped, Base64.NO_WRAP));
                JSObject r = new JSObject();
                r.put("secret", Base64.encodeToString(secret, Base64.NO_WRAP));
                call.resolve(r);
            });
        } catch (Exception e) {
            call.reject("Key: " + e);
        }
    }

    // ---- 3. The record file, for Android's own backup ----

    private File recordFile() {
        File dir = new File(getContext().getFilesDir(), "record");
        dir.mkdirs();
        return new File(dir, "maktuba.mkt");
    }

    @PluginMethod
    public void localWrite(PluginCall call) {
        io.execute(() -> {
            try {
                byte[] bytes = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
                File target = recordFile();
                File tmp = new File(target.getParentFile(), target.getName() + ".new");
                try (FileOutputStream out = new FileOutputStream(tmp)) {
                    out.write(bytes);
                    out.getFD().sync();
                }
                if (!tmp.renameTo(target)) throw new IllegalStateException("Rename failed.");
                call.resolve(describe(target));
            } catch (Exception e) {
                call.reject(String.valueOf(e));
            }
        });
    }

    @PluginMethod
    public void localRead(PluginCall call) {
        io.execute(() -> {
            try {
                JSObject r = describe(recordFile());
                r.put("lockedKeyOnPhone", prefs().getString("wrapped", null) != null);
                r.put("folderRightOnPhone", prefs().getString("tree", null) != null);
                call.resolve(r);
            } catch (Exception e) {
                call.reject(String.valueOf(e));
            }
        });
    }

    private JSObject describe(File f) throws Exception {
        JSObject r = new JSObject();
        r.put("exists", f.exists());
        if (!f.exists()) return r;
        byte[] all = new byte[(int) f.length()];
        try (FileInputStream in = new FileInputStream(f)) {
            int off = 0, n;
            while (off < all.length && (n = in.read(all, off, all.length - off)) > 0) off += n;
        }
        byte[] sum = MessageDigest.getInstance("SHA-256").digest(all);
        StringBuilder hex = new StringBuilder();
        for (int i = 0; i < 6; i++) hex.append(String.format("%02x", sum[i]));
        r.put("bytes", all.length);
        r.put("written", new java.util.Date(f.lastModified()).toString());
        r.put("fingerprint", hex.toString());
        r.put("startsWithMKT", all.length > 3 && all[0] == 77 && all[1] == 75 && all[2] == 84);
        return r;
    }

    // ---- 4. Print a page ----

    @PluginMethod
    public void printPage(PluginCall call) {
        String html = call.getString("html", "");
        String name = call.getString("name", "Maktuba");
        main.post(() -> {
            try {
                printView = new WebView(getActivity());
                printView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                        pm.print(name, view.createPrintDocumentAdapter(name),
                            new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
                        call.resolve(new JSObject().put("opened", true));
                    }
                });
                printView.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
            } catch (Exception e) {
                call.reject("Print: " + e);
            }
        });
    }
}
