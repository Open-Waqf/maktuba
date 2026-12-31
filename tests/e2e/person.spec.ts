import type {Page} from '@playwright/test';
import type {Movement} from '../../src/lib/money/entry';
import {fakeAndroid, nativeCalls, pressBack} from './support/native-fake';
import {
    bare,
    expect,
    expectAccessible,
    openApp,
    putRecord,
    read,
    setTheme,
    stored,
    test,
    write,
} from './support/test';

const openPerson = (page: Page, name: string) =>
    page.getByTestId('open').filter({hasText: name}).first().click();
const lines = async (page: Page) => (await page.getByTestId('line').allInnerTexts()).map(bare);
/** Every line of history, without the day: it changes with the calendar. */
const plain = async (page: Page) => (await lines(page)).map((l) => l.replace(/ \d+ [A-Z][a-z]+/, ''));

test('a name opens the person: balances in words, then the history', async ({page}) => {
    await openApp(page);
    await write(page, 'Youssef', {amount: '500'});
    await write(page, 'Youssef', {way: 'received', amount: '200'});
    await write(page, 'Youssef', {amount: '2000', currency: 'MAD'});
    await write(page, 'Youssef', {way: 'received', kind: 'amanah', amount: '400', currency: 'USD'});
    await write(page, 'Karim', {amount: '7', currency: 'EUR'});
    await openPerson(page, 'Youssef');
    await expect(page.getByTestId('person-name')).toHaveText('Youssef');
    expect(await read(page, 'person-open')).toBe(
        'You are keeping 400 USD for Youssef Youssef owes you 300 EUR and 2 000 MAD',
    );
    expect(await plain(page)).toEqual([
        'Left with me 400 USD',
        'Lent 2 000 MAD',
        'Repayment received 200 EUR',
        'Lent 500 EUR',
    ]);
    await page.getByTestId('person-back').click();
    await expect(page.getByTestId('add')).toBeVisible();
});

test('a new entry from the page has the person chosen, and comes back to the page', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openPerson(page, 'Karim');
    await page.getByTestId('person-add').click();
    await expect(page.getByTestId('entry-person')).toHaveText('Karim');
    await expect(page.getByTestId('amount')).toBeFocused();
    await page.getByTestId('way-received').check();
    await page.getByTestId('amount').fill('8');
    await page.getByTestId('save').click();
    // More than the debt was paid: the line says both things that happened.
    expect((await plain(page))[0]).toBe('Repayment received 5 EUR Borrowed 3 EUR');
    expect(await read(page, 'person-open')).toBe('You owe Karim 3 EUR');
});

test('correcting: filled in, one new line, the old one struck through', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '500'});
    await write(page, 'Karim', {way: 'received', amount: '1250.50'});
    await openPerson(page, 'Karim');
    await page.getByTestId('line').first().click();
    await page.getByTestId('entry-correct').click();
    await expect(page.getByRole('heading', {name: 'Correct the entry'})).toBeVisible();
    await expect(page.getByTestId('way-received')).toBeChecked();
    expect(bare(await page.getByTestId('amount').inputValue())).toBe('1 250.50');
    // Nothing changed yet, also when the same amount is written another way.
    await expect(page.getByTestId('save')).toBeDisabled();
    await page.getByTestId('amount').fill('1250,5');
    await expect(page.getByTestId('save')).toBeDisabled();
    await page.getByTestId('amount').fill('200');
    expect(await read(page, 'after')).toBe(
        'After saving: Karim owes you 300 EUR Now: You owe Karim 750.50 EUR',
    );
    await expect(page.getByTestId('after-old')).toHaveCount(0);
    await page.getByTestId('save').click();
    expect(await read(page, 'person-open')).toBe('Karim owes you 300 EUR');
    const all = await lines(page);
    expect(all).toHaveLength(3);
    expect(all[0]).toContain('200 EUR');
    expect(all[1]).toMatch(/750.50 EUR.* · corrected$/);
    // Only what still counts can be tapped.
    expect(await page.getByTestId('line').evaluateAll((l) => l.map((x) => x.tagName))).toEqual([
        'BUTTON',
        'DIV',
        'BUTTON',
    ]);
    await page.reload();
    expect(await read(page, 'row-owedToMe')).toMatch(/300 EUR$/);
});

test('correcting keeps the day, how and the note, and can empty them', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await page.getByTestId('add-with').click();
    await page.getByTestId('amount').fill('7');
    await page.getByTestId('more').click();
    await page.getByTestId('means-transfer').click();
    await page.getByTestId('note').fill('for the car');
    await page.getByTestId('date').fill('2025-10-12');
    await page.getByTestId('save').click();
    await openPerson(page, 'Karim');
    await expect(page.getByRole('heading', {name: 'October 2025'})).toBeVisible();
    const line = page.getByTestId('line').filter({hasText: 'for the car'});
    expect(bare(await line.innerText())).toBe('Lent 7 EUR 12 Oct · transfer · for the car');
    await line.click();
    await page.getByTestId('entry-correct').click();
    await expect(page.getByTestId('note')).toHaveValue('for the car');
    await expect(page.getByTestId('date')).toHaveValue('2025-10-12');
    await expect(page.getByTestId('means-transfer')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('note').fill('');
    await page.getByTestId('save').click();
    expect((await lines(page)).slice(1)).toEqual([
        'Lent 7 EUR 12 Oct · transfer',
        'Lent 7 EUR 12 Oct · corrected',
    ]);
});

test('an entry written for the wrong person moves, and both effects are said', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await write(page, 'Samir', {amount: '1'});
    await openPerson(page, 'Karim');
    await page.getByTestId('line').click();
    await page.getByTestId('entry-correct').click();
    await page.getByTestId('change-person').click();
    await page.getByTestId('person').filter({hasText: 'Samir'}).click();
    expect(await read(page, 'after')).toBe('After saving: Samir owes you 6 EUR Now: Samir owes you 1 EUR');
    expect(await read(page, 'after-old')).toBe(
        'After saving: Karim: No debt between you in EUR Now: Karim owes you 5 EUR',
    );
    await page.getByTestId('save').click();
    await expect(page.getByTestId('person-name')).toHaveText('Karim');
    expect(await read(page, 'person-open')).toBe('Nothing open');
    await page.getByTestId('person-back').click();
    expect(await read(page, 'row-owedToMe')).toMatch(/^Samir .* 6 EUR$/);
});

test('cancelling: asks, says the result, and the line stays', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '500'});
    await write(page, 'Karim', {way: 'received', amount: '200'});
    await write(page, 'Karim', {way: 'received', amount: '200'});
    await openPerson(page, 'Karim');
    await page.getByTestId('line').first().click();
    await page.getByTestId('entry-correct').click();
    await page.getByTestId('cancel').click();
    expect(await read(page, 'cancel-after')).toBe(
        'After: Karim owes you 300 EUR Now: Karim owes you 100 EUR',
    );
    await page.getByTestId('cancel-keep').click();
    await expect(page.getByTestId('cancel-sheet')).toBeHidden();
    await page.getByTestId('cancel').click();
    await page.getByTestId('cancel-yes').click();
    await expect(page.getByTestId('saved')).toHaveText('Entry cancelled');
    await expect(page.getByTestId('saved-correct')).toHaveCount(0);
    expect(await read(page, 'person-open')).toBe('Karim owes you 300 EUR');
    expect((await lines(page))[0]).toMatch(/^Repayment received 200 EUR .* · cancelled$/);
    await page.reload();
    expect(await read(page, 'row-owedToMe')).toMatch(/300 EUR$/);
});

test('"Correct" on the saved line opens the entry just written', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '55'});
    await page.getByTestId('saved-correct').click();
    await expect(page.getByTestId('amount')).toHaveValue('55');
    await page.getByTestId('amount').fill('5');
    await page.getByTestId('save').click();
    expect(await read(page, 'row-owedToMe')).toMatch(/ 5 EUR$/);
    // And again: the correction can be corrected.
    await page.getByTestId('saved-correct').click();
    await page.getByTestId('amount').fill('6');
    await page.getByTestId('save').click();
    expect(await read(page, 'row-owedToMe')).toMatch(/ 6 EUR$/);
});

test('paid in full: one balance opens the form with all of it', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {way: 'received', amount: '1500.50'});
    await openPerson(page, 'Karim');
    await expect(page.getByTestId('person-full')).toHaveText('Paid in full');
    await page.getByTestId('person-full').click();
    await expect(page.getByTestId('way-gave')).toBeChecked();
    expect(await read(page, 'after')).toContain('After saving: No debt between you in EUR');
    // Nothing was typed, so closing asks nothing, and nothing was saved.
    await page.getByTestId('entry-close').click();
    expect(await read(page, 'person-open')).toBe('You owe Karim 1 500.50 EUR');
    await page.getByTestId('person-full').click();
    await page.getByTestId('save').click();
    expect(await read(page, 'person-open')).toBe('Nothing open');
    expect((await plain(page))[0]).toBe('Repayment 1 500.50 EUR');
    await expect(page.getByTestId('person-full')).toHaveCount(0);
});

test('paid in full: several balances ask which one', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '300'});
    await write(page, 'Karim', {amount: '2000', currency: 'MAD'});
    await write(page, 'Karim', {way: 'received', kind: 'amanah', amount: '400', currency: 'USD'});
    await openPerson(page, 'Karim');
    await page.getByTestId('person-full').click();
    expect((await page.getByTestId('which').allInnerTexts()).map(bare)).toEqual([
        'Karim pays you 300 EUR',
        'Karim pays you 2 000 MAD',
        'You return 400 USD to Karim',
    ]);
    await page.getByTestId('which').last().click();
    await expect(page.getByTestId('currency')).toHaveText('USD');
    await page.getByTestId('save').click();
    expect(await read(page, 'person-open')).toBe('Karim owes you 300 EUR and 2 000 MAD');
});

test('only things to keep: the button does not speak of paying', async ({page}) => {
    await openApp(page);
    await write(page, 'Khadija', {way: 'received', kind: 'amanah', amount: '9'});
    await write(page, 'Samir', {way: 'gave', kind: 'amanah', amount: '9'});
    await openPerson(page, 'Khadija');
    await expect(page.getByTestId('person-full')).toHaveText('Returned in full');
    await page.getByTestId('person-back').click();
    await openPerson(page, 'Samir');
    await expect(page.getByTestId('person-full')).toHaveText('Got back in full');
});

test('settled people are folded at the bottom, and stay unfolded after a visit', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await expect(page.getByTestId('settled')).toHaveCount(0);
    await write(page, 'Karim', {way: 'received', amount: '5'});
    await expect(page.getByTestId('fold')).toHaveText('Settled (1)');
    await expect(page.getByTestId('row-settled')).toHaveCount(0);
    await page.getByTestId('fold').click();
    await openPerson(page, 'Karim');
    expect(await read(page, 'person-open')).toBe('Nothing open');
    await page.getByTestId('person-back').click();
    await expect(page.getByTestId('row-settled')).toHaveCount(1);
    await page.getByTestId('fold').click();
    await expect(page.getByTestId('row-settled')).toHaveCount(0);
});

test('closing a correction asks only when something was changed', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openPerson(page, 'Karim');
    await page.getByTestId('line').click();
    await page.getByTestId('entry-correct').click();
    await page.getByTestId('entry-close').click();
    await expect(page.getByTestId('person-name')).toBeVisible();
    await page.getByTestId('line').click();
    await page.getByTestId('entry-correct').click();
    await page.getByTestId('way-received').check();
    await page.getByTestId('entry-close').click();
    await page.getByTestId('discard').click();
    expect(await lines(page)).toHaveLength(1);
});

test('a cancellation that cannot be saved says so and changes nothing', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openPerson(page, 'Karim');
    await page.evaluate(() => {
        Storage.prototype.setItem = () => {
            throw new Error('full');
        };
    });
    await page.getByTestId('line').click();
    await page.getByTestId('entry-correct').click();
    await page.getByTestId('cancel').click();
    await page.getByTestId('cancel-yes').click();
    await expect(page.getByTestId('failed')).toBeVisible();
    await page.getByTestId('entry-close').click();
    expect(await read(page, 'person-open')).toBe('Karim owes you 5 EUR');
});

test('a long history comes back to the same place after a correction', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    const all = [...(await stored(page))];
    const one = all.at(-1) as Movement;
    for (let i = 0; i < 60; i++) all.push({...one, id: `x${i}`});
    await putRecord(page, all);
    await page.reload();
    await openPerson(page, 'Karim');
    const line = page.getByTestId('line').nth(40);
    await line.scrollIntoViewIfNeeded();
    const top = async () => Math.round((await line.boundingBox())?.y ?? -1);
    const before = await top();
    await line.click();
    await page.getByTestId('entry-correct').click();
    await page.getByTestId('entry-close').click();
    await expect.poll(top).toBe(before);
});

test('Android Back: sheet, form, page, home, then out', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await write(page, 'Karim', {amount: '5', currency: 'USD'});
    await openPerson(page, 'Karim');
    await page.getByTestId('person-full').click();
    await pressBack(page);
    await expect(page.getByTestId('which-sheet')).toBeHidden();
    await page.getByTestId('line').first().click();
    await page.getByTestId('entry-correct').click();
    await page.getByTestId('cancel').click();
    await pressBack(page);
    await expect(page.getByTestId('cancel-sheet')).toBeHidden();
    await expect(page.getByTestId('amount')).toBeVisible();
    await pressBack(page);
    await expect(page.getByTestId('person-name')).toBeVisible();
    await pressBack(page);
    await expect(page.getByTestId('add')).toBeVisible();
    expect((await nativeCalls(page, 'App')).some((c) => c.method === 'minimizeApp')).toBe(false);
});

test('in Arabic, as approved @rtl-only', async ({page}) => {
    await openApp(page);
    await write(page, 'يوسف', {amount: '300'});
    await write(page, 'يوسف', {amount: '2000', currency: 'MAD'});
    await write(page, 'يوسف', {way: 'received', kind: 'amanah', amount: '400', currency: 'USD'});
    await openPerson(page, 'يوسف');
    expect(await read(page, 'person-open')).toBe(
        'عندك أمانة من يوسف: 400 USD لك عند يوسف: 300 EUR و 2 000 MAD',
    );
    await page.getByTestId('person-full').click();
    expect((await page.getByTestId('which').allInnerTexts()).map(bare)).toEqual([
        'سداد من يوسف: 300 EUR',
        'سداد من يوسف: 2 000 MAD',
        'ردّ أمانة إلى يوسف: 400 USD',
    ]);
});

for (const theme of ['light', 'dark'] as const) {
    test(`no accessibility problems on the person page, ${theme} theme @rtl`, async ({page}) => {
        await openApp(page);
        await setTheme(page, theme);
        await write(page, 'Karim', {amount: '5'});
        await write(page, 'Karim', {amount: '6', currency: 'MAD'});
        await write(page, 'Samir', {amount: '6', currency: 'MAD'});
        await write(page, 'Samir', {way: 'received', amount: '6', currency: 'MAD'});
        await page.getByTestId('fold').click();
        await expectAccessible(page);
        await openPerson(page, 'Karim');
        await expectAccessible(page);
        await page.getByTestId('person-full').click();
        await expectAccessible(page);
        await page.getByTestId('which').first().click();
        await expectAccessible(page);
        await page.getByTestId('entry-close').click();
        await page.getByTestId('line').first().click();
        await expectAccessible(page);
        await page.getByTestId('entry-correct').click();
        await expectAccessible(page);
        await page.getByTestId('cancel').click();
        await expectAccessible(page);
        await page.getByTestId('cancel-yes').click();
        await expectAccessible(page);
    });
}
