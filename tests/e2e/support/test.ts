// test.ts: the `test` every browser test uses. Same as Playwright's, plus a network guard.
//
// Maktuba promises that nothing leaves the phone. So every test, on every screen, fails if
// the page asks for anything other than the local test server (or data:/blob: URLs).
// Two signals, because the Content Security Policy (index.html) usually blocks an outside
// call before any request exists: real requests, and policy violations. Either one fails.
import AxeBuilder from '@axe-core/playwright';
import {test as base, expect, type Page} from '@playwright/test';

import type {Change} from '../../../src/lib/record';
import {decode, encode, fromBase64, keyFor, makeSecret, seal, toBase64} from '../../../src/lib/record-file';

export type {Locator, Page} from '@playwright/test';
export {expect};

const LOCAL = new Set(['localhost', '127.0.0.1']);

export const test = base.extend<{networkGuard: undefined}>({
    networkGuard: [
        async ({page}, use) => {
            const outside: string[] = [];
            await page.exposeBinding('__mkReportCsp', (_source, uri: string) => {
                if (!/^(data|blob|inline|eval)/.test(uri)) outside.push(`blocked by CSP: ${uri}`);
            });
            await page.addInitScript(() => {
                document.addEventListener('securitypolicyviolation', (e) => {
                    (window as unknown as {__mkReportCsp?: (u: string) => void}).__mkReportCsp?.(
                        e.blockedURI || e.violatedDirective,
                    );
                });
            });
            page.on('request', (req) => {
                const url = req.url();
                if (/^(data|blob|about|chrome-extension):/.test(url)) return;
                let host = '';
                try {
                    host = new URL(url).hostname;
                } catch {
                    return;
                }
                if (!LOCAL.has(host)) outside.push(url);
            });
            await use(undefined);
            // A call made at the very end of a test is reported a moment later: wait for it.
            if (!page.isClosed()) {
                await page.evaluate(async () => {
                    await new Promise((r) => setTimeout(r, 50));
                    await (window as unknown as {__mkReportCsp: (u: string) => Promise<void>}).__mkReportCsp(
                        'inline',
                    );
                });
            }
            expect(outside, 'The app tried to reach the network (nothing may leave the device)').toEqual([]);
        },
        {auto: true},
    ],
});

/** Opens the app and waits until it has drawn its first screen. */
export async function openApp(page: Page, path = '/') {
    await page.goto(path);
    await expect(page.getByTestId('app')).toBeVisible();
}

/** Sets a theme the way the Settings screen will. */
export async function setTheme(page: Page, theme: 'light' | 'dark') {
    await page.evaluate((th) => document.documentElement.setAttribute('data-theme', th), theme);
}

/** Runs axe (WCAG 2.1 A and AA, contrast included) on what is on screen now. */
export async function expectAccessible(page: Page) {
    const result = await new AxeBuilder({page})
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
    const found = result.violations.map(
        (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
    );
    expect(found, 'Accessibility problems found by axe').toEqual([]);
}

/** Text as a person reads it: without the invisible marks that keep names and amounts in order. */
export const bare = (text: string | null) =>
    (text ?? '')
        .replace(/[\u2066-\u2069]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

/** Everything written on an element, as a person reads it. */
export const read = async (page: Page, id: string) => bare(await page.getByTestId(id).innerText());

const SAMPLE_PHONE = '22222222-2222-4222-8222-222222222222';

/** The key in the phone's own file: as it is, or as the fake phone locks it (written backwards). */
export function keyIn(local: string): string {
    const {secret, locked} = JSON.parse(local) as {secret?: string; locked?: {data: string}};
    return secret ?? [...(locked?.data ?? '')].reverse().join('');
}

/** Everything in the record file of the page, opened with its key. */
export async function stored(page: Page): Promise<readonly Change[]> {
    const {local, record} = await page.evaluate(() => ({
        local: localStorage.getItem('maktuba.local'),
        record: localStorage.getItem('maktuba.record'),
    }));
    if (!local || !record) return [];
    const found = await decode(fromBase64(JSON.parse(record).data), fromBase64(keyIn(local)));
    if (typeof found === 'string' || !found.whole || found.unread)
        throw new Error('The record file is damaged');
    return found.changes;
}

/** Puts a record file with these changes in the page, as if written before. Then reload. */
export async function putRecord(page: Page, changes: readonly Change[]) {
    const id = '11111111-1111-4111-8111-111111111111';
    const secret = makeSecret();
    const key = await keyFor(secret, id);
    const at = new Date().toISOString();
    const blocks = await seal(key, id, [], changes, at);
    const file = await encode({record: id, phone: SAMPLE_PHONE, created: at, written: at}, blocks, key);
    const local = JSON.stringify({phone: SAMPLE_PHONE, record: id, secret: toBase64(secret)});
    const record = JSON.stringify({name: `${id}.mkt`, data: toBase64(file)});
    await page.evaluate(
        ([l, r]) => {
            localStorage.setItem('maktuba.local', l as string);
            localStorage.setItem('maktuba.record', r as string);
        },
        [local, record],
    );
}

type Typed = {
    way?: 'gave' | 'received';
    kind?: 'debt' | 'amanah';
    amount: string;
    currency?: string;
    /** The debt in another currency that it pays back, and how much of it. Or "same". */
    purpose?: string;
    settles?: string;
};

/**
 * Writes an entry from the home screen, the way a person does. The name is new or known.
 * `then` is what the save is followed by.
 */
export async function write(page: Page, name: string, e: Typed, then: 'saved' | 'copy-ask' = 'saved') {
    await page.getByTestId('add').click();
    await page.getByTestId('who-search').fill(name);
    const known = page.getByTestId('person').filter({hasText: name});
    if (await known.count()) await known.first().click();
    else await page.getByTestId('person-new').click();
    if (e.way) await page.getByTestId(`way-${e.way}`).check();
    if (e.kind) await page.getByTestId(`kind-${e.kind}`).check();
    if (e.currency) {
        await page.getByTestId('currency').click();
        await page.getByTestId(`currency-${e.currency}`).click();
    }
    await page.getByTestId('amount').fill(e.amount);
    if (e.purpose) await page.getByTestId(`purpose-${e.purpose}`).check();
    if (e.settles) await page.getByTestId('settles').fill(e.settles);
    await page.getByTestId('save').click();
    // On a phone where no folder was chosen yet, the first save is followed by the question about the copy.
    await expect(page.getByTestId(then)).toBeVisible();
}
