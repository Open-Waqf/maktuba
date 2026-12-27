// native.ts: the Android app's own behaviour. In a browser (tests, `npm run dev`) none of this runs.
import {App} from '@capacitor/app';
import {Capacitor, registerPlugin, SystemBars, SystemBarsStyle} from '@capacitor/core';
import type {Theme} from '../lib/theme';

/** The Android side: MaktubaPlugin.java. */
interface MaktubaPlugin {
    setTheme(options: {theme: Theme}): Promise<void>;
    dial(options: {number: string}): Promise<void>;
    about(): Promise<{testBuild: boolean; currency: string}>;
}
const Maktuba = registerPlugin<MaktubaPlugin>('Maktuba');

export const isNative = (): boolean => Capacitor.isNativePlatform();

const BAR_ICONS: Record<Theme, SystemBarsStyle> = {
    system: SystemBarsStyle.Default,
    light: SystemBarsStyle.Light,
    dark: SystemBarsStyle.Dark,
};

/**
 * Tells Android which theme the app uses: the status bar icons stay visible, and the next
 * launch screen has the app's colour instead of the phone's.
 */
export function matchPhone(theme: Theme): void {
    if (!isNative()) return;
    // Only looks depend on these two, so a failure must never stop the app from opening.
    void SystemBars.setStyle({style: BAR_ICONS[theme]}).catch(() => {});
    void Maktuba.setTheme({theme}).catch(() => {});
}

/**
 * The Android Back button. `handled()` closes whatever is open and returns true; when
 * nothing was open the app goes to the background, like other apps.
 */
export function onBackButton(handled: () => boolean): void {
    if (!isNative()) return;
    void App.addListener('backButton', () => {
        if (!handled()) void App.minimizeApp();
    });
}

/**
 * Shows a number in the phone's own dialler, without calling. In a browser the link itself
 * does the work. A device without a dialler does nothing.
 */
export function dial(e: Event, number: string): void {
    if (!isNative()) return;
    e.preventDefault();
    void Maktuba.dial({number}).catch(() => {});
}

type About = {testBuild: boolean; currency: string | null};
let asked: Promise<About> | null = null;

/** What the app must know about the phone and itself. In a browser: a test build, no currency. */
export function about(): Promise<About> {
    if (!isNative()) return Promise.resolve({testBuild: true, currency: null});
    asked ??= Maktuba.about().catch(() => ({testBuild: false, currency: null}));
    return asked;
}
