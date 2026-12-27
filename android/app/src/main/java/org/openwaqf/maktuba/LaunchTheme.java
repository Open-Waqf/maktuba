package org.openwaqf.maktuba;

import android.app.UiModeManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.appcompat.app.AppCompatDelegate;

/**
 * Makes Android's launch screen use the theme chosen in the app. Android draws that screen
 * before the app runs, in the phone's theme: without this, a dark app on a light phone opens
 * with a bright flash.
 */
final class LaunchTheme {

    private static final String PREFS = "look";
    private static final String KEY = "theme";

    enum Look { SYSTEM, LIGHT, DARK }

    private LaunchTheme() {}

    /** The themes of src/lib/theme.ts. Anything else follows the phone. */
    static Look look(String theme) {
        if ("light".equals(theme)) return Look.LIGHT;
        if ("dark".equals(theme)) return Look.DARK;
        return Look.SYSTEM;
    }

    /** Keeps the theme for the next start and uses it now. Does nothing when it did not change. */
    static void remember(Context context, String theme) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (look(theme) == look(prefs.getString(KEY, null))) return;
        prefs.edit().putString(KEY, theme).apply();
        apply(context);
    }

    static void apply(Context context) {
        Look look = look(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // Android keeps this for the next start, launch screen included. AUTO = follow the phone.
            UiModeManager manager = context.getSystemService(UiModeManager.class);
            if (manager == null) return;
            manager.setApplicationNightMode(look == Look.DARK ? UiModeManager.MODE_NIGHT_YES
                : look == Look.LIGHT ? UiModeManager.MODE_NIGHT_NO : UiModeManager.MODE_NIGHT_AUTO);
        } else {
            // Before Android 12 only the window behind the page can follow, not the launch screen.
            AppCompatDelegate.setDefaultNightMode(look == Look.DARK ? AppCompatDelegate.MODE_NIGHT_YES
                : look == Look.LIGHT ? AppCompatDelegate.MODE_NIGHT_NO : AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM);
        }
    }
}
