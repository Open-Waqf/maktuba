import type {Page} from '@playwright/test';
import {fakeAndroid, pressBack} from './support/native-fake';
import {bare, expect, expectAccessible, openApp, read, setTheme, test, write} from './support/test';

const openPerson = (page: Page, name: string) =>
    page.getByTestId('open').filter({hasText: name}).first().click();
/** Every line of history, without the day: it changes with the calendar. */
const lines = async (page: Page) =>
    (await page.getByTestId('line').allInnerTexts()).map((l) => bare(l).replace(/ \d+ [A-Z][a-z]+/, ''));
const breakSaving = (page: Page) =>
    page.evaluate(() => {
        Storage.prototype.setItem = () => {
            throw new Error('full');
        };
    });

test('I forgive all of it, with the verse, and a forgiveness written by mistake can be cancelled', async ({
    page,
}) => {
    await openApp(page);
    await write(page, 'Samir', {amount: '3000', currency: 'MAD'});
    await openPerson(page, 'Samir');
    await expect(page.getByTestId('forgiven')).toHaveCount(0);
    await page.getByTestId('forgive').click();
    await expect(page.getByRole('heading', {name: 'Forgive a debt'})).toBeVisible();
    expect(await read(page, 'forgive-now')).toBe('Samir owes you 3 000 MAD');
    expect(bare(await page.getByTestId('amount').inputValue())).toBe('3 000');
    await expect(page.getByTestId('amount')).not.toBeFocused();
    await expect(page.getByTestId('forgive-all')).toHaveAttribute('aria-pressed', 'true');
    expect(await read(page, 'after')).toBe('After saving: No debt between you in MAD');
    await expect(page.getByTestId('verse')).toContainText('Al-Baqarah 280');
    expect(await read(page, 'forgive-check')).toContain('written by mistake can be cancelled later');
    await page.getByTestId('forgive-save').click();
    await expect(page.getByTestId('saved')).toHaveText('Entry saved');
    await expect(page.getByTestId('saved-correct')).toHaveCount(0);
    expect(await read(page, 'person-open')).toBe('Nothing open');
    expect(await lines(page)).toEqual(['Forgiven by me 3 000 MAD', 'Lent 3 000 MAD']);
    await expect(page.getByTestId('forgive')).toHaveCount(0);
    // Still there after closing the app.
    await page.reload();
    await page.getByTestId('fold').click();
    await openPerson(page, 'Samir');
    expect(await lines(page)).toEqual(['Forgiven by me 3 000 MAD', 'Lent 3 000 MAD']);
    // Written by mistake: it is cancelled, the line stays crossed out, and the debt is back.
    await page.getByTestId('line').first().click();
    expect(await read(page, 'cancel-after')).toContain('Samir owes you 3 000 MAD');
    await page.getByTestId('cancel-yes').click();
    expect(await read(page, 'person-open')).toBe('Samir owes you 3 000 MAD');
    await expect(page.locator('.struck')).toHaveCount(1);
    await expect(page.locator('.struck')).toContainText('cancelled');
    // The right amount can then be forgiven.
    await page.getByTestId('forgive').click();
    await page.getByTestId('forgive-part').click();
    await page.getByTestId('amount').fill('300');
    await page.getByTestId('forgive-save').click();
    expect(await read(page, 'person-open')).toBe('Samir owes you 2 700 MAD');
    await page.reload();
    await openPerson(page, 'Samir');
    expect(await read(page, 'person-open')).toBe('Samir owes you 2 700 MAD');
});

test('a part: the amount is emptied, and more than the debt is refused', async ({page}) => {
    await openApp(page);
    await write(page, 'Samir', {amount: '300'});
    await openPerson(page, 'Samir');
    await page.getByTestId('forgive').click();
    await page.getByTestId('forgive-part').click();
    await expect(page.getByTestId('amount')).toBeFocused();
    await expect(page.getByTestId('amount')).toHaveValue('');
    await expect(page.getByTestId('forgive-save')).toBeDisabled();
    await expect(page.getByTestId('unclear')).toHaveCount(0);
    await page.getByTestId('amount').fill('300.01');
    await expect(page.getByTestId('unclear')).toHaveText('This is more than the debt.');
    await expect(page.getByTestId('forgive-save')).toBeDisabled();
    await page.getByTestId('amount').fill('1,500');
    await expect(page.getByTestId('unclear')).toContainText('not clear');
    await page.getByTestId('forgive-all').click();
    await expect(page.getByTestId('amount')).toHaveValue('300');
    await page.getByTestId('forgive-part').click();
    await page.getByTestId('amount').fill('100');
    await expect(page.getByTestId('forgive-part')).toHaveAttribute('aria-pressed', 'true');
    expect(await read(page, 'after')).toBe('After saving: Samir owes you 200 EUR');
    await page.getByTestId('forgive-save').click();
    expect(await read(page, 'person-open')).toBe('Samir owes you 200 EUR');
});

test('with the keyboard open, the sentence under the amount can be read @rtl', async ({page}) => {
    await openApp(page);
    await write(page, 'Samir', {amount: '300'});
    await openPerson(page, 'Samir');
    await page.getByTestId('forgive').click();
    await page.getByTestId('forgive-part').click();
    // A usual phone, and a narrow one where the line above the button takes one more row.
    for (const width of [393, 320]) {
        await page.setViewportSize({width, height: 460});
        for (const [typed, id] of [
            ['100', 'after'],
            ['301', 'unclear'],
        ] as const) {
            await page.getByTestId('amount').fill(typed);
            const said = await page.getByTestId(id).boundingBox();
            const foot = await page.getByTestId('forgive-check').boundingBox();
            expect((said?.y ?? 0) + (said?.height ?? 0)).toBeLessThanOrEqual(foot?.y ?? 0);
            // The amount being typed stays in sight too.
            await expect(page.getByTestId('amount')).toBeInViewport({ratio: 1});
        }
    }
});

test('they forgive me: a note, which can be cancelled', async ({page}) => {
    await openApp(page);
    await write(page, 'Samir', {way: 'received', amount: '500'});
    await openPerson(page, 'Samir');
    await expect(page.getByTestId('forgive')).toHaveCount(0);
    await page.getByTestId('forgiven').click();
    await expect(page.getByRole('heading')).toHaveText(/Debt forgiven by .?Samir/);
    expect(await read(page, 'only-if')).toBe('Write this only once you are sure Samir forgave it.');
    for (const id of ['verse', 'forgive-check', 'more-time'])
        await expect(page.getByTestId(id)).toHaveCount(0);
    await page.getByTestId('forgive-part').click();
    await page.getByTestId('amount').fill('200');
    await page.getByTestId('forgive-save').click();
    expect(await read(page, 'person-open')).toBe('You owe Samir 300 EUR');

    const line = page.getByTestId('line').first();
    await line.click();
    expect(await read(page, 'cancel-after')).toBe('After: You owe Samir 500 EUR Now: You owe Samir 300 EUR');
    await page.getByTestId('cancel-keep').click();
    expect((await lines(page))[0]).toBe('Forgiven by them 200 EUR');
    await line.click();
    await page.getByTestId('cancel-yes').click();
    await expect(page.getByTestId('saved')).toHaveText('Entry cancelled');
    expect(await read(page, 'person-open')).toBe('You owe Samir 500 EUR');
    expect((await lines(page))[0]).toBe('Forgiven by them 200 EUR · cancelled');
    expect(await line.evaluate((e) => e.tagName)).toBe('DIV');
});

test('several debts ask which one, and never offer an amanah', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '300'});
    await write(page, 'Karim', {amount: '2000', currency: 'MAD'});
    await write(page, 'Karim', {way: 'received', amount: '50', currency: 'USD', purpose: 'same'});
    await write(page, 'Karim', {kind: 'amanah', amount: '9', currency: 'GBP'});
    await openPerson(page, 'Karim');
    await page.getByTestId('forgive').click();
    expect((await page.getByTestId('which').allInnerTexts()).map(bare)).toEqual([
        'Karim owes you 300 EUR',
        'Karim owes you 2 000 MAD',
    ]);
    await page.getByTestId('which').last().click();
    await expect(page.getByTestId('forgive-currency')).toHaveText('MAD');
    await page.getByTestId('forgive-close').click();
    // One debt the other way: no question.
    await page.getByTestId('forgiven').click();
    await expect(page.getByTestId('forgive-currency')).toHaveText('USD');
    await page.getByTestId('forgive-close').click();
    // "Paid in full" still offers everything.
    await page.getByTestId('person-full').click();
    await expect(page.getByTestId('which')).toHaveCount(4);
});

test('an amanah alone is not a debt: nothing to forgive', async ({page}) => {
    await openApp(page);
    await write(page, 'Khadija', {way: 'received', kind: 'amanah', amount: '9'});
    await openPerson(page, 'Khadija');
    await expect(page.getByTestId('person-full')).toBeVisible();
    await expect(page.getByTestId('forgive')).toHaveCount(0);
    await expect(page.getByTestId('forgiven')).toHaveCount(0);
});

test('"Give more time instead" opens the agreement and forgives nothing', async ({page}) => {
    await openApp(page);
    await write(page, 'Samir', {amount: '300'});
    await openPerson(page, 'Samir');
    await page.getByTestId('forgive').click();
    await page.getByTestId('more-time').click();
    await expect(page.getByRole('heading', {name: 'What we agreed'})).toBeVisible();
    await page.getByTestId('text').fill('In June');
    await page.getByTestId('form-save').click();
    await expect(page.getByTestId('agreed')).toContainText('In June');
    expect(await read(page, 'person-open')).toBe('Samir owes you 300 EUR');
});

test('forgiving all of it takes "Doubtful" off', async ({page}) => {
    await openApp(page);
    await write(page, 'Samir', {amount: '300'});
    await openPerson(page, 'Samir');
    await page.getByTestId('doubtful').click();
    await page.getByTestId('forgive').click();
    await page.getByTestId('forgive-save').click();
    await page.getByTestId('person-back').click();
    await write(page, 'Samir', {amount: '5'});
    await openPerson(page, 'Samir');
    await expect(page.getByTestId('doubtful')).toHaveAttribute('aria-checked', 'false');
});

test('a failed save says so, keeps the amount, and forgives nothing', async ({page}) => {
    await openApp(page);
    await write(page, 'Samir', {amount: '300'});
    await openPerson(page, 'Samir');
    await page.getByTestId('forgive').click();
    await page.getByTestId('forgive-part').click();
    await page.getByTestId('amount').fill('100');
    await breakSaving(page);
    await page.getByTestId('forgive-save').click();
    await expect(page.getByTestId('failed')).toBeVisible();
    await expect(page.getByTestId('amount')).toHaveValue('100');
    await page.getByTestId('forgive-close').click();
    await page.getByTestId('discard').click();
    await expect(page.getByTestId('failed')).toHaveCount(0);
    expect(await read(page, 'person-open')).toBe('Samir owes you 300 EUR');
});

test('cancelling "forgiven by them" that cannot be saved says so', async ({page}) => {
    await openApp(page);
    await write(page, 'Samir', {way: 'received', amount: '300'});
    await openPerson(page, 'Samir');
    await page.getByTestId('forgiven').click();
    await page.getByTestId('forgive-save').click();
    await breakSaving(page);
    await page.getByTestId('line').first().click();
    await page.getByTestId('cancel-yes').click();
    await expect(page.getByTestId('failed')).toBeVisible();
    await expect(page.getByTestId('saved')).toHaveCount(0);
    expect(await read(page, 'person-open')).toBe('Nothing open');
});

test('a quick double tap forgives once', async ({page}) => {
    await openApp(page);
    await write(page, 'Samir', {amount: '300'});
    await openPerson(page, 'Samir');
    await page.getByTestId('forgive').click();
    await page.getByTestId('forgive-part').click();
    await page.getByTestId('amount').fill('100');
    await page.getByTestId('forgive-save').evaluate((b: HTMLButtonElement) => {
        b.click();
        b.click();
    });
    expect(await read(page, 'person-open')).toBe('Samir owes you 200 EUR');
});

test('Android Back: question, form, page', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Samir', {way: 'received', amount: '300', currency: 'MAD'});
    await openPerson(page, 'Samir');
    await page.getByTestId('forgiven').click();
    await page.getByTestId('forgive-part').click();
    await page.getByTestId('amount').fill('100');
    await pressBack(page);
    await expect(page.getByTestId('discard-sheet')).toBeVisible();
    await pressBack(page);
    await expect(page.getByTestId('discard-sheet')).toBeHidden();
    await page.getByTestId('forgive-save').click();
    await page.getByTestId('line').first().click();
    await expect(page.getByTestId('cancel-sheet')).toBeVisible();
    await pressBack(page);
    await expect(page.getByTestId('cancel-sheet')).toBeHidden();
    await page.getByTestId('forgiven').click();
    await pressBack(page);
    await expect(page.getByTestId('person-name')).toBeVisible();
});

test('in Arabic, as approved @rtl-only', async ({page}) => {
    await openApp(page);
    await write(page, 'سمير', {amount: '3000', currency: 'MAD'});
    await write(page, 'سمير', {way: 'received', amount: '500', currency: 'EUR', purpose: 'same'});
    await openPerson(page, 'سمير');
    expect(await read(page, 'forgive')).toBe('تنازُل…');
    expect(await read(page, 'forgiven')).toBe('تنازُل لي…');
    await page.getByTestId('forgive').click();
    await expect(page.getByRole('heading')).toHaveText('التنازل عن الدَّين');
    // The whole verse, as published by quran.com (Uthmani text).
    expect(await read(page, 'verse')).toBe(
        '﴿وَإِن كَانَ ذُو عُسْرَةٍ فَنَظِرَةٌ إِلَىٰ مَيْسَرَةٍ ۚ وَأَن تَصَدَّقُوا۟ خَيْرٌ لَّكُمْ ۖ إِن كُنتُمْ تَعْلَمُونَ﴾ البقرة: 280',
    );
    await page.getByTestId('forgive-save').click();
    await page.getByTestId('forgiven').click();
    expect(bare(await page.getByRole('heading').innerText())).toBe('تنازُل من سمير عن دَين');
    expect(await read(page, 'only-if')).toBe('يُسجَّل بعد التأكّد من تنازل سمير عن الدَّين.');
});

for (const theme of ['light', 'dark'] as const) {
    test(`no accessibility problems when forgiving, ${theme} theme @rtl`, async ({page}) => {
        await openApp(page);
        await setTheme(page, theme);
        await write(page, 'Samir', {amount: '300'});
        await write(page, 'Samir', {way: 'received', amount: '50', currency: 'USD', purpose: 'same'});
        await openPerson(page, 'Samir');
        await expectAccessible(page);
        await page.getByTestId('forgive').click();
        await expectAccessible(page);
        await page.getByTestId('forgive-part').click();
        await page.getByTestId('amount').fill('301');
        await expectAccessible(page);
        for (const id of ['forgive-all', 'forgive-part', 'more-time', 'forgive-close', 'forgive-save'])
            expect((await page.getByTestId(id).boundingBox())?.height, id).toBeGreaterThanOrEqual(44);
        await page.getByTestId('forgive-close').click();
        await page.getByTestId('discard').click();
        await page.getByTestId('forgiven').click();
        await expectAccessible(page);
        await page.getByTestId('forgive-save').click();
        await page.getByTestId('line').first().click();
        await expectAccessible(page);
    });
}
