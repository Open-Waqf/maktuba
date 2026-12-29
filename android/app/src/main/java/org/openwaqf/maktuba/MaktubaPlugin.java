package org.openwaqf.maktuba;

import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;
import android.print.PrintAttributes;
import android.print.PrintJob;
import android.print.PrintJobInfo;
import android.print.PrintManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Currency;
import java.util.Locale;

/** What the app needs from Android and Capacitor does not offer. Called from src/app/native.ts. */
@CapacitorPlugin(name = "Maktuba")
public class MaktubaPlugin extends Plugin {

    private static final long LOOK_AGAIN_MS = 300;
    private final Handler main = new Handler(Looper.getMainLooper());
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
            if (names == null) names = new String[0];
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
            SafeFile.write(new File(records(), name), Base64.decode(data, Base64.NO_WRAP));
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

    @PluginMethod
    public void setTheme(PluginCall call) {
        String theme = call.getString("theme", "system");
        getActivity().runOnUiThread(() -> {
            LaunchTheme.remember(getActivity(), theme);
            call.resolve();
        });
    }

    /** Whether this is Maktuba Dev, and the currency of the phone's country ("" when unknown). */
    @PluginMethod
    public void about(PluginCall call) {
        boolean testBuild = (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        JSObject answer = new JSObject();
        answer.put("testBuild", testBuild);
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
