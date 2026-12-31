import type {Page} from '@playwright/test';
import {digitsOf} from '../../src/lib/key';
import {fromBase64, makeSecret} from '../../src/lib/record-file';
import {fakeAndroid, pressBack} from './support/native-fake';
import {expect, expectAccessible, keyIn, openApp, read, setTheme, stored, test, write} from './support/test';

const set = (page: Page, key: string, value: string | null) =>
    page.evaluate(
        ([k, v]) =>
            v === null
                ? localStorage.removeItem(k as string)
                : localStorage.setItem(k as string, v as string),
        [key, value],
    );

const disk = (page: Page) =>
    page.evaluate(() => ({
        local: JSON.parse(localStorage.getItem('maktuba.local') ?? 'null') as {
            phone: string;
            record: string;
            checked?: string;
        } | null,
        record: JSON.parse(localStorage.getItem('maktuba.record') ?? 'null') as {
            name: string;
            data: string;
        } | null,
    }));

interface Copy {
    /** The record file of the old phone, in base64. */
    readonly data: string;
    /** Its key, as on the printed sheet. */
    readonly key: string;
    readonly phone: string;
}

/** Two entries are written on a phone, and its record file and key are kept. The phone is still as it was. */
async function oldPhone(page: Page): Promise<Copy> {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await write(page, 'Karim', {amount: '7'});
    const {local, record} = await disk(page);
    const text = await page.evaluate(() => localStorage.getItem('maktuba.local'));
    return {
        data: record?.data ?? '',
        key: digitsOf(fromBase64(keyIn(text ?? ''))),
        phone: local?.phone ?? '',
    };
}

/** A new phone, with nothing on it, where the file screen gives this copy. */
async function newPhone(page: Page, file: string) {
    await page.evaluate(() => localStorage.clear());
    await set(page, 'fake.copy', 'new');
    await set(page, 'fake.file', file);
    await openApp(page);
}

async function typeKey(page: Page, key: string) {
    if (await page.getByTestId('restore-type').count()) await page.getByTestId('restore-type').click();
    await page.getByTestId('key-typed').fill(key);
    await page.getByTestId('restore-open').click();
}

test('a copy is brought back on a new phone with the typed key', async ({page}) => {
    const copy = await oldPhone(page);
    await newPhone(page, copy.data);
    await expect(page.getByTestId('home-empty')).toBeVisible();
    await page.getByTestId('restore-have').click();
    // The key comes after the copy.
    await expect(page.getByTestId('restore-photo')).toBeDisabled();
    await expect(page.getByTestId('restore-type')).toBeDisabled();
    await page.getByTestId('restore-pick').click();
    expect(await read(page, 'restore-day')).toMatch(/^Copy written on \d+ \S+ \d{4} at \d\d:\d\d$/);

    // Digits missing, then the key of another record: nothing is written.
    await typeKey(page, '1234');
    await expect(page.getByTestId('restore-problem')).toContainText('A digit is wrong or missing');
    await typeKey(page, digitsOf(makeSecret()));
    await expect(page.getByTestId('restore-problem')).toHaveText(
        'This key does not open this record. Nothing was changed on this phone.',
    );
    expect(await disk(page)).toEqual({local: null, record: null});

    await typeKey(page, copy.key);
    expect(await read(page, 'restore-done')).toMatch(
        /^Your record is back, as it was on \d+ \S+ \d{4}\. OK$/,
    );
    await expect(page.getByTestId('open').first()).toContainText('Karim');
    const now = await disk(page);
    // The file is the copy itself, the phone is a new one, and giving the key was a check of it.
    expect(now.record?.data).toBe(copy.data);
    expect(now.local?.phone).not.toBe(copy.phone);
    expect(now.local?.checked).toMatch(/^\d{4}-\d\d-\d\d$/);
    await expect(page.getByTestId('check-key')).toHaveCount(0);
    expect(await stored(page)).toHaveLength(3);

    await page.getByTestId('restore-ok').click();
    await expect(page.getByTestId('restore-done')).toHaveCount(0);
    // No folder was chosen on this phone yet, and the record goes on from here.
    await expect(page.getByTestId('copy-none')).toBeVisible();
    await write(page, 'Karim', {amount: '9'}, 'copy-ask');
    expect(await stored(page)).toHaveLength(4);
    // After a restart it is all there, and a second restore is not offered.
    await openApp(page);
    await expect(page.getByTestId('open').first()).toContainText('Karim');
    await expect(page.getByTestId('restore-have')).toHaveCount(0);
});

test('a photo of the printed key brings the copy back', async ({page}) => {
    const copy = await oldPhone(page);
    await newPhone(page, copy.data);
    await page.getByTestId('restore-have').click();
    await page.getByTestId('restore-pick').click();
    // No camera app, a photo with no code, the key of another record.
    await page.getByTestId('restore-photo').click();
    await expect(page.getByTestId('restore-problem')).toContainText('The camera could not open');
    await set(page, 'fake.photo', 'none');
    await page.getByTestId('restore-photo').click();
    await expect(page.getByTestId('restore-problem')).toContainText('No key was found');
    await set(page, 'fake.photo', `maktuba-key-1:${digitsOf(makeSecret())}`);
    await page.getByTestId('restore-photo').click();
    await expect(page.getByTestId('restore-problem')).toContainText('This key does not open this record');
    expect((await disk(page)).record).toBeNull();

    await set(page, 'fake.photo', `maktuba-key-1:${copy.key}`);
    await page.getByTestId('restore-photo').click();
    await expect(page.getByTestId('restore-done')).toBeVisible();
    expect((await disk(page)).record?.data).toBe(copy.data);
});

test('a file that is not a record, a damaged copy or a closed file screen change nothing', async ({page}) => {
    const copy = await oldPhone(page);
    await newPhone(page, btoa('holiday photo'));
    await page.getByTestId('restore-have').click();
    await page.getByTestId('restore-pick').click();
    await expect(page.getByTestId('restore-problem')).toHaveText(
        'This file is not a Maktuba record. Nothing was changed.',
    );
    await expect(page.getByTestId('restore-type')).toBeDisabled();

    await set(page, 'fake.pick', 'cancel');
    await page.getByTestId('restore-pick').click();
    await expect(page.getByTestId('restore-problem')).toHaveCount(0);
    await set(page, 'fake.pick', 'fails');
    await page.getByTestId('restore-pick').click();
    await expect(page.getByTestId('restore-problem')).toContainText('This copy could not be read.');

    // A copy cut short: its head can be read, and the key shows that it is not whole.
    await set(page, 'fake.pick', null);
    await set(page, 'fake.file', btoa(atob(copy.data).slice(0, -20)));
    await page.getByTestId('restore-pick').click();
    await expect(page.getByTestId('restore-day')).toBeVisible();
    await typeKey(page, copy.key);
    await expect(page.getByTestId('restore-problem')).toContainText(
        'This copy could not be read. Nothing was changed. The folder may also hold the copy before it',
    );
    expect(await disk(page)).toEqual({local: null, record: null});

    // A copy of the right length with one byte changed inside its last entry. The seal does not see
    // it, but the entry would be missing: the copy is refused, not brought back with a hole.
    const bytes = Uint8Array.from(atob(copy.data), (c) => c.charCodeAt(0));
    bytes[bytes.length - 49] = (bytes[bytes.length - 49] as number) ^ 1;
    await pressBack(page);
    await set(page, 'fake.file', btoa(String.fromCharCode(...bytes)));
    await page.getByTestId('restore-pick').click();
    await typeKey(page, copy.key);
    await expect(page.getByTestId('restore-problem')).toContainText(
        'This copy could not be read. Nothing was changed.',
    );
    expect(await disk(page)).toEqual({local: null, record: null});

    // Back out of the typing, then out of the screen: the app is as empty as before.
    await pressBack(page);
    await expect(page.getByTestId('restore-pick')).toBeVisible();
    await pressBack(page);
    await expect(page.getByTestId('home-empty')).toBeVisible();
});

test('the record that Android brought back opens with the key, and with nothing else', async ({page}) => {
    const copy = await oldPhone(page);
    // Android's backup carries the record, never the key.
    await set(page, 'maktuba.local', null);
    await set(page, 'maktuba.copy', null);
    await set(page, 'fake.copy', 'new');
    await openApp(page);
    await expect(page.getByTestId('restore-came')).toHaveText(
        'Your record is already on this phone. Only your key opens it.',
    );
    expect(await read(page, 'restore-day')).toMatch(/^Copy written on \d+ \S+ \d{4} at \d\d:\d\d$/);
    // No way around the key.
    await expect(page.getByTestId('restore-back')).toHaveCount(0);
    await pressBack(page);
    await expect(page.getByTestId('restore-came')).toBeVisible();

    await typeKey(page, digitsOf(makeSecret()));
    await expect(page.getByTestId('restore-problem')).toContainText('This key does not open this record');
    expect((await disk(page)).local).toBeNull();
    await typeKey(page, copy.key);
    await expect(page.getByTestId('restore-done')).toBeVisible();
    await expect(page.getByTestId('open').first()).toContainText('Karim');
    expect((await disk(page)).record?.data).toBe(copy.data);
    expect((await disk(page)).local?.phone).not.toBe(copy.phone);
});

test('a fresher copy can be chosen over the record that Android brought back, and an older one is not taken', async ({
    page,
}) => {
    const older = await oldPhone(page);
    await write(page, 'Karim', {amount: '9'});
    const fresher = (await disk(page)).record as {name: string; data: string};
    const asBackup = async (onPhone: string, inFolder: string) => {
        await page.evaluate(() => localStorage.clear());
        await set(page, 'maktuba.record', JSON.stringify({name: fresher.name, data: onPhone}));
        await set(page, 'fake.file', inFolder);
        await openApp(page);
        await expect(page.getByTestId('restore-came')).toBeVisible();
        await page.getByTestId('restore-pick').click();
        await expect(page.getByTestId('restore-came')).toHaveCount(0);
        await typeKey(page, older.key);
        await expect(page.getByTestId('restore-done')).toBeVisible();
    };
    // Android's backup is a day old, the copy in the folder is from today.
    await asBackup(older.data, fresher.data);
    expect((await disk(page)).record?.data).toBe(fresher.data);
    expect(await stored(page)).toHaveLength(4);
    // The other way round: the chosen copy holds less than what came back, which stays.
    await asBackup(fresher.data, older.data);
    expect((await disk(page)).record?.data).toBe(fresher.data);
    expect(await stored(page)).toHaveLength(4);
});

test('killed between the key and the record: the copy can be brought back again', async ({page}) => {
    const copy = await oldPhone(page);
    await newPhone(page, copy.data);
    await page.getByTestId('restore-have').click();
    await page.getByTestId('restore-pick').click();
    await set(page, 'fake.kill', 'before the record');
    await typeKey(page, copy.key);
    await expect.poll(async () => (await disk(page)).local !== null).toBe(true);
    expect((await disk(page)).record).toBeNull();

    await set(page, 'fake.kill', null);
    await openApp(page);
    await expect(page.getByTestId('home-empty')).toBeVisible();
    await page.getByTestId('restore-have').click();
    await page.getByTestId('restore-pick').click();
    await typeKey(page, copy.key);
    await expect(page.getByTestId('restore-done')).toBeVisible();
    expect((await disk(page)).record?.data).toBe(copy.data);
    expect(await stored(page)).toHaveLength(3);
});

test('after a restore that was stopped, a new entry starts a record of its own', async ({page}) => {
    const copy = await oldPhone(page);
    const old = (await disk(page)).local?.record;
    await newPhone(page, copy.data);
    await page.getByTestId('restore-have').click();
    await page.getByTestId('restore-pick').click();
    await set(page, 'fake.kill', 'before the record');
    await typeKey(page, copy.key);
    await expect.poll(async () => (await disk(page)).local !== null).toBe(true);
    await set(page, 'fake.kill', null);
    await openApp(page);
    // The owner does not restore again, and writes. The key of the copy must not be used for it:
    // two different records under one id and one key could not be told apart.
    await write(page, 'Salma', {amount: '3'}, 'copy-ask');
    const now = await disk(page);
    expect(now.local?.record).not.toBe(old);
    expect(now.record?.name).toBe(`${now.local?.record}.mkt`);
    expect(await stored(page)).toHaveLength(2);
});

test('a wrong file chosen once does not stop the key of the record that came back', async ({page}) => {
    const copy = await oldPhone(page);
    const mine = (await disk(page)).record as {name: string; data: string};
    // The record of someone else, with a key of its own.
    await page.evaluate(() => localStorage.clear());
    await openApp(page);
    await write(page, 'Samir', {amount: '3'});
    const theirs = (await disk(page)).record as {name: string; data: string};
    expect(theirs.name).not.toBe(mine.name);

    await page.evaluate(() => localStorage.clear());
    await set(page, 'maktuba.record', JSON.stringify(mine));
    await set(page, 'fake.file', theirs.data);
    await openApp(page);
    await expect(page.getByTestId('restore-came')).toBeVisible();
    await page.getByTestId('restore-pick').click();
    await typeKey(page, copy.key);
    await expect(page.getByTestId('restore-done')).toBeVisible();
    await expect(page.getByTestId('open').first()).toContainText('Karim');
    expect((await disk(page)).record).toEqual(mine);
});

test('a record that came back damaged is set aside, never deleted, for a whole copy that is chosen', async ({
    page,
}) => {
    const older = await oldPhone(page);
    await write(page, 'Karim', {amount: '9'});
    const fresher = (await disk(page)).record as {name: string; data: string};
    // What Android brought back holds the most, but its end is cut. The chosen copy is whole, and older.
    const cut = btoa(atob(fresher.data).slice(0, -20));
    await page.evaluate(() => localStorage.clear());
    await set(page, 'maktuba.record', JSON.stringify({name: fresher.name, data: cut}));
    await set(page, 'fake.file', older.data);
    await openApp(page);
    await page.getByTestId('restore-pick').click();
    await typeKey(page, older.key);
    // Before, the app was stuck here: the record on the phone could not be read, and no copy was taken.
    await expect(page.getByTestId('restore-done')).toBeVisible();
    expect((await disk(page)).record).toMatchObject({name: fresher.name, data: older.data});
    expect(await stored(page)).toHaveLength(3);
    // What came back is still on the phone, byte for byte, under another name.
    const aside = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('maktuba.record.damaged') ?? 'null'),
    );
    expect(aside).toEqual({name: fresher.name, data: cut});

    // The same when what came back has one changed byte in an entry, and the chosen copy is whole.
    const bytes = Uint8Array.from(atob(fresher.data), (c) => c.charCodeAt(0));
    bytes[bytes.length - 49] = (bytes[bytes.length - 49] as number) ^ 1;
    const hurt = btoa(String.fromCharCode(...bytes));
    await page.evaluate(() => localStorage.clear());
    await set(page, 'maktuba.record', JSON.stringify({name: fresher.name, data: hurt}));
    await set(page, 'fake.file', fresher.data);
    await openApp(page);
    await page.getByTestId('restore-pick').click();
    await typeKey(page, older.key);
    await expect(page.getByTestId('restore-done')).toBeVisible();
    expect((await disk(page)).record?.data).toBe(fresher.data);

    // Alone, with no copy chosen, it is refused and stays where it is.
    await page.evaluate(() => localStorage.clear());
    await set(page, 'maktuba.record', JSON.stringify({name: fresher.name, data: hurt}));
    await openApp(page);
    await typeKey(page, older.key);
    await expect(page.getByTestId('restore-problem')).toContainText('This copy could not be read.');
    expect(await disk(page)).toEqual({local: null, record: {name: fresher.name, data: hurt}});
});

test('a phone that already holds entries is not offered a restore', async ({page}) => {
    await oldPhone(page);
    await expect(page.getByTestId('restore-have')).toHaveCount(0);
    await openApp(page);
    await expect(page.getByTestId('restore-have')).toHaveCount(0);
});

test('the old phone only shows the record once another phone continues it', async ({page}) => {
    await oldPhone(page);
    const before = (await disk(page)).record?.data;
    await set(page, 'fake.folder', 'moved');
    await openApp(page);
    expect(await read(page, 'read-only')).toMatch(
        /^This record is now used on another phone\. On this phone it can only be read, as it was on \d+ \S+ \d{4}\.$/,
    );
    await expect(page.getByTestId('add')).toHaveCount(0);
    await expect(page.getByTestId('copy-problem')).toHaveCount(0);
    await expectAccessible(page);
    // It can still be read. A try to write says why not, and writes nothing.
    await page.getByTestId('open').first().click();
    await page.getByTestId('person-add').click();
    await expect(page.getByTestId('refused')).toContainText('This record is now used on another phone.');
    await expect(page.getByTestId('amount')).toHaveCount(0);
    expect((await disk(page)).record?.data).toBe(before);
    await expectAccessible(page);
});

test('in Arabic, the restore as approved @rtl-only', async ({page}) => {
    const copy = await oldPhone(page);
    await newPhone(page, btoa('x'));
    expect(await read(page, 'restore-have')).toBe('لديّ نسخة من سجلّي');
    await page.getByTestId('restore-have').click();
    await expect(page.locator('mk-restore h1')).toHaveText('استرجاع سجلّك');
    await expect(page.locator('mk-restore h2')).toHaveText(['1. النسخة', '2. المفتاح']);
    await expect(page.locator('mk-restore .body p')).toHaveText([
        'ملف نسختك يبدأ اسمه بـ maktuba-، وهو في المجلّد الذي اخترته، مثلًا في Google Drive.',
        'لا يفتح النسخة إلا مفتاحك، وهو على ورقتك المطبوعة.',
    ]);
    expect(await read(page, 'restore-pick')).toBe('اختيار الملف');
    expect(await read(page, 'restore-photo')).toBe('تصوير المفتاح المطبوع');
    expect(await read(page, 'restore-type')).toBe('كتابة المفتاح');
    await page.getByTestId('restore-pick').click();
    expect(await read(page, 'restore-problem')).toBe('هذا الملف ليس سجلّ «مكتوبة». لم يتغيّر شيء.');
    await set(page, 'fake.pick', 'fails');
    await page.getByTestId('restore-pick').click();
    expect(await read(page, 'restore-problem')).toBe(
        'تعذّرت قراءة هذه النسخة. لم يتغيّر شيء. في المجلّد أيضًا النسخة التي قبلها، وينتهي اسمها بـ .old.',
    );
    await set(page, 'fake.pick', null);
    await set(page, 'fake.file', copy.data);
    await page.getByTestId('restore-pick').click();
    expect(await read(page, 'restore-day')).toMatch(/^نسخة حُفظت في \d+ \S+ \d{4} الساعة \d\d:\d\d$/);
    await page.getByTestId('restore-type').click();
    expect(await read(page, 'restore-open')).toBe('فتح السجلّ');
    await typeKey(page, copy.key);
    expect(await read(page, 'restore-done')).toMatch(/^عاد سجلّك كما كان في \d+ \S+ \d{4}\. حسنًا$/);

    // The same record on the phone it came from.
    await set(page, 'maktuba.copy', null);
    await set(page, 'fake.copy', null);
    await set(page, 'fake.folder', 'moved');
    await openApp(page);
    expect(await read(page, 'read-only')).toMatch(
        /^يستمرّ هذا السجلّ الآن على هاتف آخر\. هنا يمكن قراءته فقط، كما كان في \d+ \S+ \d{4}\.$/,
    );

    // And when Android brought it back.
    await set(page, 'maktuba.local', null);
    await openApp(page);
    expect(await read(page, 'restore-came')).toBe('عاد سجلّك مع هذا الهاتف. لا يفتحه إلا مفتاحك.');
});

for (const theme of ['light', 'dark'] as const) {
    test(`no accessibility problems on the restore screens, ${theme} theme @rtl`, async ({page}) => {
        const copy = await oldPhone(page);
        await newPhone(page, btoa('x'));
        await setTheme(page, theme);
        await expectAccessible(page);
        await page.getByTestId('restore-have').click();
        await expectAccessible(page);
        await page.getByTestId('restore-pick').click();
        await expect(page.getByTestId('restore-problem')).toBeVisible();
        await expectAccessible(page);
        await set(page, 'fake.file', copy.data);
        await page.getByTestId('restore-pick').click();
        await expectAccessible(page);
        await typeKey(page, '1234');
        await expect(page.getByTestId('restore-problem')).toBeVisible();
        await expectAccessible(page);
        await typeKey(page, copy.key);
        await expect(page.getByTestId('restore-done')).toBeVisible();
        await expectAccessible(page);
    });
}
