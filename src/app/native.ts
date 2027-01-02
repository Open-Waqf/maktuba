// native.ts: the Android app's own behaviour. In a browser (tests, `npm run dev`) none of this runs.
import {App} from '@capacitor/app';
import {Capacitor, registerPlugin, SystemBars, SystemBarsStyle} from '@capacitor/core';
import {toDay} from '../lib/day';
import type {Theme} from '../lib/theme';

/** What is on the disk: this phone's own file, the names of the records, and one record in base64. */
export interface Found {
    readonly local: string | null;
    readonly files: readonly string[];
    readonly data: string | null;
}

/** The owner's key, locked by the phone's secure hardware. Useless without the fingerprint or the screen lock. */
export interface Locked {
    readonly data: string;
    readonly iv: string;
}

/** The copy outside the phone, as Android tells it (CopyJob.java). */
interface CopyAnswer {
    folder: boolean;
    asked: boolean;
    pending: boolean;
    problem: string;
    last: number;
    name?: string;
    note: boolean;
    moved: boolean;
}

/** What the screens show about the copy of the record outside the phone. */
export interface CopyState {
    /** A folder was chosen. */
    readonly folder: boolean;
    /** The owner answered the question about the folder, with a folder or with "Not now". */
    readonly asked: boolean;
    /** A change is not in the folder yet. */
    readonly pending: boolean;
    /** The last try did not work: the folder refused, or the folder is no longer there. */
    readonly problem: 'failed' | 'gone' | null;
    /** The day of the last copy written. */
    readonly last: string | null;
    /** The moment of the last copy written. */
    readonly at: string | null;
    /** The name of the folder, when its app gave one. */
    readonly name: string | null;
    /** The folder holds another copy, left as it is, and the owner has not been told yet. */
    readonly note: boolean;
    /** Another phone continues this record: this one only shows it. */
    readonly moved: boolean;
}

/** The Android side: MaktubaPlugin.java. */
interface MaktubaPlugin {
    setTheme(options: {theme: Theme}): Promise<void>;
    dial(options: {number: string}): Promise<void>;
    share(options: {text: string}): Promise<void>;
    copy(options: {text: string}): Promise<void>;
    print(options: {html: string; name: string}): Promise<{done: boolean}>;
    recordOpen(options: {name?: string}): Promise<Found>;
    recordWrite(options: {name: string; data: string; restored: boolean}): Promise<void>;
    recordAside(options: {name: string}): Promise<void>;
    localWrite(options: {text: string}): Promise<void>;
    keyState(): Promise<{secure: boolean}>;
    keyLock(options: {secret: string; title: string}): Promise<Locked>;
    keyOpen(options: Locked & {title: string}): Promise<{secret: string}>;
    keyPhoto(): Promise<{text: string}>;
    copyState(): Promise<Partial<CopyAnswer>>;
    copyMark(options: {asked?: boolean; noted?: boolean}): Promise<Partial<CopyAnswer>>;
    copyFolder(): Promise<Partial<CopyAnswer>>;
    copyNow(options: {name: string; restored: boolean}): Promise<Partial<CopyAnswer>>;
    shield(options: {on: boolean}): Promise<void>;
    copyLook(options: {restored: boolean}): Promise<Partial<CopyAnswer>>;
    recordPick(): Promise<{data: string}>;
    recordSend(options: {name: string}): Promise<void>;
    fileSave(options: {name: string; type: string; data: string}): Promise<void>;
    about(): Promise<{currency: string}>;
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
    sentOut = true;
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
    sentOut = true;
    return Maktuba.print({html, name}).then(
        ({done}) => (done ? 'done' : 'stopped'),
        () => 'failed',
    );
}

/** The app itself sent the owner to another screen (print, share), who is still there or just back. */
let sentOut = false;

/**
 * Tells when the owner comes back to the app, and when the app was left for `ms` or longer. Time spent
 * in the print or share screen that the app opened does not count: the owner is still at work.
 */
export function onAway(ms: number, tooLong: () => void, back: () => void): void {
    if (!isNative()) return;
    let leftAt = 0;
    let timer = 0;
    const check = () => {
        if (!leftAt || sentOut || Date.now() - leftAt < ms) return;
        leftAt = 0;
        tooLong();
    };
    // A tap in the app: the owner did not leave through that screen after all.
    window.addEventListener('pointerdown', () => (sentOut = false), {capture: true, passive: true});
    void App.addListener('appStateChange', ({isActive}) => {
        clearTimeout(timer);
        if (!isActive) {
            leftAt = Date.now();
            // Covered while still away, when Android lets the timer run: nothing to see on return.
            timer = window.setTimeout(check, ms);
            return;
        }
        check();
        leftAt = 0;
        sentOut = false;
        back();
    });
}

/**
 * The phone's secure hardware. It keeps a key of its own that works only after the fingerprint or the
 * screen lock, and locks the owner's key with it. In a browser there is none: the key stays as it is.
 */
export const vault = {
    /** Whether the phone has a screen lock. Without one, nothing on the phone can protect the key. */
    async secure(): Promise<boolean> {
        if (!isNative()) return false;
        return Maktuba.keyState().then(
            ({secure}) => secure === true,
            () => false,
        );
    },
    /** Shows the phone's prompt, then gives the key locked. "failed": the phone could not, whatever the owner did. */
    async lock(secret: string, title: string): Promise<Locked | 'cancelled' | 'failed'> {
        return Maktuba.keyLock({secret, title}).then(
            ({data, iv}) => (data && iv ? {data, iv} : 'failed'),
            (e: unknown) => ((e as {code?: string} | null)?.code === 'failed' ? 'failed' : 'cancelled'),
        );
    },
    /** Shows the phone's prompt, then gives the key. "lost": the phone can never open it again. */
    async open({data, iv}: Locked, title: string): Promise<{secret: string} | 'cancelled' | 'lost'> {
        return Maktuba.keyOpen({data, iv, title}).then(
            ({secret}) => (secret ? {secret} : 'cancelled'),
            (e: unknown) => ((e as {code?: string} | null)?.code === 'lost' ? 'lost' : 'cancelled'),
        );
    },
};

/**
 * Opens the phone's camera app for one photo of the printed key, and gives the text of the QR code in
 * it. The photo is deleted as soon as it is read. "none": no code in the photo. "stopped": no photo
 * was taken. "failed": no camera app answered.
 */
export async function photoOfKey(): Promise<{text: string} | 'none' | 'stopped' | 'failed'> {
    if (!isNative()) return 'failed';
    sentOut = true;
    return Maktuba.keyPhoto().then(
        ({text}) => (text ? {text} : 'none'),
        (e: unknown) => {
            const code = (e as {code?: string} | null)?.code;
            return code === 'none' ? 'none' : code === 'cancelled' ? 'stopped' : 'failed';
        },
    );
}

/** In a browser there is no folder to choose, and nothing to say about it. */
const NO_COPY = null;

const copyOf = (got: Partial<CopyAnswer>): CopyState => ({
    folder: got.folder === true,
    asked: got.asked === true,
    pending: got.pending === true,
    problem: got.problem === 'failed' || got.problem === 'gone' ? got.problem : null,
    last: got.last ? toDay(new Date(got.last)) : null,
    at: got.last ? new Date(got.last).toISOString() : null,
    name: got.name || null,
    note: got.note === true,
    moved: got.moved === true,
});

/**
 * The copy of the record in a folder the owner chose once, for example in Google Drive. Android writes
 * the encrypted file there as it is. The app of the folder sends it on: Maktuba has no internet access.
 */
export const copies = {
    async state(): Promise<CopyState | null> {
        if (!isNative()) return NO_COPY;
        return Maktuba.copyState().then(copyOf, () => NO_COPY);
    },
    /** Opens Android's folder screen. "stopped": no folder was chosen. "failed": the phone has no such screen. */
    async choose(): Promise<CopyState | 'stopped' | 'failed'> {
        if (!isNative()) return 'failed';
        sentOut = true;
        return Maktuba.copyFolder().then(copyOf, (e: unknown) =>
            (e as {code?: string} | null)?.code === 'cancelled' ? 'stopped' : 'failed',
        );
    },
    /** The owner said "Not now", or read that the folder holds another copy. */
    async mark(what: {asked?: boolean; noted?: boolean}): Promise<CopyState | null> {
        if (!isNative()) return NO_COPY;
        return Maktuba.copyMark(what).then(copyOf, () => NO_COPY);
    },
    /**
     * Writes the copy of this record file now. Answers when it is over, with what to show. `restored`:
     * the record came from a copy, so the copies already in the folder are the ones it came from.
     */
    async now(name: string, restored: boolean): Promise<CopyState | null> {
        if (!isNative()) return NO_COPY;
        return Maktuba.copyNow({name, restored}).then(copyOf, () => copies.state());
    },
    /** Looks into the folder: does another phone continue this record? */
    async look(restored: boolean): Promise<CopyState | null> {
        if (!isNative()) return NO_COPY;
        return Maktuba.copyLook({restored}).then(copyOf, () => copies.state());
    },
    /** Opens the share menu with the encrypted record file. False when it could not. */
    async send(name: string): Promise<boolean> {
        if (!isNative()) return false;
        sentOut = true;
        return worked(Maktuba.recordSend({name}));
    },
};

/**
 * While the key is on the screen, Android may not take a picture of it: no screenshot, no screen
 * sharing. (The picture in the list of recent apps is hidden at all times.)
 */
export function shield(on: boolean): void {
    if (isNative()) void Maktuba.shield({on}).catch(() => {});
}

/**
 * Opens Android's file screen for the owner to choose a copy of a record, and gives its content in
 * base64. "stopped": no file was chosen. "failed": it could not be read.
 */
export async function pickRecord(): Promise<{data: string} | 'stopped' | 'failed'> {
    if (!isNative()) return 'failed';
    sentOut = true;
    return Maktuba.recordPick().then(
        ({data}) => (data ? {data} : 'failed'),
        (e: unknown) => ((e as {code?: string} | null)?.code === 'cancelled' ? 'stopped' : 'failed'),
    );
}

/**
 * Opens Android's file screen for the owner to choose where a file goes, and writes it there. The app
 * keeps no copy. "stopped": no place was chosen. "failed": it could not be written.
 */
export async function saveFile(file: {
    name: string;
    type: string;
    data: string;
}): Promise<'saved' | 'stopped' | 'failed'> {
    if (!isNative()) return 'failed';
    sentOut = true;
    return Maktuba.fileSave(file).then(
        () => 'saved',
        (e: unknown) => ((e as {code?: string} | null)?.code === 'cancelled' ? 'stopped' : 'failed'),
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
    /** `restored`: this record came from a copy, which Android must know before it looks into a folder. */
    async writeRecord(name: string, data: string, restored: boolean): Promise<void> {
        if (isNative()) await Maktuba.recordWrite({name, data, restored});
        else localStorage.setItem(BROWSER.record, JSON.stringify({name, data}));
    },
    /** Moves a record file that cannot be read out of the way. It is kept under another name. */
    async setAside(name: string): Promise<void> {
        if (isNative()) await Maktuba.recordAside({name});
        else {
            const there = localStorage.getItem(BROWSER.record);
            if (there) localStorage.setItem(`${BROWSER.record}.damaged`, there);
            localStorage.removeItem(BROWSER.record);
        }
    },
    async writeLocal(text: string): Promise<void> {
        if (isNative()) await Maktuba.localWrite({text});
        else localStorage.setItem(BROWSER.local, text);
    },
};

type About = {currency: string | null};
let asked: Promise<About> | null = null;

/** What the app must know about the phone. In a browser: no currency. */
export function about(): Promise<About> {
    if (!isNative()) return Promise.resolve({currency: null});
    asked ??= Maktuba.about().catch(() => ({currency: null}));
    return asked;
}
