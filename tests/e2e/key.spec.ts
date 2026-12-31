import type {Page} from '@playwright/test';
import {digitsOf, grouped} from '../../src/lib/key';
import {fromBase64, makeSecret} from '../../src/lib/record-file';
import {appActive, fakeAndroid, nativeCalls, pressBack} from './support/native-fake';
import {expect, expectAccessible, keyIn, openApp, read, setTheme, stored, test, write} from './support/test';

const set = (page: Page, key: string, value: string | null) =>
    page.evaluate(
        ([k, v]) =>
            v === null
                ? localStorage.removeItem(k as string)
                : localStorage.setItem(k as string, v as string),
        [key, value],
    );

/** The phone's own file, as it is on the fake disk. */
const local = async (page: Page) =>
    JSON.parse((await page.evaluate(() => localStorage.getItem('maktuba.local'))) ?? '{}') as {
        secret?: string;
        locked?: {data: string; iv: string};
        checked?: string;
    };

const localText = (page: Page) => page.evaluate(() => localStorage.getItem('maktuba.local'));

/** The 40 digits of the key of the page, as on the printed sheet. */
const digits = async (page: Page) => digitsOf(fromBase64(keyIn((await localText(page)) ?? '')));

const prompts = async (page: Page) =>
    (await nativeCalls(page, 'Maktuba')).filter((c) => c.method === 'keyLock' || c.method === 'keyOpen');

/** The app as it is after the owner checked the printed key and opened once more: no spare left. */
async function checkedApp(page: Page) {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openApp(page);
    await page.getByTestId('check-key').click();
    await page.getByTestId('key-type').click();
    await page.getByTestId('key-typed').fill(await digits(page));
    await page.getByTestId('key-check').click();
    await expect(page.getByTestId('key-checked')).toBeVisible();
    await openApp(page);
}

test('the first save makes the key, and the next opening locks it in the phone', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    expect(await localText(page)).toBeNull();
    await write(page, 'Karim', {amount: '5'});
    expect((await local(page)).secret).toBeTruthy();
    expect(await prompts(page)).toHaveLength(0);

    await openApp(page);
    expect((await prompts(page)).map((c) => c.method)).toEqual(['keyLock']);
    expect((await prompts(page))[0]?.options.title).toBeTruthy();
    const kept = await local(page);
    expect(kept.locked).toBeTruthy();
    // Not checked yet: the spare stays, or removing the screen lock would lose the record.
    expect(kept.secret).toBeTruthy();

    await openApp(page);
    expect((await prompts(page)).map((c) => c.method)).toEqual(['keyOpen']);
    await expect(page.getByTestId('open')).toHaveCount(1);
});

test('the key is shown only after the phone asked again, and never when its question is closed', async ({
    page,
}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    // The next opening locks the key in the phone.
    await openApp(page);
    expect((await local(page)).locked).toBeTruthy();
    const before = (await prompts(page)).length;

    // Someone holds the open phone, and is not its owner: the question is closed, no key on screen.
    await set(page, 'fake.prompt', 'cancel');
    await page.getByTestId('check-key').click();
    await expect(page.getByTestId('check-key')).toBeVisible();
    await expect(page.getByTestId('key-digits')).toHaveCount(0);
    const asked = (await prompts(page)).slice(before);
    expect(asked.map((c) => [c.method, c.options.title])).toEqual([['keyOpen', 'Show your key']]);
    // The same from the settings.
    await page.getByTestId('open-settings').click();
    await page.getByTestId('open-key').click();
    await expect(page.getByTestId('key-digits')).toHaveCount(0);
    await expect(page.getByTestId('open-key')).toBeVisible();

    // The owner passes it: the key is shown.
    await set(page, 'fake.prompt', null);
    await page.getByTestId('open-key').click();
    await expect(page.getByTestId('key-digits')).toBeVisible();
});

test('a phone that lost its locked key still shows the key it holds', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openApp(page);
    // Not checked yet, so the spare is still there and the record is open.
    await set(page, 'fake.prompt', 'lost');
    await page.getByTestId('check-key').click();
    await expect(page.getByTestId('key-digits')).toBeVisible();
});

test('the record stays closed when the prompt is closed', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await set(page, 'fake.prompt', 'cancel');
    await page.goto('/');
    await expect(page.getByTestId('lock-text')).toBeVisible();
    await expect(page.getByTestId('open')).toHaveCount(0);
    await expectAccessible(page);
    await setTheme(page, 'dark');
    await expectAccessible(page);
    // Back leaves the app: there is nothing behind the lock.
    await pressBack(page);
    expect((await nativeCalls(page, 'App')).some((c) => c.method === 'minimizeApp')).toBe(true);

    await set(page, 'fake.prompt', null);
    await page.getByTestId('unlock').click();
    await expect(page.getByTestId('open')).toHaveCount(1);
    await expect(page.getByTestId('lock-text')).toHaveCount(0);
});

test('after a minute away the phone asks again, and what was being typed is still there', async ({page}) => {
    await page.clock.install();
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openApp(page);
    await page.getByTestId('add-with').click();
    await page.getByTestId('amount').fill('1234');

    // A short absence changes nothing.
    await appActive(page, false);
    await page.clock.fastForward(50_000);
    await appActive(page, true);
    await expect(page.getByTestId('amount')).toBeVisible();
    const before = (await prompts(page)).length;

    await set(page, 'fake.prompt', 'cancel');
    await appActive(page, false);
    await page.clock.fastForward(61_000);
    // Covered while still away: nothing of the record is on the screen when the owner comes back.
    await expect(page.getByTestId('lock-text')).toBeVisible();
    await expect(page.getByTestId('amount')).toBeHidden();
    await appActive(page, true);
    await expect(page.getByTestId('lock-text')).toBeVisible();
    expect((await prompts(page)).length).toBe(before + 1);

    await set(page, 'fake.prompt', null);
    await page.getByTestId('unlock').click();
    await expect(page.getByTestId('amount')).toHaveValue('1234');
    await page.getByTestId('save').click();
    await expect(page.getByTestId('saved')).toBeVisible();
    expect((await stored(page)).filter((c) => c.type === 'movement')).toHaveLength(2);
});

test('time spent in the print screen the app opened does not lock', async ({page}) => {
    await page.clock.install();
    await fakeAndroid(page, {print: 'late'});
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openApp(page);
    await page.getByTestId('open-export').click();
    await page.getByTestId('owner').fill('Yusuf');
    await page.getByTestId('print').click();
    await appActive(page, false);
    await page.clock.fastForward(180_000);
    await appActive(page, true);
    await set(page, 'fake.printed', '1');
    await page.clock.fastForward(1000);
    await expect(page.getByTestId('lock-text')).toHaveCount(0);
    await expect(page.getByTestId('export-hint')).toBeVisible();

    // The next absence counts again.
    await page.getByTestId('export-back').click();
    await set(page, 'fake.prompt', 'cancel');
    await appActive(page, false);
    await page.clock.fastForward(61_000);
    await appActive(page, true);
    await expect(page.getByTestId('lock-text')).toBeVisible();
});

test('a phone with no screen lock opens without a prompt, and says the risk in red', async ({page}) => {
    await fakeAndroid(page, {noLock: true});
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openApp(page);
    expect(await prompts(page)).toHaveLength(0);
    expect((await local(page)).locked).toBeUndefined();
    await expect(page.getByTestId('no-lock-mark')).toBeVisible();
    await expectAccessible(page);

    await page.getByTestId('open-settings').click();
    await expect(page.getByTestId('no-lock')).toBeVisible();
    const red = await page.getByTestId('no-lock').evaluate((el) => getComputedStyle(el).color);
    expect(red).toBe('rgb(163, 32, 26)');
    await expectAccessible(page);
    await setTheme(page, 'dark');
    await expectAccessible(page);
    await pressBack(page);
    await expectAccessible(page);
});

test('with a screen lock there is no red mark, and one set while away shows on return', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await expect(page.getByTestId('no-lock-mark')).toHaveCount(0);
    await page.getByTestId('open-settings').click();
    await expect(page.getByTestId('no-lock')).toHaveCount(0);
    await page.getByTestId('settings-back').click();

    await set(page, 'fake.secure', 'no');
    await appActive(page, false);
    await appActive(page, true);
    await expect(page.getByTestId('no-lock-mark')).toBeVisible();
});

test('the key is shown, printed, and checked by typing it', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    const key = await digits(page);
    expect(key).toHaveLength(40);
    await page.getByTestId('check-key').click();
    expect((await read(page, 'key-digits')).replace(/\s/g, '')).toBe(key);
    await expect(page.locator('mk-key .qr path')).toHaveCount(1);
    await expectAccessible(page);
    await setTheme(page, 'dark');
    await expectAccessible(page);

    // The sheet, as it goes to the phone's print screen.
    await page.getByTestId('key-print').click();
    await expect(page.locator('mk-key-sheet .qr path')).toHaveCount(1);
    await expectAccessible(page);
    await page.getByTestId('sheet-print').click();
    await expect
        .poll(async () => (await nativeCalls(page, 'Maktuba')).filter((c) => c.method === 'print').length)
        .toBe(1);
    const sent = (await nativeCalls(page, 'Maktuba')).find((c) => c.method === 'print');
    const sheet = String(sent?.options.html);
    expect(sheet.replace(/<[^>]+>/g, ' ').replace(/\s+/g, '')).toContain(key);
    expect(sheet).toContain(' d="M4 4h7v1h-7z');
    await pressBack(page);

    // Checking: a wrong digit, then the key of another record, then the right one in Arabic digits.
    await page.getByTestId('key-type').click();
    await expect(page.getByTestId('key-check')).toBeDisabled();
    const field = page.getByTestId('key-typed');
    await field.pressSequentially(key.slice(0, 10));
    await expect(field).toHaveValue(grouped(key.slice(0, 10)));
    await page.getByTestId('key-check').click();
    await expect(page.getByTestId('key-problem')).toBeVisible();
    await expectAccessible(page);
    const wrong = key.slice(0, 20) + ((Number(key[20]) + 1) % 10) + key.slice(21);
    await field.fill(wrong);
    await page.getByTestId('key-check').click();
    await expect(page.getByTestId('key-problem')).toBeVisible();
    const digit = await read(page, 'key-problem');
    await field.fill(digitsOf(makeSecret()));
    await page.getByTestId('key-check').click();
    await expect.poll(() => read(page, 'key-problem')).not.toBe(digit);
    expect((await local(page)).checked).toBeUndefined();

    await field.fill(grouped(key).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)] ?? d));
    await page.getByTestId('key-check').click();
    await expect(page.getByTestId('key-checked')).toBeVisible();
    expect((await local(page)).checked).toMatch(/^\d{4}-\d\d-\d\d$/);
    await expectAccessible(page);
    await page.getByTestId('key-back').click();
    await expect(page.getByTestId('open')).toHaveCount(1);
    await expect(page.getByTestId('check-key')).toHaveCount(0);
});

test('the spare key goes once the printed key is checked and the phone has opened', async ({page}) => {
    await checkedApp(page);
    const kept = await local(page);
    expect(kept.secret).toBeUndefined();
    expect(kept.locked).toBeTruthy();
    expect(kept.checked).toBeTruthy();
    await openApp(page);
    await expect(page.getByTestId('open')).toHaveCount(1);
    await write(page, 'Samir', {amount: '7'});
    expect((await stored(page)).filter((c) => c.type === 'movement')).toHaveLength(2);
});

test('screen lock removed before the key was checked: the record still opens', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openApp(page);
    expect((await local(page)).locked).toBeTruthy();

    await set(page, 'fake.prompt', 'lost');
    await set(page, 'fake.secure', 'no');
    await openApp(page);
    await expect(page.getByTestId('open')).toHaveCount(1);
    expect((await local(page)).locked).toBeUndefined();
    await write(page, 'Samir', {amount: '7'});
    expect((await stored(page)).filter((c) => c.type === 'movement')).toHaveLength(2);
});

test('the phone lost its key after the check: only the printed key opens the record', async ({page}) => {
    await checkedApp(page);
    const key = await digits(page);
    const before = await localText(page);
    await set(page, 'fake.prompt', 'lost');
    await page.goto('/');
    await expect(page.getByTestId('lock-lost')).toBeVisible();
    await expect(page.getByTestId('open')).toHaveCount(0);
    await expect(page.getByTestId('unlock')).toBeDisabled();
    await expectAccessible(page);

    // The key of another record opens nothing and changes nothing.
    await page.getByTestId('key-typed').fill(digitsOf(makeSecret()));
    await page.getByTestId('unlock').click();
    await expect(page.getByTestId('key-problem')).toBeVisible();
    await expectAccessible(page);
    expect(await localText(page)).toBe(before);

    await page.getByTestId('key-typed').fill(grouped(key));
    await page.getByTestId('unlock').click();
    await expect(page.getByTestId('open')).toHaveCount(1);
    const kept = await local(page);
    expect(kept.locked).toBeTruthy();
    expect(kept.checked).toBeTruthy();
    await write(page, 'Samir', {amount: '7'});
    await set(page, 'fake.prompt', null);
    await openApp(page);
    await expect(page.getByTestId('open')).toHaveCount(2);
});

test('a phone that cannot lock the key does not keep its owner out, and locks it when it can', async ({
    page,
}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await set(page, 'fake.prompt', 'broken');
    await openApp(page);
    await expect(page.getByTestId('open')).toHaveCount(1);
    expect((await local(page)).locked).toBeUndefined();
    await write(page, 'Samir', {amount: '7'});

    await set(page, 'fake.prompt', null);
    await openApp(page);
    await expect(page.getByTestId('open')).toHaveCount(2);
    expect((await local(page)).locked).toBeTruthy();
});

test('killed while the key is being locked: the record still opens', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    const before = await localText(page);
    await set(page, 'fake.kill', 'before the key');
    await page.goto('/');
    await page.waitForTimeout(300);
    expect(await localText(page)).toBe(before);
    await set(page, 'fake.kill', null);
    await openApp(page);
    await expect(page.getByTestId('open')).toHaveCount(1);
    expect((await stored(page)).filter((c) => c.type === 'movement')).toHaveLength(1);
});

test('Back closes the key screens one by one', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await page.getByTestId('open-settings').click();
    await page.getByTestId('open-key').click();
    await page.getByTestId('key-type').click();
    await expect(page.getByTestId('key-typed')).toBeVisible();
    await pressBack(page);
    await expect(page.getByTestId('key-digits')).toBeVisible();
    await pressBack(page);
    await expect(page.getByTestId('open-key')).toBeVisible();
    await pressBack(page);
    await expect(page.getByTestId('add')).toBeVisible();
});

test('in Arabic, as approved @rtl-only', async ({page}) => {
    await fakeAndroid(page, {noLock: true});
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    expect(await read(page, 'check-key')).toBe('لم يتمّ التحقق من مفتاحك بعد');
    // The arrow points the way the page is read.
    const turned = await page.locator('#check-key .flip').evaluate((el) => getComputedStyle(el).transform);
    expect(turned).toBe('matrix(-1, 0, 0, 1, 0, 0)');
    await page.getByTestId('open-settings').click();
    await expect(page.locator('mk-settings h1')).toHaveText('الإعدادات');
    expect(await read(page, 'no-lock')).toBe(
        'هذا الهاتف بلا قفل شاشة. كل من يمسكه يستطيع فتح سجلّك. يمكن تفعيل قفل الشاشة من إعدادات الهاتف.',
    );
    expect(await read(page, 'open-key')).toBe('مفتاحك لم يتمّ التحقق من مفتاحك بعد');
    await page.getByTestId('open-key').click();
    await expect(page.locator('mk-key .hint')).toHaveText(
        'هذا المفتاح يفتح نسختك على هاتف جديد. اطبعه واحفظه في البيت.',
    );
    await expect(page.locator('mk-key .loss')).toHaveText(
        'إن فقدت الهاتف وهذا المفتاح معًا، فلن يستطيع أحد استرجاع سجلّك، ولا حتى نحن.',
    );
    // The key itself stays 0-9, left to right.
    expect((await read(page, 'key-digits')).replace(/\s/g, '')).toBe(await digits(page));
    expect(await page.getByTestId('key-digits').evaluate((el) => getComputedStyle(el).direction)).toBe('ltr');
    expect(await read(page, 'key-print')).toBe('طباعة المفتاح');
    expect(await read(page, 'key-type')).toBe('كتابة المفتاح للتحقق');

    await page.getByTestId('key-print').click();
    const sheet = await read(page, 'sheet');
    expect(sheet).toContain('مكتوبة: مفتاح سجلّي');
    expect(sheet).toMatch(/أُنشئ في \d+ \S+ \d{4}/);
    expect(sheet).toContain(
        'هذا المفتاح يفتح النسخة المشفّرة من سجلّي على هاتف جديد. تُحفظ هذه الورقة في البيت، لا مع الهاتف.',
    );
    expect(sheet).toContain('كل من لديه هذه الورقة ونسخة من السجلّ يستطيع قراءته.');
    await page.getByTestId('key-back').click();

    await page.getByTestId('key-type').click();
    await expect(page.locator('mk-key-check h1')).toHaveText('التحقق من المفتاح');
    await expect(page.locator('mk-key-check label')).toHaveText('اكتب المفتاح من ورقتك المطبوعة.');
    expect(await read(page, 'key-check')).toBe('التحقق');
    await page.getByTestId('key-typed').fill('123');
    await page.getByTestId('key-check').click();
    expect(await read(page, 'key-problem')).toBe('يوجد رقم خاطئ أو ناقص. راجع الأرقام على ورقتك.');
    await page.getByTestId('key-typed').fill(digitsOf(makeSecret()));
    await page.getByTestId('key-check').click();
    await expect.poll(() => read(page, 'key-problem')).toBe('هذا ليس مفتاح هذا السجلّ.');
    await page.getByTestId('key-typed').fill(await digits(page));
    await page.getByTestId('key-check').click();
    expect(await read(page, 'key-checked')).toMatch(
        /^هذا مفتاحك\. احفظ الورقة في البيت\. تم التحقق من المفتاح في \d+ \S+$/,
    );
});

test('in Arabic, the closed record as approved @rtl-only', async ({page}) => {
    await checkedApp(page);
    await set(page, 'fake.prompt', 'cancel');
    await page.goto('/');
    expect(await read(page, 'lock-text')).toBe('سجلّك مشفَّر. افتحه ببصمتك أو بقفل الشاشة.');
    expect(await read(page, 'unlock')).toBe('فتح');
    expect((await prompts(page))[0]?.options.title).toBe('فتح مكتوبة');
    await set(page, 'fake.prompt', 'lost');
    await page.getByTestId('unlock').click();
    expect(await read(page, 'lock-lost')).toBe(
        'لم يعد هذا الهاتف قادرًا على فتح سجلّك بمفرده. لم يُغيَّر شيء ولم يُحذف شيء.',
    );
    await page.getByTestId('key-typed').fill(digitsOf(makeSecret()));
    await page.getByTestId('unlock').click();
    expect(await read(page, 'key-problem')).toBe(
        'هذا المفتاح لا يفتح هذا السجلّ. لم يتغيّر شيء على هذا الهاتف.',
    );
});

for (const theme of ['light', 'dark'] as const) {
    test(`no accessibility problems on the key screens, ${theme} theme @rtl`, async ({page}) => {
        await fakeAndroid(page, {noLock: true});
        await openApp(page);
        await write(page, 'Karim', {amount: '5'});
        await setTheme(page, theme);
        await expectAccessible(page);
        await page.getByTestId('open-settings').click();
        await expectAccessible(page);
        await page.getByTestId('open-key').click();
        await expect(page.locator('mk-key .qr path')).toHaveCount(1);
        await expectAccessible(page);
        await page.getByTestId('key-print').click();
        await expectAccessible(page);
        await page.getByTestId('key-back').click();
        await page.getByTestId('key-type').click();
        await page.getByTestId('key-typed').fill('12');
        await page.getByTestId('key-check').click();
        await expect(page.getByTestId('key-problem')).toBeVisible();
        await expectAccessible(page);
    });
}

test('no picture of the screen can be taken while the key is on it', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    const shields = async () =>
        (await nativeCalls(page, 'Maktuba')).filter((c) => c.method === 'shield').map((c) => c.options.on);
    expect(await shields()).toEqual([]);
    await page.getByTestId('check-key').click();
    await expect(page.getByTestId('key-digits')).toBeVisible();
    expect(await shields()).toEqual([true]);
    await page.getByTestId('key-type').click();
    expect(await shields()).toEqual([true]);
    await pressBack(page);
    await pressBack(page);
    await expect(page.getByTestId('add')).toBeVisible();
    expect(await shields()).toEqual([true, false]);
});

test('a key typed when there is no record to open is taken, but not called checked', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    // The phone lost what it kept, no spare is left, and nothing was ever written.
    await set(
        page,
        'maktuba.local',
        JSON.stringify({
            phone: '22222222-2222-4222-8222-222222222222',
            record: '11111111-1111-4111-8111-111111111111',
            locked: {data: 'x', iv: 'fake'},
            checked: '2026-01-01',
        }),
    );
    await set(page, 'fake.prompt', 'lost');
    await page.goto('/');
    await expect(page.getByTestId('lock-lost')).toBeVisible();
    await set(page, 'fake.prompt', null);
    await page.getByTestId('key-typed').fill(digitsOf(makeSecret()));
    await page.getByTestId('unlock').click();
    await expect(page.getByTestId('home-empty')).toBeVisible();
    // Nothing proved that this is the key on the printed sheet.
    expect((await local(page)).checked).toBeUndefined();
});

test('a photo of the printed key checks it, and any other photo changes nothing', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    const key = await digits(page);
    await page.getByTestId('check-key').click();

    // No camera app, a photo not taken, a photo with no code, a code that is no key, another key.
    await page.getByTestId('key-photo').click();
    await expect(page.getByTestId('photo-problem')).toContainText('camera');
    await expectAccessible(page);
    await set(page, 'fake.photo', 'cancel');
    await page.getByTestId('key-photo').click();
    await expect(page.getByTestId('photo-problem')).toHaveCount(0);
    for (const photo of ['none', 'https://example.org/', `maktuba-key-1:${key.slice(0, 39)}`]) {
        await set(page, 'fake.photo', photo);
        await page.getByTestId('key-photo').click();
        await expect(page.getByTestId('photo-problem')).toContainText('No key was found');
        await set(page, 'fake.photo', 'cancel');
        await page.getByTestId('key-photo').click();
        await expect(page.getByTestId('photo-problem')).toHaveCount(0);
    }
    await set(page, 'fake.photo', `maktuba-key-1:${digitsOf(makeSecret())}`);
    await page.getByTestId('key-photo').click();
    await expect(page.getByTestId('photo-problem')).toHaveText('This is not the key for this record.');
    expect((await local(page)).checked).toBeUndefined();
    await expect(page.getByTestId('key-checked')).toHaveCount(0);

    await set(page, 'fake.photo', `maktuba-key-1:${key}`);
    await page.getByTestId('key-photo').click();
    await expect(page.getByTestId('key-checked')).toContainText('This is your key');
    await expect(page.getByTestId('photo-problem')).toHaveCount(0);
    expect((await local(page)).checked).toMatch(/^\d{4}-\d\d-\d\d$/);
    await expectAccessible(page);
    await page.getByTestId('key-back').click();
    await expect(page.getByTestId('check-key')).toHaveCount(0);
});

test('time spent in the camera app does not lock', async ({page}) => {
    await page.clock.install();
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openApp(page);
    await page.getByTestId('check-key').click();
    await set(page, 'fake.photo', 'none');
    await set(page, 'fake.prompt', 'cancel');
    await page.getByTestId('key-photo').click();
    await appActive(page, false);
    await page.clock.fastForward(120_000);
    await appActive(page, true);
    await expect(page.getByTestId('lock-text')).toHaveCount(0);
    await expect(page.getByTestId('photo-problem')).toBeVisible();
});

test('in Arabic, the photo of the key as approved @rtl-only', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await page.getByTestId('check-key').click();
    expect(await read(page, 'key-photo')).toBe('تصوير المفتاح المطبوع للتحقق');
    await expect(page.locator('mk-key .note')).toHaveText(
        'التقط الصورة ثم أكّدها. بعدها يقرؤها تطبيق «مكتوبة» على هذا الهاتف ويحذفها فورًا.',
    );
    await page.getByTestId('key-photo').click();
    expect(await read(page, 'photo-problem')).toBe('تعذّر فتح الكاميرا. يمكن كتابة المفتاح بدلًا من ذلك.');
    await setTheme(page, 'dark');
    await expectAccessible(page);
    await set(page, 'fake.photo', 'none');
    await page.getByTestId('key-photo').click();
    await expect
        .poll(() => read(page, 'photo-problem'))
        .toBe('لم يُعثر على مفتاح في الصورة. يمكن إعادة التصوير بحيث يظهر الرمز كاملًا، أو كتابة المفتاح.');
});
