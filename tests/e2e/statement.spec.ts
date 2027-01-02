import type {Page} from '@playwright/test';
import {fakeAndroid, nativeCalls, pressBack} from './support/native-fake';
import {bare, expect, expectAccessible, openApp, read, setTheme, test, write} from './support/test';

const openPerson = (page: Page, name: string) =>
    page.getByTestId('open').filter({hasText: name}).first().click();

test('the text is shown first, and exactly this text goes to the share menu', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Youssef', {amount: '300', currency: 'EUR'});
    await write(page, 'Samir', {amount: '77', currency: 'EUR'});
    await openPerson(page, 'Youssef');
    await page.getByTestId('open-statement').click();
    const shown = (await page.getByTestId('statement').textContent()) ?? '';
    expect(bare(shown)).toMatch(
        /^Statement with Youssef .*: I lent Youssef 300 EUR Youssef still owes me: • 300 EUR$/,
    );
    const sent = async (method: string) =>
        (await nativeCalls(page, 'Maktuba')).filter((c) => c.method === method).map((c) => c.options);
    // Nothing before a tap.
    expect(await sent('share')).toEqual([]);
    await page.getByTestId('send').click();
    await expect.poll(() => sent('share')).toEqual([{text: shown}]);
    await page.getByTestId('copy').click();
    await expect(page.getByTestId('copy')).toHaveText('Copied');
    expect(await sent('copy')).toEqual([{text: shown}]);
    await expect(page.getByTestId('copy')).toHaveText('Copy the text');
    await expect(page.getByTestId('failed')).toHaveCount(0);
    await pressBack(page);
    await expect(page.getByTestId('person-name')).toBeVisible();
});

test('the language is only that of the text', async ({page}) => {
    await openApp(page);
    await write(page, 'Youssef', {amount: '300', currency: 'EUR'});
    await openPerson(page, 'Youssef');
    await page.getByTestId('open-statement').click();
    await expect(page.getByTestId('language-en')).toBeChecked();
    await page.getByTestId('language-ar').check();
    await expect(page.getByTestId('statement')).toHaveAttribute('dir', 'rtl');
    expect(await read(page, 'statement')).toContain('أقرضتُ Youssef 300 EUR');
    await expect(page.getByTestId('send')).toHaveText('Send (WhatsApp, email…)');
    await page.getByTestId('statement-back').click();
    expect(await read(page, 'person-open')).toBe('Youssef owes you 300 EUR');
});

test('notes are off, the agreement is on, and both can be switched', async ({page}) => {
    await openApp(page);
    await write(page, 'Youssef', {amount: '300', currency: 'EUR'});
    await openPerson(page, 'Youssef');
    await page.getByTestId('open-statement').click();
    await expect(page.getByTestId('with-notes')).toHaveCount(0);
    await expect(page.getByTestId('with-agreed')).toHaveCount(0);
    await page.getByTestId('statement-back').click();

    await page.getByTestId('agreed').click();
    await page.getByTestId('text').fill('In June');
    await page.getByTestId('form-save').click();
    await page.getByTestId('line').click();
    await page.getByTestId('entry-correct').click();
    await page.getByTestId('more').click();
    await page.getByTestId('note').fill('for the car');
    await page.getByTestId('save').click();
    await page.getByTestId('open-statement').click();
    const text = page.getByTestId('statement');
    // Same words as the title on the person's page.
    await expect(page.getByTestId('with-agreed')).toHaveAccessibleName('Include what we agreed');
    await expect(text).toContainText('Agreed: In June');
    await expect(text).not.toContainText('for the car');
    await page.getByTestId('with-notes').click();
    await page.getByTestId('with-agreed').click();
    await expect(text).toContainText('Note: for the car');
    await expect(text).not.toContainText('In June');
    // The choice is made each time: a private note is never added because of last time.
    await page.getByTestId('statement-back').click();
    await page.getByTestId('open-statement').click();
    await expect(page.getByTestId('with-notes')).toHaveAttribute('aria-checked', 'false');
});

test('when nothing is open it is still there, without the old agreement', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openPerson(page, 'Karim');
    await page.getByTestId('agreed').click();
    await page.getByTestId('text').fill('In June');
    await page.getByTestId('form-save').click();
    await page.getByTestId('person-full').click();
    await page.getByTestId('save').click();
    await page.getByTestId('open-statement').click();
    await expect(page.getByTestId('statement')).toContainText('Nothing remains');
    await expect(page.getByTestId('statement')).not.toContainText('In June');
    await expect(page.getByTestId('with-agreed')).toHaveAttribute('aria-checked', 'false');
});

test('nothing to tell: no statement', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openPerson(page, 'Karim');
    await page.getByTestId('line').click();
    await page.getByTestId('entry-correct').click();
    await page.getByTestId('cancel').click();
    await page.getByTestId('cancel-yes').click();
    await expect(page.getByTestId('line')).toHaveCount(1);
    await expect(page.getByTestId('open-statement')).toHaveCount(0);
});

test('a share menu or a copy that fails says so', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openPerson(page, 'Karim');
    await page.getByTestId('open-statement').click();
    await page.evaluate(() => {
        Object.defineProperty(navigator, 'share', {value: undefined, configurable: true});
        Object.defineProperty(navigator, 'clipboard', {value: undefined, configurable: true});
    });
    await page.getByTestId('send').click();
    await expect(page.getByTestId('failed')).toBeVisible();
    await page.getByTestId('copy').click();
    await expect(page.getByTestId('failed')).toBeVisible();
    await expect(page.getByTestId('copy')).toHaveText('Copy the text');
});

test('forgiving says that the statement can tell them', async ({page}) => {
    await openApp(page);
    await write(page, 'Samir', {amount: '5'});
    await openPerson(page, 'Samir');
    await page.getByTestId('forgive').click();
    expect(await read(page, 'stays')).toBe(
        'It stays in the history, with its date. You can send the statement so Samir knows.',
    );
});

test('in Arabic, as approved @rtl-only', async ({page}) => {
    await openApp(page);
    await write(page, 'يوسف', {amount: '300', currency: 'EUR'});
    await write(page, 'يوسف', {way: 'received', amount: '200', currency: 'EUR'});
    await openPerson(page, 'يوسف');
    await expect(page.getByTestId('open-statement')).toContainText('إرسال معاملاتنا إلى');
    await page.getByTestId('open-statement').click();
    expect(bare(await page.getByRole('heading').innerText())).toBe('كشف حساب يوسف');
    await expect(page.getByTestId('language-ar')).toBeChecked();
    const said = await read(page, 'statement');
    expect(said).toContain('أقرضتُ يوسف 300 EUR');
    expect(said).toContain('استلمتُ من يوسف 200 EUR سدادًا للدَّين');
    expect(said).toContain('الباقي لي عند يوسف:');
});

for (const theme of ['light', 'dark'] as const) {
    test(`no accessibility problems on the statement, ${theme} theme @rtl`, async ({page}) => {
        await openApp(page);
        await setTheme(page, theme);
        await write(page, 'Karim', {amount: '5'});
        await openPerson(page, 'Karim');
        await page.getByTestId('agreed').click();
        await page.getByTestId('text').fill('In June');
        await page.getByTestId('form-save').click();
        await expectAccessible(page);
        await page.getByTestId('open-statement').click();
        await expectAccessible(page);
        for (const id of ['language-en', 'with-agreed', 'send', 'copy', 'statement-back'])
            expect((await page.getByTestId(id).boundingBox())?.height, id).toBeGreaterThanOrEqual(44);
    });
}
