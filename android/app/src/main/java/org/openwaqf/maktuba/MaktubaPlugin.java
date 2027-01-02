package org.openwaqf.maktuba;

import android.app.KeyguardManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;
import android.print.PrintAttributes;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.print.PrintJob;
import android.print.PrintJobInfo;
import android.print.PrintManager;
import android.view.WindowManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.FileProvider;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.UnrecoverableKeyException;
import java.util.Arrays;
import java.util.Currency;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.SecretKey;

/** What the app needs from Android and Capacitor does not offer. Called from src/app/native.ts. */
@CapacitorPlugin(name = "Maktuba")
public class MaktubaPlugin extends Plugin {

    private static final long LOOK_AGAIN_MS = 300;
    private static final long SECOND_TRY_MS = 2000;
    private final Handler main = new Handler(Looper.getMainLooper());
    /** Writing into the chosen folder can take seconds: never on the thread that draws. */
    private final ExecutorService copying = Executors.newSingleThreadExecutor();
    /** The page being printed. Android reads it until the job is over, so it must stay alive. */
    private WebView printed;

    /**
     * Shows the number in the phone's own dialler. It never calls: that is the owner's tap.
     * A plain "tel:" link would let any calling app take it.
     */
    @PluginMethod
    public void dial(PluginCall call) {
        String number = call.getString("number", "");
        if (!isNumber(number)) {
            call.reject("Not a phone number");
            return;
        }
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + number)));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No dialler on this device");
        }
    }

    /** Digits, with one + in front at most. No * or #: those give orders to the network. */
    static boolean isNumber(String text) {
        return text != null && text.matches("\\+?[0-9]+");
    }

    /** Opens Android's share menu. The owner chooses the app and the person there, or nothing. */
    @PluginMethod
    public void share(PluginCall call) {
        Intent send = new Intent(Intent.ACTION_SEND)
            .setType("text/plain")
            .putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
        try {
            getActivity().startActivity(Intent.createChooser(send, null));
            call.resolve();
        } catch (RuntimeException e) { // Too long for Android, for example.
            call.reject("The share menu did not open");
        }
    }

    /** Copies a text, marked as private: Android 13 and newer then do not show it on the screen. */
    @PluginMethod
    public void copy(PluginCall call) {
        ClipData clip = ClipData.newPlainText("", call.getString("text", ""));
        PersistableBundle extras = new PersistableBundle();
        extras.putBoolean("android.content.extra.IS_SENSITIVE", true);
        clip.getDescription().setExtras(extras);
        try {
            getContext().getSystemService(ClipboardManager.class).setPrimaryClip(clip);
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("The text was not copied");
        }
    }

    /**
     * Opens Android's print screen with this page (paper, or "Save as PDF"). Answers when the job is
     * over: "done" is true only when Android says it was printed or saved. A printer may take long, so
     * the answer can come late, or never if the app is closed first.
     */
    @PluginMethod
    public void print(PluginCall call) {
        String html = call.getString("html", "");
        String name = call.getString("name", "Maktuba");
        main.post(() -> {
            try {
                WebView page = new WebView(getActivity());
                page.setWebViewClient(new WebViewClient() {
                    private boolean started;

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        if (started) return;
                        started = true;
                        open(call, view, name);
                    }
                });
                printed = page;
                page.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
            } catch (RuntimeException e) { // No WebView at this moment: it is being updated.
                call.reject("The print screen did not open");
            }
        });
    }

    private void open(PluginCall call, WebView page, String name) {
        PrintJob job = null;
        try {
            job = getActivity().getSystemService(PrintManager.class).print(
                name,
                page.createPrintDocumentAdapter(name),
                new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build()
            );
        } catch (RuntimeException e) {
            // Below: no job.
        }
        if (job == null) {
            call.reject("The print screen did not open");
            return;
        }
        follow(call, page, job);
    }

    private void follow(PluginCall call, WebView page, PrintJob job) {
        int state = job.getInfo().getState();
        if (isOver(state)) {
            if (printed == page) printed = null;
            call.resolve(new JSObject().put("done", state == PrintJobInfo.STATE_COMPLETED));
        } else {
            main.postDelayed(() -> follow(call, page, job), LOOK_AGAIN_MS);
        }
    }

    static boolean isOver(int state) {
        return (
            state == PrintJobInfo.STATE_COMPLETED ||
            state == PrintJobInfo.STATE_CANCELED ||
            state == PrintJobInfo.STATE_FAILED
        );
    }

    /** The only folder Android's backup takes (res/xml): the encrypted record, nothing else. */
    private File records() {
        return new File(getContext().getFilesDir(), "record");
    }

    /** What only this phone knows. Outside the folder above, so it never leaves the phone. */
    private File local() {
        return new File(getContext().getFilesDir(), "local.json");
    }

    /** A record's file name, and nothing that could point outside the folder. */
    static boolean isRecordName(String name) {
        return name != null && name.matches("[0-9a-f-]{36}\\.mkt");
    }

    /**
     * What is on the disk: this phone's own file, the names of the records, and the content of the
     * record named, or of the only one there is.
     */
    @PluginMethod
    public synchronized void recordOpen(PluginCall call) {
        try {
            String[] names = records().list((dir, n) -> isRecordName(n));
            if (names == null) {
                // No folder yet: nothing was ever written. A folder that cannot be listed is not "no
                // record": saying so would let the next save write over the record that is there.
                if (records().exists()) throw new IOException("The record folder cannot be listed");
                names = new String[0];
            }
            Arrays.sort(names);
            String wanted = call.getString("name", names.length == 1 ? names[0] : null);
            byte[] local = SafeFile.read(local());
            byte[] data = isRecordName(wanted) ? SafeFile.read(new File(records(), wanted)) : null;
            JSObject answer = new JSObject();
            answer.put("local", local == null ? JSObject.NULL : new String(local, StandardCharsets.UTF_8));
            answer.put("files", new JSArray(Arrays.asList(names)));
            answer.put("data", data == null ? JSObject.NULL : Base64.encodeToString(data, Base64.NO_WRAP));
            call.resolve(answer);
        } catch (IOException | RuntimeException e) {
            call.reject("The record could not be read");
        }
    }

    /**
     * Moves a record file that cannot be read out of the way, so that a whole copy of the same record
     * can take its place. The file is kept, under another name, in the same folder.
     */
    @PluginMethod
    public synchronized void recordAside(PluginCall call) {
        String name = call.getString("name");
        if (!isRecordName(name)) {
            call.reject("Not a record");
            return;
        }
        try {
            SafeFile.aside(new File(records(), name));
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.reject("The record was not moved");
        }
    }

    /** Puts a new record file in place of the old one. Answers only when it is on the disk. */
    @PluginMethod
    public synchronized void recordWrite(PluginCall call) {
        String name = call.getString("name");
        String data = call.getString("data");
        if (!isRecordName(name) || data == null) {
            call.reject("Not a record");
            return;
        }
        try {
            SafeFile.grow(new File(records(), name), Base64.decode(data, Base64.NO_WRAP));
            // The copy outside the phone is owed from this moment, also if the app is killed right now.
            CopyJob.owed(getContext(), name, Boolean.TRUE.equals(call.getBoolean("restored", false)));
            call.resolve();
        } catch (IOException | RuntimeException e) { // No room left, for example. The old file is untouched.
            call.reject("The record was not written");
        }
    }

    @PluginMethod
    public synchronized void localWrite(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            call.reject("Nothing to write");
            return;
        }
        try {
            SafeFile.write(local(), text.getBytes(StandardCharsets.UTF_8));
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.reject("Not written");
        }
    }

    /** Whether the phone has a screen lock. Without one, nothing on the phone can protect the key. */
    @PluginMethod
    public void keyState(PluginCall call) {
        KeyguardManager guard = getContext().getSystemService(KeyguardManager.class);
        call.resolve(new JSObject().put("secure", guard != null && guard.isDeviceSecure()));
    }

    private interface Passed {
        /** Runs after the fingerprint or the screen lock passed. The cipher is the one to use. */
        void run(Cipher cipher) throws GeneralSecurityException, IOException;
    }

    /**
     * Shows the phone's own prompt, then runs `then`. On Android 11 and newer the prompt unlocks this
     * one use of the key; before, the key works for a few seconds after it.
     */
    private void prompt(PluginCall call, Cipher cipher, Passed then) {
        String title = call.getString("title", "Maktuba");
        main.post(() -> {
            try {
                BiometricPrompt.AuthenticationCallback answer = new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                        BiometricPrompt.CryptoObject used = result.getCryptoObject();
                        try {
                            then.run(used != null && used.getCipher() != null ? used.getCipher() : cipher);
                        } catch (GeneralSecurityException | IOException | RuntimeException e) {
                            call.reject("The key could not be used", isLost(e) ? KeyVault.LOST : KeyVault.FAILED);
                        }
                    }

                    @Override
                    public void onAuthenticationError(int code, CharSequence message) {
                        call.reject("Not opened", KeyVault.ended(code));
                    }
                };
                BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                    .setTitle(title)
                    .setAllowedAuthenticators(KeyVault.accepted(Build.VERSION.SDK_INT))
                    .build();
                BiometricPrompt asking = new BiometricPrompt(
                    (FragmentActivity) getActivity(),
                    ContextCompat.getMainExecutor(getContext()),
                    answer
                );
                if (cipher != null) asking.authenticate(info, new BiometricPrompt.CryptoObject(cipher));
                else asking.authenticate(info);
            } catch (RuntimeException e) {
                call.reject("The prompt did not open", KeyVault.FAILED);
            }
        });
    }

    /** The phone's key was destroyed (the screen lock was removed), or is not the one that locked this. */
    private static boolean isLost(Exception e) {
        return (
            e instanceof KeyPermanentlyInvalidatedException ||
            e instanceof UnrecoverableKeyException ||
            e instanceof AEADBadTagException
        );
    }

    /**
     * Locks the owner's key with a new key of the phone's secure hardware. Gives back what to keep:
     * the locked key and its nonce. They are useless without the fingerprint or the screen lock.
     * "failed" when the phone cannot do it: the app then opens as on a phone that cannot protect the key.
     */
    @PluginMethod
    public void keyLock(PluginCall call) {
        byte[] secret = Base64.decode(call.getString("secret", ""), Base64.NO_WRAP);
        try {
            SecretKey key = KeyVault.make();
            boolean perUse = KeyVault.perUse(Build.VERSION.SDK_INT);
            prompt(call, perUse ? KeyVault.toLock(key) : null, (given) -> {
                Cipher cipher = given != null ? given : KeyVault.toLock(key);
                JSObject kept = new JSObject();
                kept.put("data", Base64.encodeToString(cipher.doFinal(secret), Base64.NO_WRAP));
                kept.put("iv", Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP));
                call.resolve(kept);
            });
        } catch (GeneralSecurityException | IOException | RuntimeException e) {
            call.reject("The key could not be locked", KeyVault.FAILED);
        }
    }

    /** Gives the owner's key back after the fingerprint or the screen lock. "lost" when the phone cannot any more. */
    @PluginMethod
    public void keyOpen(PluginCall call) {
        try {
            byte[] data = Base64.decode(call.getString("data", ""), Base64.NO_WRAP);
            byte[] iv = Base64.decode(call.getString("iv", ""), Base64.NO_WRAP);
            SecretKey key = KeyVault.find();
            if (key == null) {
                call.reject("The phone no longer has the key", KeyVault.LOST);
                return;
            }
            boolean perUse = KeyVault.perUse(Build.VERSION.SDK_INT);
            prompt(call, perUse ? KeyVault.toOpen(key, iv) : null, (given) -> {
                Cipher cipher = given != null ? given : KeyVault.toOpen(key, iv);
                String secret = Base64.encodeToString(cipher.doFinal(data), Base64.NO_WRAP);
                call.resolve(new JSObject().put("secret", secret));
            });
        } catch (GeneralSecurityException | IOException | RuntimeException e) {
            call.reject("The key could not be opened", isLost(e) ? KeyVault.LOST : KeyVault.FAILED);
        }
    }

    /** The one file the camera app may write. In the cache, so it is in no backup and no gallery. */
    private File photo() {
        return new File(new File(getContext().getCacheDir(), "photo"), "key.jpg");
    }

    /**
     * Opens the phone's camera app for one photo of the printed key, reads the QR code in it and deletes
     * the photo. The app has no camera permission: the camera app takes the picture. Rejects with
     * "failed" when no camera app answers, "cancelled" when no photo was taken, "none" when the photo
     * shows no code.
     */
    @PluginMethod
    public void keyPhoto(PluginCall call) {
        try {
            File file = photo();
            file.getParentFile().mkdirs();
            // A photo left by a run that Android stopped half way.
            file.delete();
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".photo", file);
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT, uri);
            intent.setClipData(ClipData.newRawUri("", uri));
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(call, intent, "photoTaken");
        } catch (ActivityNotFoundException | IllegalArgumentException | SecurityException e) {
            call.reject("No camera app answered", KeyVault.FAILED);
        }
    }

    /** A photo of the key left by a run that Android stopped while the camera was open. */
    @Override
    public void load() {
        photo().delete();
    }

    @ActivityCallback
    private void photoTaken(PluginCall call, ActivityResult result) {
        File file = photo();
        if (call == null) {
            file.delete();
            return;
        }
        // Reading a photo takes a moment: not on the thread that draws.
        new Thread(() -> {
            try {
                String text = file.length() > 0 ? readPhoto(file) : null;
                if (text != null) call.resolve(new JSObject().put("text", text));
                else call.reject("No code in the photo", file.length() > 0 ? "none" : KeyVault.CANCELLED);
            } catch (RuntimeException | OutOfMemoryError e) {
                call.reject("The photo could not be read", "none");
            } finally {
                file.delete();
            }
        })
            .start();
    }

    /** The text of the QR code in the photo, read at a size that fits in memory, then smaller. */
    private static String readPhoto(File file) {
        BitmapFactory.Options size = new BitmapFactory.Options();
        size.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(file.getPath(), size);
        if (size.outWidth <= 0 || size.outHeight <= 0) return null;
        int sample = QrPhoto.sample(size.outWidth, size.outHeight);
        // A code that fills the picture reads better smaller: its squares are less blurred.
        for (int by : new int[] { sample, sample * 2, sample * 4 }) {
            try {
                String text = readAt(file, by);
                if (text != null) return text;
            } catch (OutOfMemoryError e) {
                // This phone has no room for the photo at this size: the next one is four times lighter.
            }
        }
        return null;
    }

    private static String readAt(File file, int by) {
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = by;
        Bitmap picture = BitmapFactory.decodeFile(file.getPath(), options);
        if (picture == null) return null;
        int width = picture.getWidth();
        int height = picture.getHeight();
        int[] pixels;
        try {
            pixels = new int[width * height];
            picture.getPixels(pixels, 0, width, 0, 0, width, height);
        } finally {
            picture.recycle();
        }
        return QrPhoto.read(pixels, width, height);
    }

    /** What the screens show about the copy outside the phone. See CopyJob for the meaning of each. */
    private static JSObject copyAnswer(SharedPreferences prefs) {
        JSObject answer = new JSObject();
        answer.put("folder", prefs.getString(CopyJob.TREE, null) != null);
        answer.put("asked", prefs.getBoolean(CopyJob.ASKED, false));
        answer.put("pending", prefs.getBoolean(CopyJob.PENDING, false));
        answer.put("problem", prefs.getString(CopyJob.PROBLEM, ""));
        answer.put("last", prefs.getLong(CopyJob.LAST, 0));
        answer.put("name", prefs.getString(CopyJob.NAME, ""));
        answer.put("note", prefs.getBoolean(CopyJob.NOTE, false));
        answer.put("moved", prefs.getBoolean(CopyJob.MOVED, false));
        return answer;
    }

    @PluginMethod
    public void copyState(PluginCall call) {
        call.resolve(copyAnswer(CopyJob.prefs(getContext())));
    }

    /** The owner said "Not now" to the folder, or was told about the other copy in it. */
    @PluginMethod
    public void copyMark(PluginCall call) {
        SharedPreferences.Editor edit = CopyJob.prefs(getContext()).edit();
        if (call.getBoolean("asked", false)) edit.putBoolean(CopyJob.ASKED, true);
        if (call.getBoolean("noted", false)) edit.putBoolean(CopyJob.NOTE, false);
        edit.commit();
        call.resolve(copyAnswer(CopyJob.prefs(getContext())));
    }

    /**
     * Opens Android's folder screen. The folder the owner chooses there is the only place outside its own
     * storage the app may write to, and it keeps that right until the app is removed. Rejects with
     * "cancelled" when no folder was chosen, "failed" when the phone has no such screen.
     */
    @PluginMethod
    public void copyFolder(PluginCall call) {
        try {
            Intent ask = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION |
                    Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
                    Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
            );
            startActivityForResult(call, ask, "folderChosen");
        } catch (RuntimeException e) {
            call.reject("No folder screen on this phone", KeyVault.FAILED);
        }
    }

    @ActivityCallback
    private void folderChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri tree = result.getData() == null ? null : result.getData().getData();
        if (tree == null) {
            call.reject("No folder was chosen", KeyVault.CANCELLED);
            return;
        }
        try {
            CopyJob.Tree.keep(getContext(), tree);
        } catch (RuntimeException e) {
            call.reject("The folder cannot be kept", KeyVault.FAILED);
            return;
        }
        // Asked once, here: the folder's app may be slow, and the name is only shown.
        String name = CopyJob.Tree.nameOf(getContext(), tree);
        synchronized (CopyJob.class) {
            SharedPreferences prefs = CopyJob.prefs(getContext());
            String old = prefs.getString(CopyJob.TREE, null);
            SharedPreferences.Editor edit = prefs.edit();
            if (old != null && !old.equals(tree.toString())) {
                CopyJob.Tree.letGo(getContext(), Uri.parse(old));
                // Another folder: no copy of ours is known there yet. The names written in the folders
                // before stay known (CopyJob.oursIn), for the day the owner comes back to one of them.
                edit.remove(CopyJob.FILE).remove(CopyJob.SIZE).remove(CopyJob.LAST);
                edit.remove(CopyJob.NOTE).remove(CopyJob.MOVED);
            }
            if (name == null || name.isEmpty()) edit.remove(CopyJob.NAME);
            else edit.putString(CopyJob.NAME, name);
            edit.putString(CopyJob.TREE, tree.toString()).putBoolean(CopyJob.ASKED, true).remove(CopyJob.PROBLEM).commit();
        }
        call.resolve(copyAnswer(CopyJob.prefs(getContext())));
    }

    /**
     * Writes the copy of this record into the chosen folder, now. A second try follows a failed one.
     * Always answers with the state: the screens tell the owner when the copy is not there.
     */
    @PluginMethod
    public void copyNow(PluginCall call) {
        String name = call.getString("name");
        if (!isRecordName(name)) {
            call.reject("Not a record");
            return;
        }
        CopyJob.prefs(getContext())
            .edit()
            .putString(CopyJob.RECORD, name)
            .putBoolean(CopyJob.PENDING, true)
            .putBoolean(CopyJob.RESTORED, call.getBoolean("restored", false))
            .commit();
        copying.execute(() -> {
            if (CopyJob.run(getContext(), true).equals(CopyJob.FAILED)) {
                try {
                    Thread.sleep(SECOND_TRY_MS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                CopyJob.run(getContext(), true);
            }
            call.resolve(copyAnswer(CopyJob.prefs(getContext())));
        });
    }

    /**
     * While the key is on the screen, no screenshot and no screen sharing. Below Android 13 the whole
     * app is already closed to them (MainActivity).
     */
    @PluginMethod
    public void shield(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        getActivity().runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            }
            call.resolve();
        });
    }

    /** Looks into the folder: does another phone continue this record? Answers with the state. */
    @PluginMethod
    public void copyLook(PluginCall call) {
        copying.execute(() -> {
            CopyJob.look(getContext(), Boolean.TRUE.equals(call.getBoolean("restored", false)));
            call.resolve(copyAnswer(CopyJob.prefs(getContext())));
        });
    }

    /** A record is far smaller than this. A bigger file is not read into memory. */
    private static final int PICK_LIMIT = 32 * 1024 * 1024;

    /**
     * Opens Android's file screen for the owner to choose a copy of a record, and gives its content.
     * Nothing is written. Rejects with "cancelled" when no file was chosen, "failed" when it cannot be read.
     */
    @PluginMethod
    public void recordPick(PluginCall call) {
        try {
            Intent ask = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            startActivityForResult(call, ask, "recordPicked");
        } catch (RuntimeException e) {
            call.reject("No file screen on this phone", KeyVault.FAILED);
        }
    }

    @ActivityCallback
    private void recordPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri file = result.getData() == null ? null : result.getData().getData();
        if (file == null) {
            call.reject("No file was chosen", KeyVault.CANCELLED);
            return;
        }
        copying.execute(() -> {
            try (InputStream in = getContext().getContentResolver().openInputStream(file)) {
                if (in == null) throw new IOException("Not opened");
                ByteArrayOutputStream all = new ByteArrayOutputStream();
                byte[] part = new byte[64 * 1024];
                for (int n = in.read(part); n >= 0; n = in.read(part)) {
                    all.write(part, 0, n);
                    if (all.size() > PICK_LIMIT) throw new IOException("Too big");
                }
                call.resolve(new JSObject().put("data", Base64.encodeToString(all.toByteArray(), Base64.NO_WRAP)));
            } catch (IOException | RuntimeException | OutOfMemoryError e) {
                call.reject("The file could not be read", KeyVault.FAILED);
            }
        });
    }

    /** What is to be written once the owner has chosen a place. Only in memory: it is readable. */
    private byte[] toSave;

    /**
     * Opens Android's file screen for the owner to choose where a file goes, then writes it there. The
     * app keeps no copy. Rejects with "cancelled" when no place was chosen, "failed" when it was not
     * written; what was begun is then deleted.
     */
    @PluginMethod
    public void fileSave(PluginCall call) {
        try {
            toSave = Base64.decode(call.getString("data", ""), Base64.NO_WRAP);
            // Android keeps a waiting call when it closes the app, and this content must not be kept.
            call.getData().remove("data");
            Intent ask = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(call.getString("type", "application/octet-stream"))
                .putExtra(Intent.EXTRA_TITLE, call.getString("name", "Maktuba"));
            startActivityForResult(call, ask, "filePlaced");
        } catch (RuntimeException e) {
            toSave = null;
            call.reject("No file screen on this phone", KeyVault.FAILED);
        }
    }

    @ActivityCallback
    private void filePlaced(PluginCall call, ActivityResult result) {
        byte[] bytes = toSave;
        toSave = null;
        Uri file = result.getData() == null ? null : result.getData().getData();
        if (file == null) {
            if (call != null) call.reject("No place was chosen", KeyVault.CANCELLED);
            return;
        }
        copying.execute(() -> {
            boolean written = false;
            // Nothing to write: Android closed the app while the file screen was open.
            if (bytes != null) {
                try (OutputStream out = getContext().getContentResolver().openOutputStream(file)) {
                    if (out == null) throw new IOException("Not opened");
                    out.write(bytes);
                    out.flush();
                    written = true;
                } catch (IOException | RuntimeException e) {
                    written = false;
                }
            }
            if (!written) {
                try {
                    DocumentsContract.deleteDocument(getContext().getContentResolver(), file);
                } catch (IOException | RuntimeException e) {
                    // The place does not let the app delete. The owner is told the file was not saved.
                }
            }
            if (call == null) return;
            if (written) call.resolve();
            else call.reject("The file was not written", KeyVault.FAILED);
        });
    }

    /**
     * Opens Android's share menu with the encrypted record file, for the owner to put it somewhere by
     * hand when the copy cannot be written. The file is lent from the cache; the record itself is never lent.
     */
    @PluginMethod
    public synchronized void recordSend(PluginCall call) {
        String name = call.getString("name");
        try {
            byte[] bytes = isRecordName(name) ? SafeFile.read(new File(records(), name)) : null;
            if (bytes == null) {
                call.reject("No record to send");
                return;
            }
            File folder = new File(getContext().getCacheDir(), "send");
            File[] before = folder.listFiles();
            if (before != null) for (File file : before) file.delete();
            File lent = new File(folder, "maktuba-" + name);
            SafeFile.write(lent, bytes);
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".photo", lent);
            Intent send = new Intent(Intent.ACTION_SEND)
                .setType("application/octet-stream")
                .putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            send.setClipData(ClipData.newRawUri("", uri));
            getActivity().startActivity(Intent.createChooser(send, null));
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.reject("The share menu did not open");
        }
    }

    @PluginMethod
    public void setTheme(PluginCall call) {
        String theme = call.getString("theme", "system");
        getActivity().runOnUiThread(() -> {
            LaunchTheme.remember(getActivity(), theme);
            call.resolve();
        });
    }

    /** The currency of the phone's country ("" when unknown). */
    @PluginMethod
    public void about(PluginCall call) {
        JSObject answer = new JSObject();
        answer.put("currency", currencyOf(Locale.getDefault()));
        call.resolve(answer);
    }

    static String currencyOf(Locale locale) {
        try {
            Currency currency = Currency.getInstance(locale);
            return currency == null ? "" : currency.getCurrencyCode();
        } catch (IllegalArgumentException | NullPointerException e) {
            return ""; // A language without a country, such as "ar".
        }
    }
}
