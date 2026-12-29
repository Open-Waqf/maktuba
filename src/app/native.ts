// native.ts: the Android app's own behaviour. In a browser (tests, `npm run dev`) none of this runs.
import {App} from '@capacitor/app';
import {Capacitor, registerPlugin, SystemBars, SystemBarsStyle} from '@capacitor/core';
import type {Theme} from '../lib/theme';

/** What is on the disk: this phone's own file, the names of the records, and one record in base64. */
export interface Found {
    readonly local: string | null;
    readonly files: readonly string[];
    readonly data: string | null;
}

/** The Android side: MaktubaPlugin.java. */
interface MaktubaPlugin {
    setTheme(options: {theme: Theme}): Promise<void>;
    dial(options: {number: string}): Promise<void>;
    share(options: {text: string}): Promise<void>;
    copy(options: {text: string}): Promise<void>;
    print(options: {html: string; name: string}): Promise<{done: boolean}>;
    recordOpen(options: {name?: string}): Promise<Found>;
    recordWrite(options: {name: string; data: string}): Promise<void>;
    localWrite(options: {text: string}): Promise<void>;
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

const worked = (doing: Promise<unknown>): Promise<boolean> =>
    doing.then(
        () => true,
        () => false,
    );

/**
 * Opens the phone's own share menu with this text. The owner chooses the app and the person there:
 * Maktuba sends nothing. False when the menu could not open.
 */
export async function shareText(text: string): Promise<boolean> {
    if (isNative()) return worked(Maktuba.share({text}));
    if (!navigator.share) return false;
    // Closing the browser's menu is not a failure.
    return navigator.share({text}).then(
        () => true,
        (e: unknown) => e instanceof DOMException && e.name === 'AbortError',
    );
}

/** Puts the text on the clipboard. False when it could not. */
export async function copyText(text: string): Promise<boolean> {
    if (isNative()) return worked(Maktuba.copy({text}));
    return navigator.clipboard ? worked(navigator.clipboard.writeText(text)) : false;
}

/**
 * Opens the phone's own print screen, for paper or "Save as PDF". Answers when that is over, which can
 * be long after for a printer: "done" only when Android says the page was printed or saved.
 */
export async function printPage(html: string, name: string): Promise<'done' | 'stopped' | 'failed'> {
    if (!isNative()) return 'failed';
    return Maktuba.print({html, name}).then(
        ({done}) => (done ? 'done' : 'stopped'),
        () => 'failed',
    );
}

const BROWSER = {local: 'maktuba.local', record: 'maktuba.record'};

/**
 * Where the record file is. On Android, the app's own folder: a new file is written whole, forced to
 * the disk, then put in place of the old one. In a browser (tests, `npm run dev`), the same encrypted
 * file sits in localStorage.
 */
export const disk = {
    /** Gives the data of the only record there is, or of the one named. */
    async open(name?: string): Promise<Found> {
        if (isNative()) return Maktuba.recordOpen(name ? {name} : {});
        const record = JSON.parse(localStorage.getItem(BROWSER.record) ?? 'null') as {
            name: string;
            data: string;
        } | null;
        return {
            local: localStorage.getItem(BROWSER.local),
            files: record ? [record.name] : [],
            data: record?.data ?? null,
        };
    },
    async writeRecord(name: string, data: string): Promise<void> {
        if (isNative()) await Maktuba.recordWrite({name, data});
        else localStorage.setItem(BROWSER.record, JSON.stringify({name, data}));
    },
    async writeLocal(text: string): Promise<void> {
        if (isNative()) await Maktuba.localWrite({text});
        else localStorage.setItem(BROWSER.local, text);
    },
};

type About = {testBuild: boolean; currency: string | null};
let asked: Promise<About> | null = null;

/** What the app must know about the phone and itself. In a browser: a test build, no currency. */
export function about(): Promise<About> {
    if (!isNative()) return Promise.resolve({testBuild: true, currency: null});
    asked ??= Maktuba.about().catch(() => ({testBuild: false, currency: null}));
    return asked;
}
