package org.openwaqf.maktuba;

import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.os.PersistableBundle;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Currency;
import java.util.Locale;

/** What the app needs from Android and Capacitor does not offer. Called from src/app/native.ts. */
@CapacitorPlugin(name = "Maktuba")
public class MaktubaPlugin extends Plugin {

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
