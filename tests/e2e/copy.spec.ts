import type {Page} from '@playwright/test';
import {appActive, fakeAndroid, nativeCalls, pressBack} from './support/native-fake';
import {expect, expectAccessible, openApp, read, setTheme, stored, test, write} from './support/test';

const set = (page: Page, key: string, value: string | null) =>
    page.evaluate(
        ([k, v]) =>
            v === null
                ? localStorage.removeItem(k as string)
                : localStorage.setItem(k as string, v as string),
        [key, value],
    );

/** The record on the fake phone and its copy in the fake folder, as they were written. */
const files = (page: Page) =>
    page.evaluate(() => ({
        record: JSON.parse(localStorage.getItem('maktuba.record') ?? 'null') as {
            name: string;
            data: string;
        } | null,
        copy: JSON.parse(localStorage.getItem('maktuba.folder') ?? 'null') as {
            name: string;
            data: string;
        } | null,
    }));

/** The copy in the folder is the record file itself, under the record's own name. */
async function expectCopied(page: Page) {
    await expect
        .poll(async () => {
            const {record, copy} = await files(page);
            return record !== null && copy?.data === record.data && copy.name === `maktuba-${record.name}`;
        })
        .toBe(true);
}

/** A phone where no folder was ever chosen, and the question was never asked. */
async function newPhone(page: Page) {
    await fakeAndroid(page);
    await openApp(page);
    await set(page, 'fake.copy', 'new');
    await openApp(page);
}

test('the folder is asked once, after the first saved entry, and every change is copied', async ({page}) => {
    await newPhone(page);
    // Nothing to copy yet: nothing is asked or said.
    await expect(page.getByTestId('home-empty')).toBeVisible();
    await expect(page.getByTestId('copy-none')).toHaveCount(0);

    await write(page, 'Karim', {amount: '5'}, 'copy-ask');
    await expect(page.getByTestId('copy-ask')).toHaveText('Choose where your copy is kept');
    expect((await files(page)).copy).toBeNull();
    await page.getByTestId('copy-folder').click();
    await expect(page.getByTestId('copy-ask')).toHaveCount(0);
    await expect(page.getByTestId('add')).toBeVisible();
    await expectCopied(page);
    await expect(page.getByTestId('copy-none')).toHaveCount(0);
    await expect(page.getByTestId('copy-problem')).toHaveCount(0);

    await write(page, 'Karim', {amount: '7'});
    await expect(page.getByTestId('copy-ask')).toHaveCount(0);
    await expectCopied(page);
    expect(await stored(page)).toHaveLength(3);
});

test('"Not now" keeps a line on home until a folder is chosen', async ({page}) => {
    await newPhone(page);
    await write(page, 'Karim', {amount: '5'}, 'copy-ask');
    // A folder screen closed without a folder leaves the question open.
    await set(page, 'fake.folder', 'cancel');
    await page.getByTestId('copy-folder').click();
    await expect(page.getByTestId('copy-ask')).toBeVisible();
    await expect(page.getByTestId('folder-problem')).toHaveCount(0);
    // A phone with no folder screen says so.
    await set(page, 'fake.folder', 'none');
    await page.getByTestId('copy-folder').click();
    await expect(page.getByTestId('folder-problem')).toHaveText(
        'This phone could not open the screen to choose a folder.',
    );

    await page.getByTestId('copy-later').click();
    expect(await read(page, 'copy-none')).toBe('No copy outside the phone yet. Choose a folder');
    await openApp(page);
    await expect(page.getByTestId('copy-none')).toBeVisible();
    // Not asked a second time.
    await write(page, 'Karim', {amount: '7'});
    await expect(page.getByTestId('copy-ask')).toHaveCount(0);
    expect((await files(page)).copy).toBeNull();

    await set(page, 'fake.folder', null);
    await page.getByTestId('copy-none').click();
    await expect(page.getByTestId('copy-none')).toHaveCount(0);
    await expectCopied(page);
});

test('the Back button on the question means "Not now"', async ({page}) => {
    await newPhone(page);
    await write(page, 'Karim', {amount: '5'}, 'copy-ask');
    await expect(page.getByTestId('copy-ask')).toBeVisible();
    await pressBack(page);
    await expect(page.getByTestId('copy-none')).toBeVisible();
    await openApp(page);
    await write(page, 'Karim', {amount: '7'});
    await expect(page.getByTestId('copy-ask')).toHaveCount(0);
});

test('a copy that cannot be written says so, changes nothing in the record, and is tried again', async ({
    page,
}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await expectCopied(page);
    const before = (await files(page)).copy;

    await set(page, 'fake.folder', 'fails');
    await write(page, 'Karim', {amount: '7'});
    await expect(page.getByTestId('copy-problem')).toContainText(
        'The copy could not be written. Your record is still on this phone. Last copy:',
    );
    expect(await read(page, 'copy-problem')).toMatch(
        /Last copy: \d+ \S+, \d\d:\d\d\. Try again Send a backup of my record$/,
    );
    // The entry is saved, and the copy before it is untouched.
    expect(await stored(page)).toHaveLength(3);
    expect((await files(page)).copy).toEqual(before);
    await expectAccessible(page);

    await page.getByTestId('copy-retry').click();
    await expect(page.getByTestId('copy-problem')).toBeVisible();
    await page.getByTestId('copy-send').click();
    const sent = (await nativeCalls(page, 'Maktuba')).filter((c) => c.method === 'recordSend');
    expect(sent.map((c) => c.options.name)).toEqual([(await files(page)).record?.name]);

    // The next opening tries by itself, and the line goes when the copy is written.
    await openApp(page);
    await expect(page.getByTestId('copy-problem')).toBeVisible();
    await set(page, 'fake.folder', null);
    await openApp(page);
    await expect(page.getByTestId('copy-problem')).toHaveCount(0);
    await expectCopied(page);
});

test('"Try again" writes the copy when the folder works again', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await set(page, 'fake.folder', 'fails');
    await write(page, 'Karim', {amount: '5'});
    // No copy was ever written: no date to give.
    await expect(page.getByTestId('copy-problem')).toBeVisible();
    await expect(page.getByTestId('copy-problem')).not.toContainText('Last copy');
    await set(page, 'fake.folder', null);
    await page.getByTestId('copy-retry').click();
    await expect(page.getByTestId('copy-problem')).toHaveCount(0);
    await expectCopied(page);
});

test('a folder that is gone asks for a new one', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await set(page, 'fake.folder', 'gone');
    await write(page, 'Karim', {amount: '5'});
    await expect(page.getByTestId('copy-problem')).toContainText(
        'The folder for your copy is no longer there. Your record is still on this phone.',
    );
    await expect(page.getByTestId('copy-retry')).toHaveCount(0);
    await set(page, 'fake.folder', null);
    await page.getByTestId('copy-choose').click();
    await expect(page.getByTestId('copy-problem')).toHaveCount(0);
    await expectCopied(page);
});

test('another copy found in the folder is said once', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await set(page, 'fake.folder', 'other');
    await write(page, 'Karim', {amount: '5'});
    await expect(page.getByTestId('copy-other')).toContainText(
        'This folder already holds the copy of another record. It was left as it is. Your copy is written beside it.',
    );
    await expectCopied(page);
    await expectAccessible(page);
    await openApp(page);
    await page.getByTestId('copy-ok').click();
    await expect(page.getByTestId('copy-other')).toHaveCount(0);
    await write(page, 'Karim', {amount: '7'});
    await openApp(page);
    await expect(page.getByTestId('copy-other')).toHaveCount(0);
});

test('killed while the copy is written: the entry is saved, and the copy follows at the next opening', async ({
    page,
}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await expectCopied(page);
    await set(page, 'fake.kill', 'while copying');
    await write(page, 'Karim', {amount: '7'});
    await expect(page.getByTestId('add')).toBeVisible();
    await set(page, 'fake.kill', null);
    await openApp(page);
    expect(await stored(page)).toHaveLength(3);
    await expectCopied(page);
    await expect(page.getByTestId('copy-problem')).toHaveCount(0);
});

test('a slow folder does not hold the save back', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await set(page, 'fake.kill', 'while copying');
    await write(page, 'Karim', {amount: '5'});
    // The copy never answers, and the entry is on home all the same.
    await expect(page.getByTestId('add')).toBeVisible();
    expect(await stored(page)).toHaveLength(2);
});

test('time spent in the folder screen does not lock', async ({page}) => {
    await page.clock.install();
    await newPhone(page);
    await write(page, 'Karim', {amount: '5'}, 'copy-ask');
    await set(page, 'fake.folder', 'cancel');
    await set(page, 'fake.prompt', 'cancel');
    await page.getByTestId('copy-folder').click();
    await appActive(page, false);
    await page.clock.fastForward(120_000);
    await appActive(page, true);
    await expect(page.getByTestId('lock-text')).toHaveCount(0);
    await expect(page.getByTestId('copy-ask')).toBeVisible();
});

test('in Arabic, the copy as approved @rtl-only', async ({page}) => {
    await newPhone(page);
    await write(page, 'Karim', {amount: '5'}, 'copy-ask');
    await expect(page.locator('mk-copy h1')).toHaveText('نسخة خارج الهاتف');
    expect(await read(page, 'copy-ask')).toBe('اختيار مكان حفظ نسختك');
    await expect(page.locator('mk-copy .body p')).toHaveText([
        'بعد كل تغيير، يحفظ تطبيق «مكتوبة» نسخة مشفّرة من سجلّك في مجلّد من اختيارك، مثلًا في Google Drive.',
        'لا يفتح النسخة إلا مفتاحك. إذا فقدت الهاتف والمفتاح معًا، فلا أحد يستطيع استرجاع سجلّك.',
        'تطبيق «مكتوبة» لا يتصل بالإنترنت. تطبيق المجلّد، مثل Drive، هو الذي يرسل النسخة.',
    ]);
    expect(await read(page, 'copy-folder')).toBe('اختيار مجلّد');
    expect(await read(page, 'copy-later')).toBe('ليس الآن');
    await set(page, 'fake.folder', 'none');
    await page.getByTestId('copy-folder').click();
    expect(await read(page, 'folder-problem')).toBe('تعذّر فتح شاشة اختيار المجلّد على هذا الهاتف.');
    await page.getByTestId('copy-later').click();
    expect(await read(page, 'copy-none')).toBe('لا توجد نسخة خارج الهاتف بعد. اختيار مجلّد');

    await set(page, 'fake.folder', 'other');
    await page.getByTestId('copy-none').click();
    expect(await read(page, 'copy-other')).toBe(
        'في هذا المجلّد نسخة لسجلّ آخر. تُركت كما هي، ونسختك تُحفظ بجانبها. حسنًا',
    );
    await set(page, 'fake.folder', 'fails');
    await write(page, 'Karim', {amount: '7'});
    expect(await read(page, 'copy-problem')).toMatch(
        /^تعذّر حفظ النسخة\. سجلّك محفوظ على هذا الهاتف\. آخر نسخة: \d+ \S+، \d\d:\d\d\. إعادة المحاولة إرسال نسخة احتياطية من سجلّي$/,
    );
    await set(page, 'fake.folder', 'gone');
    await page.getByTestId('copy-retry').click();
    await expect
        .poll(() => read(page, 'copy-problem'))
        .toMatch(
            /^مجلّد نسختك لم يعد موجودًا\. سجلّك محفوظ على هذا الهاتف\. آخر نسخة: \d+ \S+، \d\d:\d\d\. اختيار مجلّد إرسال نسخة احتياطية من سجلّي$/,
        );
});

for (const theme of ['light', 'dark'] as const) {
    test(`no accessibility problems on the copy screens, ${theme} theme @rtl`, async ({page}) => {
        await newPhone(page);
        await write(page, 'Karim', {amount: '5'}, 'copy-ask');
        await setTheme(page, theme);
        await expect(page.getByTestId('copy-ask')).toBeVisible();
        await expectAccessible(page);
        await set(page, 'fake.folder', 'none');
        await page.getByTestId('copy-folder').click();
        await expect(page.getByTestId('folder-problem')).toBeVisible();
        await expectAccessible(page);
        await page.getByTestId('copy-later').click();
        await expect(page.getByTestId('copy-none')).toBeVisible();
        await expectAccessible(page);
        await set(page, 'fake.folder', 'other');
        await page.getByTestId('copy-none').click();
        await expect(page.getByTestId('copy-other')).toBeVisible();
        await set(page, 'fake.folder', 'gone');
        await write(page, 'Karim', {amount: '7'});
        await expect(page.getByTestId('copy-problem')).toBeVisible();
        await expectAccessible(page);
    });
}
