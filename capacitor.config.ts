import type {CapacitorConfig} from '@capacitor/cli';

const config: CapacitorConfig = {
    appId: 'org.openwaqf.maktuba',
    appName: 'Maktuba',
    webDir: 'dist',
    // Test builds would write every call to Android into the phone's log, later the key too.
    loggingBehavior: 'none',
    server: {
        androidScheme: 'https',
        // Shown instead of a blank screen when the phone's WebView is older than the app needs.
        errorPath: 'webview-too-old.html',
    },
    android: {
        // The built code needs Chrome 111 or newer (Vite's default target). Any phone from
        // Android 8 on gets a newer WebView through the Play Store.
        minWebViewVersion: 111,
    },
    plugins: {
        // The app sets the system bar icons to match its theme (src/app/native.ts).
        // Until then, follow the phone.
        SystemBars: {
            style: 'DEFAULT',
            // Same value as in index.html. Without it the first screen is drawn between the bars,
            // then jumps.
            initialViewportFitValueHint: 'cover',
        },
    },
};

export default config;
