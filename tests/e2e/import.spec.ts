import type {Page} from '@playwright/test';
import {IMPORT_COLUMNS, IMPORT_HEAD, IMPORT_REQUEST} from '../../src/lib/import';
import {fakeAndroid, nativeCalls, pressBack} from './support/native-fake';
import {expect, expectAccessible, openApp, setTheme, stored, test, write} from './support/test';

const set = (page: Page, key: string, value: string) =>
    page.evaluate(([k, v]) => localStorage.setItem(k as string, v as string), [key, value]);

const breakSaving = (page: Page) =>
    page.evaluate(() => {
        Storage.prototype.setItem = () => {
            throw new Error('full');
        };
    });

const text = (...lines: string[]) => [IMPORT_HEAD, IMPORT_COLUMNS, ...lines].join('\n');
const OLD = text(
    'Karim;2024-03-12;gave;debt;1200;MAD;for his car',
    'Karim;2024-06-01;received;debt;200;MAD',
    'Samir;2024-04-01;received;amanah;300;EUR',
);

async function openImport(page: Page) {
    await page.getByTestId('open-settings').click();
    await page.getByTestId('open-import').click();
    await expect(page.getByTestId('import-text')).toBeVisible();
}

async function check(page: Page, pasted: string) {
    await page.getByTestId('import-text').fill(pasted);
    await page.getByTestId('import-check').click();
}

test('old records are read, shown, and brought in only after the tap', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await openImport(page);
    await expectAccessible(page);
    await expect(page.getByTestId('import-check')).toBeDisabled();

    // The request goes to the clipboard as it is, for the AI app.
    await page.getByTestId('import-copy').click();
    await expect(page.getByTestId('import-copied')).toHaveText('Request copied.');
    const copies = (await nativeCalls(page, 'Maktuba')).filter((c) => c.method === 'copy');
    expect(copies.at(-1)?.options).toMatchObject({text: IMPORT_REQUEST});

    await check(page, OLD);
    await expect(page.getByTestId('import-sum')).toHaveText('Entries: 3 · People: 2');
    await expect(page.getByTestId('good-line')).toHaveCount(3);
    expect(bareLine(await page.getByTestId('good-line').first().innerText())).toMatch(
        /Karim.*12 Mar 2024 · I gave · Debt · .?for his car.*1\D{0,3}200\D{0,3}MAD/s,
    );
    await expect(page.getByTestId('import-bad')).toHaveCount(0);
    await expectAccessible(page);
    await setTheme(page, 'dark');
    await expectAccessible(page);
    // Nothing is written yet.
    expect(await stored(page)).toHaveLength(0);

    await expect(page.getByTestId('import-save')).toHaveText('Bring in (3)');
    await page.getByTestId('import-save').click();
    await expect(page.getByTestId('saved')).toHaveText('Old records brought in: 3');
    const changes = await stored(page);
    expect(changes.map((c) => c.type)).toEqual(['person', 'person', 'movement', 'movement', 'movement']);

    // Still there after the app is closed, and the balances count them.
    await openApp(page);
    await expect(page.getByTestId('open').filter({hasText: 'Karim'})).toContainText(/1\D{0,3}000\D{0,3}MAD/);
    await expect(page.getByTestId('open').filter({hasText: 'Samir'})).toContainText(/300\D{0,3}EUR/);
});

const bareLine = (s: string) => s.replace(/[\u2066-\u2069\u200e\u200f]/g, '');

test('the same text again adds nothing, and one more line adds one', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await openImport(page);
    await check(page, OLD);
    await page.getByTestId('import-save').click();
    await expect(page.getByTestId('saved')).toBeVisible();

    await openImport(page);
    await check(page, OLD);
    await expect(page.getByTestId('import-sum')).toHaveText('Entries: 0 · People: 0');
    await expect(page.getByTestId('import-known')).toHaveText(
        'Lines already in your record: 3. They will be left out.',
    );
    await expect(page.getByTestId('import-save')).toBeDisabled();
    await expectAccessible(page);

    await pressBack(page);
    await check(page, `${OLD}\nKarim;2024-07-01;received;debt;100;MAD`);
    await expect(page.getByTestId('import-save')).toHaveText('Bring in (1)');
    await page.getByTestId('import-save').click();
    await expect(page.getByTestId('saved')).toHaveText('Old records brought in: 1');
    expect((await stored(page)).filter((c) => c.type === 'person')).toHaveLength(2);
    expect((await stored(page)).filter((c) => c.type === 'movement')).toHaveLength(4);
});

test('a text that is not in the format is refused, and a bad line is shown with its reason', async ({
    page,
}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openImport(page);

    await check(page, 'Karim owes me 1200 since March');
    await expect(page.getByTestId('import-not')).toContainText('maktuba-import-1');
    await expect(page.getByTestId('import-sum')).toHaveCount(0);
    await expectAccessible(page);

    await check(
        page,
        text('karim;2024-03-12;gave;debt;1200;MAD', 'Samir;2024-02-30;gave;debt;5;MAD', 'Samir;soon'),
    );
    await expect(page.getByTestId('import-not')).toHaveCount(0);
    // Karim is already in the record: no second Karim.
    await expect(page.getByTestId('import-sum')).toHaveText('Entries: 1 · People: 1');
    await expect(page.getByTestId('import-bad')).toContainText('Lines that could not be read: 2.');
    const bad = page.getByTestId('bad-line');
    await expect(bad).toHaveCount(2);
    await expect(bad.first()).toContainText('Line 4:');
    await expect(bad.first()).toContainText('The date is not a real day, or is after today.');
    await expect(bad.last()).toContainText('Some columns are missing.');
    await expectAccessible(page);

    // Back keeps the text, to correct it.
    await pressBack(page);
    await expect(page.getByTestId('import-text')).toHaveValue(/Samir;soon/);
    await page.getByTestId('import-check').click();
    await page.getByTestId('import-save').click();
    await expect(page.getByTestId('saved')).toBeVisible();
    expect((await stored(page)).filter((c) => c.type === 'person')).toHaveLength(1);
});

test('every line is shown before the tap, however many, and a shared name is not guessed', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    // Two people called Karim, as the app allows.
    await write(page, 'Karim', {amount: '5'});
    await page.getByTestId('add').click();
    await page.getByTestId('who-search').fill('Karim');
    await page.getByTestId('person-new').click();
    await page.getByTestId('amount').fill('6');
    await page.getByTestId('save').click();
    await expect(page.getByTestId('saved')).toBeVisible();
    await expect(page.getByTestId('open').filter({hasText: 'Karim'})).toHaveCount(2);

    await openImport(page);
    const many = Array.from({length: 250}, (_, i) => `Person ${i + 1};2024-01-01;gave;debt;${i + 1};MAD`);
    await check(
        page,
        text(...many, 'Karim;2024-03-12;gave;debt;1200;MAD', 'Ali;2024-03-12;gave;debt;1,200;KWD'),
    );
    await expect(page.getByTestId('import-sum')).toHaveText('Entries: 250 · People: 250');
    // Not the first 200 only: the last line can be read before it is brought in.
    await expect(page.getByTestId('good-line')).toHaveCount(250);
    await expect(page.getByTestId('good-line').last()).toContainText('Person 250');
    await expect(page.getByTestId('bad-line')).toHaveCount(2);
    await expect(page.getByTestId('bad-line').first()).toContainText(
        'Two people in your record have this name. Add this entry by hand.',
    );
    await expect(page.getByTestId('bad-line').last()).toContainText('Digits only, with a dot for decimals.');
    await page.getByTestId('import-save').click();
    await expect(page.getByTestId('saved')).toHaveText('Old records brought in: 250');
    // Neither Karim got the line.
    expect((await stored(page)).filter((c) => c.type === 'movement')).toHaveLength(252);
});

test('the format is shown for those who prepare the lines themselves', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await openImport(page);
    await page.getByTestId('import-format').click();
    await expect(page.locator('mk-import h1')).toHaveText('The format');
    await expect(page.getByTestId('import-head')).toHaveText(`${IMPORT_HEAD}\n${IMPORT_COLUMNS}`);
    await expectAccessible(page);
    await pressBack(page);
    await expect(page.getByTestId('import-text')).toBeVisible();
    await pressBack(page);
    await expect(page.getByTestId('open-import')).toBeVisible();
});

test('a save that fails brings in nothing and says so', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await openImport(page);
    await check(page, OLD);
    await breakSaving(page);
    await page.getByTestId('import-save').click();
    await expect(page.getByTestId('failed')).toBeVisible();
    await expect(page.getByTestId('good-line')).toHaveCount(3);
    await openApp(page);
    await expect(page.getByTestId('home-empty')).toBeVisible();
});

test('in Arabic', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await set(page, 'maktuba.locale', 'ar');
    await openApp(page);
    await page.getByTestId('open-settings').click();
    await expect(page.getByTestId('open-import')).toContainText('إدخال سجلّات قديمة');
    await page.getByTestId('open-import').click();
    await expect(page.locator('mk-import h1')).toHaveText('إدخال سجلّات قديمة');
    await expectAccessible(page);
    await check(page, `${OLD}\nSamir;2024-02-30;gave;debt;5;MAD`);
    await expect(page.getByTestId('import-sum')).toHaveText('المعاملات: 3 · الأشخاص: 2');
    await expect(page.getByTestId('bad-line')).toContainText('التاريخ ليس يومًا صحيحًا، أو هو بعد اليوم.');
    await expectAccessible(page);
    await page.getByTestId('import-save').click();
    await expect(page.getByTestId('saved')).toHaveText('تم إدخال سجلّات قديمة: 3');
});

test('a phone the record has left does not offer it', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await set(page, 'fake.folder', 'moved');
    await openApp(page);
    await page.getByTestId('open-settings').click();
    await expect(page.getByTestId('open-language')).toBeVisible();
    await expect(page.getByTestId('open-import')).toHaveCount(0);
});
