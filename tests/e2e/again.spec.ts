import {fakeAndroid, pressBack} from './support/native-fake';
import {expect, expectAccessible, openApp, type Page, read, setTheme, test, write} from './support/test';

const openPerson = (page: Page, name: string) =>
    page.getByTestId('open').filter({hasText: name}).first().click();

/** Two entries with Karim, the last one with a note, cash, and an old date. */
async function start(page: Page) {
    await openApp(page);
    await write(page, 'Karim', {amount: '1200', currency: 'MAD'});
    await openPerson(page, 'Karim');
    await page.getByTestId('person-add').click();
    await page.getByTestId('way-received').check();
    await page.getByTestId('kind-amanah').check();
    await page.getByTestId('amount').fill('75.50');
    await page.getByTestId('more').click();
    await page.getByTestId('means-cash').click();
    await page.getByTestId('note').fill('for the car');
    await page.getByTestId('save').click();
    await expect(page.getByTestId('line')).toHaveCount(2);
}

const day = (page: Page) => page.getByTestId('date').inputValue();

test('one tap fills a new entry like the last one, and it is saved beside it', async ({page}) => {
    await start(page);
    await page.getByTestId('person-add').click();
    expect(await read(page, 'again')).toMatch(
        /^Same as last time I received · Safekeeping \(amanah\) · 75\.50 MAD$/,
    );
    await page.getByTestId('again').click();
    await expect(page.getByTestId('again')).toHaveCount(0);
    await expect(page.getByRole('heading', {name: 'New entry'})).toBeVisible();
    await expect(page.getByTestId('way-received')).toBeChecked();
    await expect(page.getByTestId('kind-amanah')).toBeChecked();
    await expect(page.getByTestId('amount')).toHaveValue('75.50');
    await expect(page.getByTestId('amount')).not.toBeFocused();
    await expect(page.getByTestId('means-cash')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('note')).toHaveValue('for the car');
    await page.getByTestId('amount').fill('80');
    await page.getByTestId('save').click();
    await expect(page.getByTestId('line')).toHaveCount(3);
    await expect(page.getByTestId('line').filter({hasText: '75.50'})).toHaveCount(1);
    await expect(page.locator('.struck')).toHaveCount(0);
});

test('an older entry is written again on today, and the old one stays as it was', async ({page}) => {
    await start(page);
    const line = page.getByTestId('line').filter({hasText: '75.50'});
    await line.click();
    await page.getByTestId('entry-correct').click();
    const now = await day(page);
    await page.getByTestId('date').fill('2024-04-01');
    await page.getByTestId('save').click();
    // The latest by day, not the last one written.
    await page.getByTestId('person-add').click();
    expect(await read(page, 'again')).toMatch(/1\D?200 MAD$/);
    await page.getByTestId('entry-close').click();
    await page.getByTestId('line').filter({hasText: '75.50'}).last().click();
    expect(await read(page, 'entry-sheet')).toContain('I received 75.50 MAD');
    await page.getByTestId('entry-again').click();
    await expect(page.getByTestId('again')).toHaveCount(0);
    expect(await day(page)).toBe(now);
    await page.getByTestId('save').click();
    // The 1200, the corrected line and its crossed-out one, and the new one.
    await expect(page.getByTestId('line').filter({hasText: '75.50'}).and(page.locator('button'))).toHaveCount(
        2,
    );
});

test('the line follows the person, is not there for a new one, and leaves once an amount is typed', async ({
    page,
}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5', currency: 'EUR'});
    await write(page, 'Samir', {amount: '9', currency: 'USD'});
    await page.getByTestId('add').click();
    await page.getByTestId('who-search').fill('Nadia');
    await page.getByTestId('person-new').click();
    await expect(page.getByTestId('amount')).toBeVisible();
    await expect(page.getByTestId('again')).toHaveCount(0);
    for (const [name, amount] of [
        ['Karim', '5 EUR'],
        ['Samir', '9 USD'],
    ] as const) {
        await page.getByTestId('change-person').click();
        await page.getByTestId('person').filter({hasText: name}).click();
        expect(await read(page, 'again')).toContain(amount);
    }
    await page.getByTestId('amount').fill('3');
    await expect(page.getByTestId('again')).toHaveCount(0);
});

test('a cancelled entry is not offered', async ({page}) => {
    await start(page);
    await page.getByTestId('line').filter({hasText: '75.50'}).click();
    await page.getByTestId('entry-correct').click();
    await page.getByTestId('cancel').click();
    await page.getByTestId('cancel-yes').click();
    await page.getByTestId('person-add').click();
    expect(await read(page, 'again')).toMatch(/1\D?200 MAD$/);
});

test('a copied payment in another currency asks again what it is for', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '300', currency: 'EUR'});
    await write(page, 'Karim', {
        way: 'received',
        amount: '1000',
        currency: 'MAD',
        purpose: 'EUR',
        settles: '100',
    });
    await openPerson(page, 'Karim');
    await page.getByTestId('person-add').click();
    await page.getByTestId('again').click();
    await expect(page.getByTestId('amount')).toHaveValue(/^1\D?000$/);
    await expect(page.getByTestId('purpose-EUR')).not.toBeChecked();
    await expect(page.getByTestId('purpose-same')).not.toBeChecked();
    await expect(page.getByTestId('save')).toBeDisabled();
});

test('back closes the sheet, a tap outside too, and an untouched copy closes without a question', async ({
    page,
}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openPerson(page, 'Karim');
    const sheet = page.getByTestId('entry-sheet');
    await page.getByTestId('line').click();
    await expect(sheet).toBeVisible();
    await pressBack(page);
    await expect(sheet).toBeHidden();
    await page.getByTestId('line').click();
    await page.mouse.click(100, 20);
    await expect(sheet).toBeHidden();
    await page.getByTestId('line').click();
    await page.getByTestId('entry-again').click();
    await page.getByTestId('entry-close').click();
    await expect(page.getByTestId('person-name')).toBeVisible();
    await expect(page.getByTestId('line')).toHaveCount(1);
});

for (const theme of ['light', 'dark'] as const) {
    test(`no accessibility problems with the line of the last entry, ${theme} theme @rtl`, async ({page}) => {
        await openApp(page);
        await setTheme(page, theme);
        await write(page, 'Karim', {amount: '5'});
        await openPerson(page, 'Karim');
        await page.getByTestId('person-add').click();
        await expect(page.getByTestId('again')).toBeVisible();
        await expectAccessible(page);
    });
}
