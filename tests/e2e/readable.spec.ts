import type {Page} from '@playwright/test';
import {today} from '../../src/lib/day';
import {type FakePhone, fakeAndroid, nativeCalls, pressBack} from './support/native-fake';
import {expect, expectAccessible, openApp, setTheme, test, write} from './support/test';

const set = (page: Page, key: string, value: string) =>
    page.evaluate(([k, v]) => localStorage.setItem(k as string, v as string), [key, value]);
/** The questions for the fingerprint and the files saved, in the order they came. */
const order = async (page: Page) =>
    (await nativeCalls(page, 'Maktuba'))
        .map((c) => c.method)
        .filter((m) => m === 'keyOpen' || m === 'keyLock' || m === 'fileSave');

/** One entry, and the screen of the file open. */
async function openReadable(page: Page, phone: FakePhone = {}) {
    await fakeAndroid(page, phone);
    await openApp(page);
    await write(page, 'Karim', {amount: '5', currency: 'MAD'});
    await page.getByTestId('open-settings').click();
    await page.getByTestId('open-readable').click();
    await expect(page.getByTestId('readable-warning')).toBeVisible();
}

test('the warning first, then the fingerprint, then the file: every time', async ({page}) => {
    await openReadable(page);
    await expect(page.getByTestId('readable-warning')).toContainText('This file is not encrypted.');
    await expect(page.getByTestId('readable-asks')).toBeVisible();
    // Nothing before the tap.
    expect(await order(page)).toEqual([]);
    // The phone has not locked the key yet (the first time the app is used): it asks all the same.
    await page.getByTestId('readable-save').click();
    await expect(page.getByTestId('readable-saved')).toBeVisible();
    expect(await order(page)).toEqual(['keyLock', 'fileSave']);
    await page.getByTestId('readable-save').click();
    await expect.poll(() => order(page)).toEqual(['keyLock', 'fileSave', 'keyOpen', 'fileSave']);
    const [file] = (await nativeCalls(page, 'Maktuba')).filter((c) => c.method === 'fileSave');
    expect(file?.options.name).toBe(`Maktuba ${today()}.xlsx`);
    const bytes = Buffer.from(String(file?.options.data), 'base64').toString('utf8');
    expect(bytes.startsWith('PK')).toBe(true);
    expect(bytes).toContain('Karim');
    await pressBack(page);
    await expect(page.getByTestId('open-readable')).toBeVisible();
    // What was said about the last file is not said again.
    await page.getByTestId('open-readable').click();
    await expect(page.getByTestId('readable-saved')).toHaveCount(0);
});

test('no file when the question of the phone is closed', async ({page}) => {
    await openReadable(page);
    await set(page, 'fake.prompt', 'cancel');
    await page.getByTestId('readable-save').click();
    await expect.poll(() => order(page)).toEqual(['keyLock']);
    await expect(page.getByTestId('readable-save')).toBeEnabled();
    await expect(page.getByTestId('readable-saved')).toHaveCount(0);
    await expect(page.getByTestId('readable-failed')).toHaveCount(0);
    expect(await order(page)).toEqual(['keyLock']);
});

test('no place chosen says nothing, a save that fails says so', async ({page}) => {
    await openReadable(page);
    await set(page, 'fake.save', 'cancel');
    await page.getByTestId('readable-save').click();
    await expect.poll(async () => (await order(page)).length).toBe(2);
    await expect(page.getByTestId('readable-save')).toBeEnabled();
    await expect(page.getByTestId('readable-failed')).toHaveCount(0);
    await set(page, 'fake.save', 'fails');
    await page.getByTestId('readable-save').click();
    await expect(page.getByTestId('readable-failed')).toBeVisible();
    await expect(page.getByTestId('readable-saved')).toHaveCount(0);
});

test('a phone with no screen lock says so, and saves after the warning', async ({page}) => {
    await openReadable(page, {noLock: true});
    await expect(page.getByTestId('readable-no-lock')).toBeVisible();
    await expect(page.getByTestId('readable-asks')).toHaveCount(0);
    await page.getByTestId('readable-save').click();
    await expect(page.getByTestId('readable-saved')).toBeVisible();
    expect(await order(page)).toEqual(['fileSave']);
});

test('not offered while nothing is written', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await page.getByTestId('open-settings').click();
    await expect(page.getByTestId('open-import')).toBeVisible();
    await expect(page.getByTestId('open-readable')).toHaveCount(0);
});

for (const theme of ['light', 'dark'] as const)
    test(`no accessibility problems on the readable file, ${theme} theme @rtl`, async ({page}) => {
        await openReadable(page);
        await setTheme(page, theme);
        await page.getByTestId('readable-save').click();
        await expect(page.getByTestId('readable-saved')).toBeVisible();
        await expectAccessible(page);
        await set(page, 'fake.save', 'fails');
        await page.getByTestId('readable-save').click();
        await expect(page.getByTestId('readable-failed')).toBeVisible();
        await expectAccessible(page);
    });
