import type {Page} from '@playwright/test';
import {bare, expect, expectAccessible, openApp, read, setTheme, test, write} from './support/test';

const openPerson = (page: Page, name: string) =>
    page.getByTestId('open').filter({hasText: name}).first().click();
/** Every line of history, without the day: it changes with the calendar. */
const lines = async (page: Page) =>
    (await page.getByTestId('line').allInnerTexts()).map((l) => bare(l).replace(/ \d+ [A-Z][a-z]+/, ''));
const choices = async (page: Page) =>
    (await page.getByTestId('purpose').innerText()).split('\n').map(bare).filter(Boolean);
/** Opens a new entry from the page of the person, in this currency. */
async function start(page: Page, way: 'gave' | 'received', amount: string, currency: string) {
    await page.getByTestId('person-add').click();
    await page.getByTestId(`way-${way}`).check();
    await page.getByTestId('currency').click();
    await page.getByTestId(`currency-${currency}`).click();
    await page.getByTestId('amount').fill(amount);
}

test('a debt in euros paid back in dirhams: both amounts are typed, no rate', async ({page}) => {
    await openApp(page);
    await write(page, 'Youssef', {amount: '300', currency: 'EUR'});
    await openPerson(page, 'Youssef');
    await start(page, 'received', '1080', 'MAD');
    expect(await choices(page)).toEqual(['Youssef pays you back', 'You borrow from Youssef']);
    // Nothing is chosen for the owner, and nothing can be saved before.
    await expect(page.getByTestId('purpose-EUR')).not.toBeChecked();
    await expect(page.getByTestId('purpose-same')).not.toBeChecked();
    await expect(page.getByTestId('save')).toBeDisabled();
    await page.getByTestId('purpose-EUR').check();
    await expect(page.getByTestId('settles')).toBeFocused();
    await expect(page.getByTestId('settles')).toHaveValue('');
    await expect(page.getByText('How much of the')).toContainText('300');
    await expect(page.getByTestId('save')).toBeDisabled();
    await expect(page.getByTestId('settles-problem')).toHaveCount(0);
    await page.getByTestId('settles').fill('300.01');
    await expect(page.getByTestId('settles-problem')).toHaveText('This is more than the debt.');
    await expect(page.getByTestId('save')).toBeDisabled();
    await page.getByTestId('settles').fill('1,500');
    await expect(page.getByTestId('settles-problem')).toContainText('not clear');
    await page.getByTestId('settles').fill('100');
    expect(await read(page, 'after')).toBe(
        'After saving: Youssef owes you 200 EUR Now: Youssef owes you 300 EUR',
    );
    await page.getByTestId('save').click();
    expect(await read(page, 'person-open')).toBe('Youssef owes you 200 EUR');
    expect(await lines(page)).toEqual(['Repayment received 100 EUR · paid 1 080 MAD', 'Lent 300 EUR']);
    await page.reload();
    await openPerson(page, 'Youssef');
    expect(await read(page, 'person-open')).toBe('Youssef owes you 200 EUR');
});

test('with the keyboard open, the second amount and its sentence can be read @rtl', async ({page}) => {
    await openApp(page);
    await write(page, 'Youssef', {amount: '300', currency: 'EUR'});
    await openPerson(page, 'Youssef');
    await start(page, 'received', '1080', 'MAD');
    await page.getByTestId('purpose-EUR').check();
    await page.setViewportSize({width: 393, height: 460});
    await page.keyboard.type('100');
    const bottom = async (id: string) => {
        const box = await page.getByTestId(id).boundingBox();
        return (box?.y ?? 0) + (box?.height ?? 0);
    };
    const save = await page.getByTestId('save').boundingBox();
    await expect.poll(() => bottom('after')).toBeLessThanOrEqual(save?.y ?? 0);
    expect((await page.getByTestId('settles').boundingBox())?.y).toBeGreaterThan(68);
    // The hint does not touch the line under it.
    const more = await page.getByTestId('more').boundingBox();
    const hint = await page.locator('.rate').boundingBox();
    expect((more?.y ?? 0) - (hint?.y ?? 0) - (hint?.height ?? 0)).toBeGreaterThanOrEqual(8);
});

test('it can also be a new debt: then the other one does not move', async ({page}) => {
    await openApp(page);
    await write(page, 'Youssef', {amount: '300', currency: 'EUR'});
    await openPerson(page, 'Youssef');
    await start(page, 'received', '1080', 'MAD');
    await page.getByTestId('purpose-same').check();
    await expect(page.getByTestId('settles')).toHaveCount(0);
    expect(await read(page, 'after')).toContain('After saving: You owe Youssef 1 080 MAD');
    await page.getByTestId('save').click();
    expect(await read(page, 'person-open')).toBe('You owe Youssef 1 080 MAD Youssef owes you 300 EUR');
});

test('the other way: what I owe, paid in another currency', async ({page}) => {
    await openApp(page);
    await write(page, 'Samir', {way: 'received', amount: '50', currency: 'EUR'});
    await openPerson(page, 'Samir');
    await start(page, 'gave', '540', 'MAD');
    expect(await choices(page)).toEqual(['You pay Samir back', 'You lend to Samir']);
    await page.getByTestId('purpose-EUR').check();
    await page.getByTestId('settles').fill('50');
    expect(await read(page, 'after')).toContain('After saving: No debt between you in EUR');
    await page.getByTestId('save').click();
    expect(await read(page, 'person-open')).toBe('Nothing open');
    expect((await lines(page))[0]).toBe('Repayment 50 EUR · paid 540 MAD');
});

test('several debts are named, the one in the same currency too', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '300', currency: 'EUR'});
    await write(page, 'Karim', {amount: '70', currency: 'USD'});
    await write(page, 'Karim', {amount: '2000', currency: 'MAD'});
    await openPerson(page, 'Karim');
    await start(page, 'received', '1080', 'MAD');
    expect(await choices(page)).toEqual([
        'Karim pays you back: the EUR debt',
        'Karim pays you back: the USD debt',
        'Karim pays you back: the MAD debt',
    ]);
    await page.getByTestId('purpose-same').check();
    expect(await read(page, 'after')).toContain('After saving: Karim owes you 920 MAD');
});

test('no question when there is nothing to pay back in another currency', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '300', currency: 'EUR'});
    await write(page, 'Karim', {kind: 'amanah', amount: '5', currency: 'USD'});
    await openPerson(page, 'Karim');
    // The same currency.
    await start(page, 'received', '100', 'EUR');
    await expect(page.getByTestId('purpose')).toHaveCount(0);
    await expect(page.getByTestId('save')).toBeEnabled();
    // Another currency, but lending more.
    await page.getByTestId('way-gave').check();
    await page.getByTestId('currency').click();
    await page.getByTestId('currency-MAD').click();
    await expect(page.getByTestId('purpose')).toHaveCount(0);
    // Paying back, but to keep: an amanah settles no debt.
    await page.getByTestId('way-received').check();
    await expect(page.getByTestId('purpose')).toBeVisible();
    await page.getByTestId('kind-amanah').check();
    await expect(page.getByTestId('purpose')).toHaveCount(0);
    await expect(page.getByTestId('save')).toBeEnabled();
});

test('another direction or currency asks again', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '300', currency: 'EUR'});
    await openPerson(page, 'Karim');
    await start(page, 'received', '100', 'MAD');
    await page.getByTestId('purpose-same').check();
    await page.getByTestId('way-gave').check();
    await page.getByTestId('way-received').check();
    await expect(page.getByTestId('purpose-same')).not.toBeChecked();
    await expect(page.getByTestId('save')).toBeDisabled();
    await page.getByTestId('purpose-same').check();
    await page.getByTestId('currency').click();
    await page.getByTestId('currency-USD').click();
    await expect(page.getByTestId('purpose-same')).not.toBeChecked();
    await expect(page.getByTestId('save')).toBeDisabled();
});

test('"Paid in full" asks nothing, until the currency is changed', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '300', currency: 'EUR'});
    await write(page, 'Karim', {amount: '70', currency: 'USD'});
    await openPerson(page, 'Karim');
    await page.getByTestId('person-full').click();
    await page.getByTestId('which').first().click();
    await expect(page.getByTestId('purpose-same')).toBeChecked();
    await expect(page.getByTestId('save')).toBeEnabled();
    await page.getByTestId('currency').click();
    await page.getByTestId('currency-MAD').click();
    await expect(page.getByTestId('save')).toBeDisabled();
});

test('correcting: both amounts are there, and both can change', async ({page}) => {
    await openApp(page);
    await write(page, 'Youssef', {amount: '300', currency: 'EUR'});
    await write(page, 'Youssef', {
        way: 'received',
        amount: '1080',
        currency: 'MAD',
        purpose: 'EUR',
        settles: '100',
    });
    await openPerson(page, 'Youssef');
    await page.getByTestId('line').first().click();
    await page.getByTestId('entry-correct').click();
    await expect(page.getByTestId('purpose-EUR')).toBeChecked();
    await expect(page.getByTestId('settles')).toHaveValue('100');
    await expect(page.getByText('How much of the')).toContainText('300');
    await expect(page.getByTestId('save')).toBeDisabled();
    await page.getByTestId('settles').fill('110');
    expect(await read(page, 'after')).toBe(
        'After saving: Youssef owes you 190 EUR Now: Youssef owes you 200 EUR',
    );
    await page.getByTestId('amount').fill('1190');
    await page.getByTestId('save').click();
    expect(await lines(page)).toEqual([
        'Repayment received 110 EUR · paid 1 190 MAD',
        'Repayment received 100 EUR · paid 1 080 MAD · corrected',
        'Lent 300 EUR',
    ]);
    // It was not a repayment after all: both balances are said.
    await page.getByTestId('line').first().click();
    await page.getByTestId('entry-correct').click();
    await page.getByTestId('purpose-same').check();
    expect(await read(page, 'after')).toContain('You owe Youssef 1 190 MAD');
    expect(await read(page, 'after-old')).toContain('After saving: Youssef owes you 300 EUR');
    await page.getByTestId('save').click();
    expect(await read(page, 'person-open')).toBe('You owe Youssef 1 190 MAD Youssef owes you 300 EUR');
});

test('correcting after the loan was cancelled never turns it into a new debt by itself', async ({page}) => {
    await openApp(page);
    await write(page, 'Youssef', {amount: '300', currency: 'EUR'});
    await write(page, 'Youssef', {
        way: 'received',
        amount: '1080',
        currency: 'MAD',
        purpose: 'EUR',
        settles: '100',
    });
    await openPerson(page, 'Youssef');
    await page.getByTestId('line').last().click();
    await page.getByTestId('entry-correct').click();
    await page.getByTestId('cancel').click();
    await page.getByTestId('cancel-yes').click();
    await page.getByTestId('line').first().click();
    await page.getByTestId('entry-correct').click();
    await expect(page.getByTestId('purpose-EUR')).toBeChecked();
    await page.getByTestId('amount').fill('1090');
    await expect(page.getByTestId('settles-problem')).toHaveText('This is more than the debt.');
    await expect(page.getByTestId('save')).toBeDisabled();
});

test('cancelling it gives the debt back', async ({page}) => {
    await openApp(page);
    await write(page, 'Youssef', {amount: '300', currency: 'EUR'});
    await write(page, 'Youssef', {
        way: 'received',
        amount: '1080',
        currency: 'MAD',
        purpose: 'EUR',
        settles: '100',
    });
    await openPerson(page, 'Youssef');
    await page.getByTestId('line').first().click();
    await page.getByTestId('entry-correct').click();
    await page.getByTestId('cancel').click();
    expect(await read(page, 'cancel-after')).toBe(
        'After: Youssef owes you 300 EUR Now: Youssef owes you 200 EUR',
    );
    await page.getByTestId('cancel-yes').click();
    expect(await read(page, 'person-open')).toBe('Youssef owes you 300 EUR');
});

test('in Arabic, as approved @rtl-only', async ({page}) => {
    await openApp(page);
    await write(page, 'يوسف', {amount: '300', currency: 'EUR'});
    await openPerson(page, 'يوسف');
    await start(page, 'received', '1080', 'MAD');
    await expect(page.getByText('ما هذا المبلغ؟')).toBeVisible();
    expect(await choices(page)).toEqual(['سداد من يوسف', 'اقتراض جديد من يوسف']);
    await page.getByTestId('purpose-EUR').check();
    expect(bare(await page.getByText('كم يُخصم').innerText())).toBe('كم يُخصم من 300 EUR؟');
    await page.getByTestId('settles').fill('100');
    expect(await read(page, 'after')).toContain('بعد الحفظ: لك عند يوسف: 200 EUR');
    await page.getByTestId('save').click();
    expect((await lines(page))[0]).toContain('المدفوع: 1 080 MAD');
});

for (const theme of ['light', 'dark'] as const) {
    test(`no accessibility problems with another currency, ${theme} theme @rtl`, async ({page}) => {
        await openApp(page);
        await setTheme(page, theme);
        await write(page, 'Youssef', {amount: '300', currency: 'EUR'});
        await openPerson(page, 'Youssef');
        await start(page, 'received', '1080', 'MAD');
        await expectAccessible(page);
        await page.getByTestId('purpose-EUR').check();
        await page.getByTestId('settles').fill('301');
        await expectAccessible(page);
        for (const id of ['purpose-EUR', 'purpose-same', 'settles'])
            expect((await page.getByTestId(id).boundingBox())?.height, id).toBeGreaterThanOrEqual(44);
        await page.getByTestId('settles').fill('100');
        await expectAccessible(page);
        await page.getByTestId('save').click();
        await expectAccessible(page);
    });
}
