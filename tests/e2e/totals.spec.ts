import type {Page} from '@playwright/test';
import {fakeAndroid, pressBack} from './support/native-fake';
import {expect, expectAccessible, openApp, read, setTheme, test, write} from './support/test';

/** Two people, every group filled. */
async function fill(page: Page) {
    await write(page, 'Karim', {way: 'received', amount: '1500', currency: 'EUR'});
    await write(page, 'Youssef', {way: 'received', amount: '0.50', currency: 'EUR'});
    await write(page, 'Youssef', {way: 'received', kind: 'amanah', amount: '400', currency: 'USD'});
    await write(page, 'Khadija', {way: 'received', kind: 'amanah', amount: '20000', currency: 'MAD'});
    await write(page, 'Khadija', {kind: 'amanah', amount: '5', currency: 'KWD'});
    await write(page, 'Khadija', {amount: '2000', currency: 'MAD'});
    await write(page, 'Samir', {amount: '3000', currency: 'MAD'});
    await page.getByTestId('group-owedToMe').getByTestId('open').filter({hasText: 'Samir'}).click();
    await page.getByTestId('doubtful').click();
    await page.getByTestId('person-back').click();
}

test('one line per currency in each group, doubtful apart, nothing converted', async ({page}) => {
    await openApp(page);
    await fill(page);
    await page.getByTestId('open-totals').click();
    expect(await read(page, 'totals-iOwe')).toBe('EUR 1 500.50');
    expect(await read(page, 'totals-iKeep')).toBe('MAD 20 000 USD 400');
    expect(await read(page, 'totals-owedToMe')).toBe('MAD 2 000');
    expect(await read(page, 'totals-doubtful')).toBe('MAD 3 000');
    expect(await read(page, 'totals-keptForMe')).toBe('KWD 5');
    await expect(page.getByRole('heading', {level: 2})).toHaveText([
        'I owe',
        'Kept for others (amanah)',
        'I am owed, expected back',
        'I am owed, doubtful',
        'Kept for me by others',
    ]);
    await expect(page.getByTestId('totals-hint')).toContainText('works out no zakat');
    await page.getByTestId('totals-back').click();
    await expect(page.getByTestId('add')).toBeVisible();
});

test('empty groups are left out, and the word is hidden while nothing is open', async ({page}) => {
    await openApp(page);
    await expect(page.getByTestId('open-totals')).toHaveCount(0);
    await write(page, 'Karim', {amount: '5', currency: 'EUR'});
    await page.getByTestId('open-totals').click();
    await expect(page.getByRole('heading', {level: 2})).toHaveText(['I am owed, expected back']);
    await page.getByTestId('totals-back').click();
    await write(page, 'Karim', {way: 'received', amount: '5', currency: 'EUR'});
    await expect(page.getByTestId('open-totals')).toHaveCount(0);
    await expect(page.getByTestId('fold')).toBeVisible();
});

test('Android Back returns home', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await page.getByTestId('open-totals').click();
    await expect(page.getByTestId('totals-hint')).toBeVisible();
    await pressBack(page);
    await expect(page.getByTestId('add')).toBeVisible();
});

test('in Arabic, as approved @rtl-only', async ({page}) => {
    await openApp(page);
    await fill(page);
    await expect(page.getByTestId('open-totals')).toHaveText('الإجمالي');
    await page.getByTestId('open-totals').click();
    await expect(page.getByRole('heading', {level: 2})).toHaveText([
        'ما عليّ',
        'أمانات عندي',
        'ما لي عند الآخرين، يُنتظر سداده',
        'ما لي عند الآخرين، قد لا يُسدَّد',
        'أماناتي عند الآخرين',
    ]);
    await expect(page.getByTestId('totals-hint')).toContainText('يُرجى سؤال أهل العلم.');
});

for (const theme of ['light', 'dark'] as const) {
    test(`no accessibility problems on the totals, ${theme} theme @rtl`, async ({page}) => {
        await openApp(page);
        await setTheme(page, theme);
        await fill(page);
        await expectAccessible(page);
        expect((await page.getByTestId('open-totals').boundingBox())?.height).toBeGreaterThanOrEqual(44);
        await page.getByTestId('open-totals').click();
        await expectAccessible(page);
    });
}
