// native-fake.ts: run the app in the browser tests as if it were the Android app.
//
// Capacitor talks to Android through a bridge that the Android app injects into the page
// (`window.androidBridge` and `window.Capacitor.nativePromise`). This file injects a fake
// bridge before the app loads, so:
//   - Capacitor.isNativePlatform() is true and getPlatform() is 'android',
//   - every plugin call is answered here and recorded,
//   - tests can fire Android events, such as the Back button.
// It tests the app's own Android logic. Real Android behaviour is checked on the phone.
import type {Page} from '@playwright/test';

export type NativeCall = {plugin: string; method: string; options: Record<string, unknown>};

// Every native method the app calls, per plugin. A method missing here would make Capacitor
// throw "not implemented", which a test would show at once.
const METHODS: Record<string, string[]> = {
    App: ['addListener', 'removeListener', 'minimizeApp'],
    SystemBars: ['setStyle'],
    Maktuba: [
        'setTheme',
        'about',
        'dial',
        'share',
        'copy',
        'print',
        'recordOpen',
        'recordWrite',
        'recordAside',
        'localWrite',
        'keyState',
        'keyLock',
        'keyOpen',
        'keyPhoto',
        'copyState',
        'copyMark',
        'copyFolder',
        'copyNow',
        'copyLook',
        'recordPick',
        'shield',
        'recordSend',
        'fileSave',
    ],
};

export type FakePhone = {
    currency?: string;
    print?: 'stopped' | 'fails' | 'waits' | 'late';
    /** The phone has no screen lock. */
    noLock?: boolean;
};

export async function fakeAndroid(page: Page, phone: FakePhone = {}) {
    await page.addInitScript(
        ({methods, phone}) => {
            const calls: NativeCall[] = [];
            const listeners: Record<string, Array<(data: unknown) => void>> = {};
            let nextId = 1;
            // biome-ignore lint/suspicious/noExplicitAny: injecting the fake bridge
            const w = window as any;
            w.androidBridge = {postMessage() {}};
            w.Capacitor = {
                PluginHeaders: Object.entries(methods).map(([name, list]) => ({
                    name,
                    methods: list.map((m) => ({
                        name: m,
                        rtype: m === 'addListener' ? 'callback' : 'promise',
                    })),
                })),
                async nativePromise(plugin: string, method: string, options: Record<string, unknown>) {
                    calls.push({plugin, method, options});
                    // The disk of the fake phone is the page's own storage, so it survives a reload. A
                    // test sets "fake.kill" to stop the app at one moment of a save: the call then
                    // never answers, as when Android kills the app.
                    const kill = localStorage.getItem('fake.kill');
                    const dead = () => new Promise(() => {});
                    if (method === 'recordOpen') {
                        const record = JSON.parse(localStorage.getItem('maktuba.record') ?? 'null');
                        return {
                            local: localStorage.getItem('maktuba.local'),
                            files: record ? [record.name] : [],
                            data: record?.data ?? null,
                        };
                    }
                    if (method === 'recordAside') {
                        const there = localStorage.getItem('maktuba.record');
                        if (there) localStorage.setItem('maktuba.record.damaged', there);
                        localStorage.removeItem('maktuba.record');
                        return {};
                    }
                    if (method === 'localWrite') {
                        if (kill === 'before the key') await dead();
                        localStorage.setItem('maktuba.local', String(options.text));
                        if (kill === 'after the key') await dead();
                        return {};
                    }
                    if (method === 'recordWrite') {
                        if (kill === 'before the record') await dead();
                        if (localStorage.getItem('fake.slow')) await new Promise((r) => setTimeout(r, 300));
                        if (kill === 'while writing')
                            localStorage.setItem('maktuba.record.new', String(options.data).slice(0, 40));
                        if (kill === 'while writing') await dead();
                        // Like the phone: a record only grows, and is never replaced by a shorter one.
                        const there = JSON.parse(localStorage.getItem('maktuba.record') ?? 'null');
                        if (there?.name === options.name && String(options.data).length < there.data.length)
                            throw new Error('The record was not written');
                        localStorage.setItem('maktuba.record', JSON.stringify(options));
                        if (kill === 'after the record') await dead();
                        return {};
                    }
                    // The secure hardware of the fake phone. "fake.prompt" says how the next prompts end:
                    // "cancel" (the owner closes it), "lost" (the phone's key is gone) or "broken" (the phone
                    // cannot lock a key at all). The locked key
                    // is the key written backwards: enough to tell it from the key itself.
                    const backwards = (text: unknown) => [...String(text)].reverse().join('');
                    if (method === 'keyState')
                        return {secure: !phone.noLock && localStorage.getItem('fake.secure') !== 'no'};
                    if (method === 'keyLock' || method === 'keyOpen') {
                        const ends = localStorage.getItem('fake.prompt');
                        if (ends === 'broken' && method === 'keyLock')
                            throw Object.assign(new Error('The key could not be locked'), {code: 'failed'});
                        if (ends === 'cancel' || (ends === 'lost' && method === 'keyOpen'))
                            throw Object.assign(new Error('Not opened'), {
                                code: ends === 'lost' ? 'lost' : 'cancelled',
                            });
                        if (method === 'keyLock') return {data: backwards(options.secret), iv: 'fake'};
                        return {secret: backwards(options.data)};
                    }
                    // The camera of the fake phone: "fake.photo" is the text of the code in the photo, or
                    // "none" (no code), "cancel" (no photo taken), "fails" (no camera app).
                    if (method === 'keyPhoto') {
                        const photo = localStorage.getItem('fake.photo') ?? 'fails';
                        const code = {none: 'none', cancel: 'cancelled', fails: 'failed'}[photo];
                        if (code) throw Object.assign(new Error('No photo'), {code});
                        return {text: photo};
                    }
                    // The copy outside the fake phone. Unless a test says "fake.copy" is "new", a folder was
                    // chosen long ago and works. "fake.folder" says how the folder behaves from now on:
                    // "cancel" (the owner closes the folder screen), "none" (the phone has no such screen),
                    // "fails" (the folder refuses), "gone" (it was deleted), "other" (it holds another copy).
                    // The folder itself is "maktuba.folder": the copy, as it was written.
                    if (method.startsWith('copy')) {
                        const fresh = localStorage.getItem('fake.copy') === 'new';
                        const copy = JSON.parse(localStorage.getItem('maktuba.copy') ?? 'null') ?? {
                            folder: !fresh,
                            asked: !fresh,
                            pending: false,
                            problem: '',
                            last: 0,
                            name: fresh ? '' : 'Maktuba',
                            note: false,
                            moved: false,
                        };
                        const keep = () => localStorage.setItem('maktuba.copy', JSON.stringify(copy));
                        const folder = localStorage.getItem('fake.folder');
                        if (method === 'copyMark') {
                            if (options.asked) copy.asked = true;
                            if (options.noted) copy.note = false;
                        }
                        if (method === 'copyFolder') {
                            if (folder === 'cancel' || folder === 'none')
                                throw Object.assign(new Error('No folder'), {
                                    code: folder === 'none' ? 'failed' : 'cancelled',
                                });
                            // A second folder is another place: nothing was written there yet.
                            Object.assign(copy, {
                                folder: true,
                                asked: true,
                                problem: '',
                                name:
                                    localStorage.getItem('fake.folder.name') ??
                                    (copy.folder ? 'Other' : 'Maktuba'),
                                last: copy.folder ? 0 : copy.last,
                            });
                        }
                        // "moved": the folder holds the copy of another phone that continues this record.
                        if (folder === 'moved' && copy.folder && method !== 'copyState') {
                            Object.assign(copy, {moved: true, pending: false});
                            keep();
                            return copy;
                        }
                        if (method === 'copyNow' && copy.folder) {
                            copy.pending = true;
                            keep();
                            if (kill === 'while copying') await dead();
                            if (localStorage.getItem('fake.slow'))
                                await new Promise((r) => setTimeout(r, 300));
                            if (folder === 'fails' || folder === 'gone')
                                copy.problem = folder === 'gone' ? 'gone' : 'failed';
                            else {
                                const record = JSON.parse(localStorage.getItem('maktuba.record') ?? 'null');
                                if (folder === 'other' && !localStorage.getItem('maktuba.folder'))
                                    copy.note = true;
                                localStorage.setItem(
                                    'maktuba.folder',
                                    JSON.stringify({name: `maktuba-${options.name}`, data: record?.data}),
                                );
                                Object.assign(copy, {pending: false, problem: '', last: Date.now()});
                            }
                        }
                        // Only looking changes nothing: a test may still say what kind of phone this is.
                        if (method !== 'copyState' && method !== 'copyLook') keep();
                        return copy;
                    }
                    // The file screen of the fake phone: "fake.pick" is "cancel" (no file chosen) or "fails"
                    // (a file that cannot be read). Otherwise the file is "fake.file", in base64.
                    if (method === 'recordPick') {
                        const pick = localStorage.getItem('fake.pick');
                        const data = localStorage.getItem('fake.file');
                        if (pick === 'cancel' || pick === 'fails' || !data)
                            throw Object.assign(new Error('No file'), {
                                code: pick === 'cancel' ? 'cancelled' : 'failed',
                            });
                        return {data};
                    }
                    // "fake.save": "cancel" when no place is chosen, "fails" when it cannot be written.
                    if (method === 'fileSave') {
                        const ends = localStorage.getItem('fake.save');
                        if (ends)
                            throw Object.assign(new Error('Not saved'), {
                                code: ends === 'cancel' ? 'cancelled' : 'failed',
                            });
                    }
                    if (method === 'recordSend' && localStorage.getItem('fake.send') === 'fails')
                        throw new Error('The share menu did not open');
                    if (method === 'about') return {currency: 'MAD', ...phone};
                    if (method === 'print') {
                        if (phone.print === 'fails') throw new Error('The print screen did not open');
                        // A printer that finishes when the test says so.
                        while (phone.print === 'late' && !localStorage.getItem('fake.printed'))
                            await new Promise((r) => setTimeout(r, 20));
                        if (phone.print === 'waits') await new Promise(() => {});
                        return {done: phone.print !== 'stopped'};
                    }
                    return {};
                },
                nativeCallback(
                    plugin: string,
                    method: string,
                    options: Record<string, unknown>,
                    callback: (data: unknown) => void,
                ) {
                    calls.push({plugin, method, options});
                    const key = `${plugin}:${options?.eventName}`;
                    listeners[key] = [...(listeners[key] ?? []), callback];
                    return String(nextId++);
                },
            };
            w.__fakeAndroid = {
                calls,
                fire(plugin: string, eventName: string, data: unknown) {
                    const found = listeners[`${plugin}:${eventName}`] ?? [];
                    for (const cb of found) cb(data);
                    return found.length;
                },
            };
        },
        {methods: METHODS, phone},
    );
}

/** All calls to one plugin so far. */
export async function nativeCalls(page: Page, plugin: string): Promise<NativeCall[]> {
    // biome-ignore lint/suspicious/noExplicitAny: reading the fake bridge
    const calls: NativeCall[] = await page.evaluate(() => (window as any).__fakeAndroid.calls);
    return calls.filter((c) => c.plugin === plugin);
}

/** Press the Android Back button. Returns how many listeners received it. */
export async function pressBack(page: Page): Promise<number> {
    // biome-ignore lint/suspicious/noExplicitAny: reading the fake bridge
    return page.evaluate(() => (window as any).__fakeAndroid.fire('App', 'backButton', {canGoBack: false}));
}

/** The app goes to the background, or comes back. */
export async function appActive(page: Page, isActive: boolean): Promise<void> {
    await page.evaluate(
        // biome-ignore lint/suspicious/noExplicitAny: reading the fake bridge
        (a) => (window as any).__fakeAndroid.fire('App', 'appStateChange', {isActive: a}),
        isActive,
    );
}
