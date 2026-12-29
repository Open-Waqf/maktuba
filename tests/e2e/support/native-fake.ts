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
    Maktuba: ['setTheme', 'about', 'dial', 'share', 'copy', 'print'],
};

export type FakePhone = {testBuild?: boolean; currency?: string; print?: 'stopped' | 'fails' | 'waits'};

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
                    if (method === 'about') return {testBuild: true, currency: 'MAD', ...phone};
                    if (method === 'print') {
                        if (phone.print === 'fails') throw new Error('The print screen did not open');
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
