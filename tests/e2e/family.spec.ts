import type {Page} from '@playwright/test';
import {fakeAndroid, pressBack} from './support/native-fake';
import {bare, expect, expectAccessible, openApp, read, setTheme, stored, test, write} from './support/test';

const set = (page: Page, key: string, value: string) =>
    page.evaluate(([k, v]) => localStorage.setItem(k as string, v as string), [key, value]);

const breakSaving = (page: Page) =>
    page.evaluate(() => {
        Storage.prototype.setItem = () => {
            throw new Error('full');
        };
    });

/** Writes one line for the family, from the tab. */
async function note(page: Page, part: string, title: string, text = '', phone = '') {
    await page.getByTestId(`add-${part}`).click();
    await page.getByTestId('title').fill(title);
    if (text) await page.getByTestId('text').fill(text);
    if (phone) await page.getByTestId('phone').fill(phone);
    await page.getByTestId('note-save').click();
    await expect(page.getByTestId('tab-family')).toBeVisible();
}

const notes = async (page: Page) => (await stored(page)).filter((c) => c.type === 'note');

test('the tab explains itself, then keeps what is written for the family', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await page.getByTestId('tab-family').click();
    await expect(page.getByTestId('family-title')).toHaveText('What your family must find');
    // The button for a new entry belongs to the debts.
    await expect(page.getByTestId('add')).toHaveCount(0);
    await expectAccessible(page);

    await note(page, 'call', 'Youssef', 'My brother', '06 12 34 56 78');
    await note(page, 'papers', 'Deed of the house', 'Grey folder, bedroom cupboard');
    await note(page, 'money', 'Bank account', 'Bank Al Amal. Account ending 4821.');
    await note(page, 'dues', 'Fasting', '12 days of Ramadan 2019');
    expect(await read(page, 'part-call')).toMatch(
        /^WHO TO CALL FIRST ?Youssef ?My brother · 06 12 34 56 78/i,
    );
    await expect(page.getByTestId('part-dues')).toContainText(
        'Ask a scholar what the family must do about these.',
    );
    await expect(page.getByTestId('call-note')).toHaveAttribute('href', 'tel:0612345678');
    await expectAccessible(page);
    await setTheme(page, 'dark');
    await expectAccessible(page);

    // In the encrypted record, and still there after the app is closed.
    expect(await notes(page)).toHaveLength(4);
    await openApp(page);
    await page.getByTestId('tab-family').click();
    await expect(page.getByTestId('note-papers')).toContainText('Deed of the house');
    // Nothing of it is money.
    await page.getByTestId('tab-debts').click();
    await expect(page.getByTestId('home-empty')).toBeVisible();
});

test('a line can be changed, and removed only after a second tap', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await page.getByTestId('tab-family').click();
    await note(page, 'papers', 'Deed', 'Grey folder');
    await note(page, 'papers', 'Passport', 'Drawer');

    await page.getByTestId('note-papers').filter({hasText: 'Deed'}).getByTestId('open-note').click();
    await expect(page.getByTestId('title')).toHaveValue('Deed');
    await page.getByTestId('title').fill('Deed of the house');
    await page.getByTestId('note-save').click();
    await expect(page.getByTestId('note-papers').first()).toContainText('Deed of the house');
    await expect(page.getByTestId('note-papers')).toHaveCount(2);

    await page.getByTestId('note-papers').filter({hasText: 'Passport'}).getByTestId('open-note').click();
    await page.getByTestId('note-remove').click();
    await expect(page.getByTestId('note-remove')).toHaveText('Yes, remove it');
    await expectAccessible(page);
    await page.getByTestId('note-remove').click();
    await expect(page.getByTestId('note-papers')).toHaveCount(1);
    // Nothing is erased from the record: the removal is one more change.
    expect(await notes(page)).toHaveLength(4);
});

test('a full card number is refused where the money is, and nothing is written', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await page.getByTestId('tab-family').click();
    await page.getByTestId('add-money').click();
    await expect(page.getByTestId('note-save')).toBeDisabled();
    await page.getByTestId('title').fill('Card');
    await page.getByTestId('text').fill('4539 1488 0343 6467');
    await expect(page.getByTestId('note-secret')).toHaveText(
        'Never write a password or a full card number. The last four digits are enough.',
    );
    await expect(page.getByTestId('note-save')).toBeDisabled();
    await expectAccessible(page);
    await page.getByTestId('text').fill('Ending 6467');
    await expect(page.getByTestId('note-secret')).toHaveCount(0);
    await page.getByTestId('note-save').click();
    await expect(page.getByTestId('note-money')).toContainText('Ending 6467');
    expect(JSON.stringify(await notes(page))).not.toContain('4539');
});

test('a person to call can be taken from the people of the record', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim Alami', {amount: '5'});
    await page.getByTestId('tab-family').click();
    await page.getByTestId('add-call').click();
    await page.getByTestId('title').fill('kar');
    await page.getByTestId('known-person').click();
    await expect(page.getByTestId('title')).toHaveValue('Karim Alami');
    await page.getByTestId('note-save').click();
    await expect(page.getByTestId('note-call')).toContainText('Karim Alami');
});

test('a save that fails says so and keeps what was typed; Back leaves without writing', async ({page}) => {
    await openApp(page);
    await page.getByTestId('tab-family').click();
    await page.getByTestId('add-papers').click();
    await page.getByTestId('title').fill('Deed');
    await breakSaving(page);
    await page.getByTestId('note-save').click();
    await expect(page.getByTestId('failed')).toBeVisible();
    await expect(page.getByTestId('title')).toHaveValue('Deed');
    await page.getByTestId('note-back').click();
    await expect(page.getByTestId('family-title')).toBeVisible();
    await expect(page.getByTestId('failed')).toHaveCount(0);
});

test('the whole record goes on one page, in English and in Arabic', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await page.getByTestId('tab-family').click();
    await note(page, 'call', 'Youssef', 'My brother', '06 12 34 56 78');
    await note(page, 'dues', 'Fasting', '12 days');
    await page.getByTestId('family-pdf').click();
    await expect(page.locator('mk-export h1')).toHaveText('The whole record as PDF');
    const text = bare(await page.getByTestId('page').innerText());
    expect(text).toContain('Karim');
    expect(text).toMatch(/Who to call first\s*Youssef, My brother, 06 12 34 56 78/i);
    expect(text).toMatch(
        /What I have not fulfilled yet\s*Fasting: 12 days\s*Ask a scholar what the family must do/i,
    );
    expect(text.toLowerCase()).not.toContain('where the papers are');
    await expectAccessible(page);
    await pressBack(page);
    // Back to the tab it was opened from.
    await expect(page.getByTestId('family-pdf')).toBeVisible();

    await set(page, 'maktuba.locale', 'ar');
    await openApp(page);
    await page.getByTestId('tab-family').click();
    await expect(page.getByTestId('tab-family')).toHaveText('لأهلي');
    await expect(page.getByTestId('part-call')).toContainText('من يُتَّصل به أولًا');
    await expect(page.getByTestId('add-dues')).toContainText('إضافة ملاحظة');
    await expectAccessible(page);
    await page.getByTestId('add-money').click();
    await expect(page.locator('mk-note h1')).toHaveText('أين المال');
    await expectAccessible(page);
});

test('a phone the record has left shows the lines and offers nothing to write', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await page.getByTestId('tab-family').click();
    await note(page, 'papers', 'Deed', 'Grey folder');
    await set(page, 'fake.folder', 'moved');
    await openApp(page);
    await page.getByTestId('tab-family').click();
    await expect(page.getByTestId('note-papers')).toContainText('Deed');
    await expect(page.getByTestId('add-papers')).toHaveCount(0);
    await expect(page.getByTestId('open-note')).toBeDisabled();
    await expectAccessible(page);
});
