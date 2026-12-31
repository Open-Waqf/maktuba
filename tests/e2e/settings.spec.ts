import type {Page} from '@playwright/test';
import {fakeAndroid, nativeCalls, pressBack} from './support/native-fake';
import {expect, expectAccessible, openApp, read, stored, test, write} from './support/test';

const set = (page: Page, key: string, value: string) =>
    page.evaluate(([k, v]) => localStorage.setItem(k as string, v as string), [key, value]);

const html = (page: Page) =>
    page.evaluate(() => {
        const {lang, dir} = document.documentElement;
        return {lang, dir, theme: document.documentElement.getAttribute('data-theme')};
    });

const calls = async (page: Page, method: string) =>
    (await nativeCalls(page, 'Maktuba')).filter((c) => c.method === method);

test('the language is chosen from a list, kept, and can follow the phone again', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await page.getByTestId('open-settings').click();
    await expect(page.getByTestId('language-now')).toHaveText('Same as the phone');
    await page.getByTestId('open-language').click();
    // Each language in its own words, whatever the language of the app.
    await expect(page.getByTestId('language-en')).toHaveText('English');
    await expect(page.getByTestId('language-ar')).toHaveText('العربية');
    await expect(page.getByTestId('language-phone')).toHaveAttribute('aria-checked', 'true');
    await expectAccessible(page);

    await page.getByTestId('language-ar').click();
    expect(await html(page)).toMatchObject({lang: 'ar', dir: 'rtl'});
    await expect(page.locator('mk-language h1')).toHaveText('اللغة');
    await expect(page.getByTestId('language-ar')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('language-phone')).toHaveText('مثل لغة الهاتف');
    await expectAccessible(page);
    await pressBack(page);
    await expect(page.getByTestId('language-now')).toHaveText('العربية');

    // Kept for the next start.
    await openApp(page);
    expect(await html(page)).toMatchObject({lang: 'ar', dir: 'rtl'});
    await page.getByTestId('open-settings').click();
    await expect(page.locator('mk-settings h1')).toHaveText('الإعدادات');
    await page.getByTestId('open-language').click();
    await page.getByTestId('language-phone').click();
    expect(await html(page)).toMatchObject({lang: 'en', dir: 'ltr'});
    await openApp(page);
    expect(await html(page)).toMatchObject({lang: 'en', dir: 'ltr'});
});

test('the theme has three choices, is kept, and Android is told', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await page.getByTestId('open-settings').click();
    await expect(page.getByTestId('theme-system')).toHaveAttribute('aria-checked', 'true');
    expect((await html(page)).theme).toBeNull();

    await page.getByTestId('theme-dark').click();
    await expect(page.getByTestId('theme-dark')).toHaveAttribute('aria-checked', 'true');
    expect((await html(page)).theme).toBe('dark');
    expect((await calls(page, 'setTheme')).at(-1)?.options).toEqual({theme: 'dark'});
    await expectAccessible(page);

    await openApp(page);
    expect((await html(page)).theme).toBe('dark');
    await page.getByTestId('open-settings').click();
    await page.getByTestId('theme-light').click();
    expect((await html(page)).theme).toBe('light');
    await expectAccessible(page);
    await page.getByTestId('theme-system').click();
    expect((await html(page)).theme).toBeNull();
    await openApp(page);
    expect((await html(page)).theme).toBeNull();
});

test('the copy row shows the folder and the time of the last copy, and the folder can be changed', async ({
    page,
}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await page.getByTestId('open-settings').click();
    expect(await read(page, 'open-folder')).toMatch(
        /^Copy outside the phone ?Folder: Maktuba ?Last copy: \d+ \S+, \d\d:\d\d$/,
    );
    await page.getByTestId('open-folder').click();
    await expect(page.getByTestId('folder-name')).toHaveText('Maktuba');
    expect(await read(page, 'folder-last')).toMatch(/^\d+ \S+, \d\d:\d\d$/);
    await expectAccessible(page);

    // Another folder: the copy is written there at once, and the record is untouched.
    const before = await stored(page);
    const copied = (await calls(page, 'copyNow')).length;
    await set(page, 'fake.folder.name', 'Family');
    await page.getByTestId('folder-change').click();
    await expect(page.getByTestId('folder-name')).toHaveText('Family');
    expect(await read(page, 'folder-last')).toMatch(/^\d+ \S+, \d\d:\d\d$/);
    expect((await calls(page, 'copyNow')).length).toBe(copied + 1);
    expect(await stored(page)).toEqual(before);
    await pressBack(page);
    await expect(page.getByTestId('open-folder')).toContainText('Folder: Family');
});

test('closing the folder screen without a choice changes nothing', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await page.getByTestId('open-settings').click();
    await page.getByTestId('open-folder').click();
    await set(page, 'fake.folder', 'cancel');
    await page.getByTestId('folder-change').click();
    await expect(page.getByTestId('folder-name')).toHaveText('Maktuba');
    await expect(page.getByTestId('folder-change')).toBeEnabled();
});

test('with no folder yet the copy row says so in red and opens the question', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await set(page, 'fake.copy', 'new');
    await openApp(page);
    await page.getByTestId('open-settings').click();
    await expect(page.getByTestId('open-folder')).toContainText(
        'No copy outside the phone yet. Choose a folder.',
    );
    // Nothing is written yet, so there is nothing to send.
    await expect(page.getByTestId('send-backup')).toHaveCount(0);
    await expectAccessible(page);
    await page.getByTestId('open-folder').click();
    await expect(page.getByTestId('copy-ask')).toBeVisible();
    await page.getByTestId('copy-folder').click();
    await expect(page.getByTestId('open-folder')).toContainText('Folder: Maktuba');
});

test('the backup of the record is sent from the settings, with its name saying what it is', async ({
    page,
}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await page.getByTestId('open-settings').click();
    await expect(page.getByTestId('send-backup')).toHaveText(
        /Send a backup of my record\s*The whole record, encrypted. It opens only in Maktuba, with your key./,
    );
    await page.getByTestId('send-backup').click();
    await expect.poll(async () => (await calls(page, 'recordSend')).length).toBe(1);
});

test('the three files say what is in them, in English and in Arabic', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await expect(page.getByTestId('open-export')).toContainText('Debts and amanahs as PDF');
    await page.getByTestId('open-export').click();
    await expect(page.getByTestId('export-what')).toHaveText(
        'Everything still open today, to print and sign. Anyone who has it can read it.',
    );
    await pressBack(page);
    await page.getByText('Karim').first().click();
    await expect(page.getByTestId('open-statement')).toHaveText(
        /Send .?Karim.? our entries\s*The entries between you two, as text./,
    );

    await set(page, 'maktuba.locale', 'ar');
    await openApp(page);
    await expect(page.getByTestId('open-export')).toContainText('الديون والأمانات في ملف PDF');
    await page.getByTestId('open-settings').click();
    await expect(page.getByTestId('send-backup')).toContainText('إرسال نسخة احتياطية من سجلّي');
    await expect(page.getByTestId('open-folder')).toContainText('المجلّد: Maktuba');
    await expectAccessible(page);
    await page.getByTestId('open-folder').click();
    await expect(page.getByTestId('folder-change')).toHaveText('تغيير المجلّد');
    await expectAccessible(page);
});
