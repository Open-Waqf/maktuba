import type {Page} from '@playwright/test';
import {fakeAndroid, nativeCalls, pressBack} from './support/native-fake';
import {bare, expect, expectAccessible, openApp, read, setTheme, test, write} from './support/test';

const openPerson = (page: Page, name: string) =>
    page.getByTestId('open').filter({hasText: name}).first().click();
const breakStorage = (page: Page) =>
    page.evaluate(() => {
        Storage.prototype.setItem = () => {
            throw new Error('full');
        };
    });

test('how we agreed: written, shown, changed, removed', async ({page}) => {
    await openApp(page);
    await write(page, 'Youssef', {amount: '300'});
    await openPerson(page, 'Youssef');
    expect(await read(page, 'agreed')).toBe('What we agreed Add');
    await page.getByTestId('agreed').click();
    await expect(page.getByTestId('text')).toBeFocused();
    await expect(page.getByTestId('form-save')).toBeDisabled();
    await page.getByTestId('text').fill('  After the harvest,\nor before ');
    await page.getByTestId('by').fill('2099-06-30');
    await page.getByTestId('form-save').click();
    expect(await read(page, 'agreed')).toBe(
        'What we agreed After the harvest, or before Due by 30 June 2099',
    );
    await page.reload();
    await openPerson(page, 'Youssef');
    await page.getByTestId('agreed').click();
    await page.getByTestId('text').fill('');
    await page.getByTestId('form-save').click();
    expect(await read(page, 'agreed')).toBe('What we agreed Due by 30 June 2099');
    await page.getByTestId('agreed').click();
    await page.getByTestId('by').fill('');
    await page.getByTestId('form-save').click();
    expect(await read(page, 'agreed')).toBe('What we agreed Add');
});

test('doubtful: only on a debt owed to me, shown on home, off once it is paid', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {way: 'received', amount: '5'});
    await openPerson(page, 'Karim');
    await expect(page.getByTestId('doubtful')).toHaveCount(0);
    await page.getByTestId('person-back').click();
    await write(page, 'Samir', {amount: '3000'});
    await openPerson(page, 'Samir');
    const mark = page.getByRole('switch', {name: 'Doubtful'});
    await expect(mark).not.toBeChecked();
    await page.getByTestId('what-doubtful').click();
    await expect(page.getByTestId('doubtful-sheet')).toBeVisible();
    await page.getByTestId('doubtful-ok').click();
    await mark.click();
    await expect(mark).toBeChecked();
    await page.reload();
    expect(await read(page, 'row-owedToMe')).toBe('Samir Doubtful 3 000 EUR');
    // The amounts do not change, and a part paid back does not touch the mark.
    await write(page, 'Samir', {way: 'received', amount: '1000'});
    expect(await read(page, 'row-owedToMe')).toBe('Samir Doubtful 2 000 EUR');
    await openPerson(page, 'Samir');
    await page.getByTestId('person-full').click();
    await page.getByTestId('save').click();
    await expect(mark).toHaveCount(0);
    await page.getByTestId('person-back').click();
    await write(page, 'Samir', {amount: '10'});
    expect(await read(page, 'row-owedToMe')).toMatch(/^Samir \d+ \w+ 10 EUR$/);
});

test('about the person: the name, a description and a phone number', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openPerson(page, 'Karim');
    expect(await read(page, 'person-about')).toBe('Karim About the person');
    await expect(page.getByTestId('call')).toHaveCount(0);
    await page.getByTestId('person-about').click();
    await expect(page.getByTestId('form-save')).toBeDisabled();
    await page.getByTestId('name').fill('  ');
    await page.getByTestId('about').fill('neighbour');
    await expect(page.getByTestId('form-save')).toBeDisabled();
    await page.getByTestId('name').fill('Karim Tazi');
    await page.getByTestId('phone').fill('+212 6 00-00 00 00');
    await page.getByTestId('form-save').click();
    expect(await read(page, 'person-about')).toBe('Karim Tazi neighbour');
    await expect(page.getByTestId('call')).toHaveAttribute('href', 'tel:+212600000000');
    await expect(page.getByTestId('call')).toHaveAccessibleName('Call');
    expect(await read(page, 'person-open')).toBe('Karim Tazi owes you 5 EUR');
    // Alone with that name: home keeps the day.
    await page.getByTestId('person-back').click();
    expect(await read(page, 'row-owedToMe')).toMatch(/^Karim Tazi \d+ \w+ 5 EUR$/);
    await page.getByTestId('add').click();
    await page.getByTestId('who-search').fill('neigh');
    expect(await read(page, 'person')).toBe('K Karim Tazi neighbour · Owes you 5 EUR');
    await page.getByTestId('person').click();
    await expect(page.getByTestId('entry-person')).toHaveText('Karim Tazi');
});

test('two people with one name: a warning, and home says who is who', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await write(page, 'Samir', {amount: '6'});
    await openPerson(page, 'Samir');
    await page.getByTestId('person-about').click();
    await expect(page.getByTestId('same-name')).toHaveCount(0);
    await page.getByTestId('name').fill('karim ');
    await expect(page.getByTestId('same-name')).toBeVisible();
    await page.getByTestId('about').fill('at work');
    await page.getByTestId('form-save').click();
    await page.getByTestId('person-back').click();
    const rows = (await page.getByTestId('row-owedToMe').allInnerTexts()).map(bare);
    expect(rows[0]).toBe('karim at work 6 EUR');
    expect(rows[1]).toMatch(/^Karim \d+ \w+ 5 EUR$/);
});

test('each note keeps the others', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openPerson(page, 'Karim');
    await page.getByTestId('person-about').click();
    await page.getByTestId('about').fill('neighbour');
    await page.getByTestId('form-save').click();
    await page.getByTestId('doubtful').click();
    await page.getByTestId('agreed').click();
    await page.getByTestId('text').fill('In June');
    await page.getByTestId('form-save').click();
    await page.getByTestId('person-about').click();
    await page.getByTestId('phone').fill('0600');
    await page.getByTestId('form-save').click();
    expect(await read(page, 'person-about')).toBe('Karim neighbour');
    expect(await read(page, 'agreed')).toBe('What we agreed In June');
    await expect(page.getByTestId('doubtful')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('doubtful').click();
    await expect(page.getByTestId('doubtful')).toHaveAttribute('aria-checked', 'false');
    expect(await read(page, 'agreed')).toBe('What we agreed In June');
    await expect(page.getByTestId('call')).toBeVisible();
});

test('closing asks only when something was changed', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openPerson(page, 'Karim');
    await page.getByTestId('person-about').click();
    await page.getByTestId('form-close').click();
    await page.getByTestId('person-about').click();
    await page.getByTestId('about').fill('x');
    await page.getByTestId('form-close').click();
    await page.getByTestId('keep-writing').click();
    await expect(page.getByTestId('about')).toHaveValue('x');
    await page.getByTestId('form-close').click();
    await page.getByTestId('discard').click();
    expect(await read(page, 'person-about')).toBe('Karim About the person');
});

test('when saving fails, the form and the switch say so', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openPerson(page, 'Karim');
    await breakStorage(page);
    await page.getByTestId('doubtful').click();
    await expect(page.getByTestId('failed')).toBeVisible();
    await expect(page.getByTestId('doubtful')).toHaveAttribute('aria-checked', 'false');
    await page.getByTestId('agreed').click();
    await expect(page.getByTestId('failed')).toHaveCount(0);
    await page.getByTestId('text').fill('In June');
    await page.getByTestId('form-save').click();
    await expect(page.getByTestId('failed')).toBeVisible();
    await expect(page.getByTestId('text')).toHaveValue('In June');
});

test('a settled person keeps what was agreed, and shows no empty note', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await write(page, 'Karim', {way: 'received', amount: '5'});
    await page.getByTestId('fold').click();
    await openPerson(page, 'Karim');
    await expect(page.getByTestId('agreed')).toHaveCount(0);
});

test('Android Back closes the "?", then the form, one step at a time', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openPerson(page, 'Karim');
    await page.getByTestId('what-doubtful').click();
    await pressBack(page);
    await expect(page.getByTestId('doubtful-sheet')).toBeHidden();
    await page.getByTestId('agreed').click();
    await page.getByTestId('text').fill('x');
    await pressBack(page);
    await expect(page.getByTestId('discard-sheet')).toBeVisible();
    await pressBack(page);
    await expect(page.getByTestId('discard-sheet')).toBeHidden();
    await page.getByTestId('text').fill('');
    await pressBack(page);
    await expect(page.getByTestId('agreed')).toBeVisible();
});

test('on the phone, the number goes to the dialler and nowhere else', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await openPerson(page, 'Karim');
    await page.getByTestId('person-about').click();
    await page.getByTestId('phone').fill('+212 (6) 00');
    await page.getByTestId('form-save').click();
    await page.getByTestId('call').click();
    const dialled = async () => (await nativeCalls(page, 'Maktuba')).filter((c) => c.method === 'dial');
    await expect.poll(dialled).toHaveLength(1);
    expect((await dialled())[0]?.options).toEqual({number: '+212600'});
    await expect(page.getByTestId('person-open')).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
    test(`notes: no accessibility problems, ${theme} theme @rtl`, async ({page}) => {
        await openApp(page);
        await setTheme(page, theme);
        await write(page, 'Karim', {amount: '5'});
        await write(page, 'Samir', {amount: '5'});
        await openPerson(page, 'Samir');
        await expectAccessible(page);
        await page.getByTestId('what-doubtful').click();
        await expectAccessible(page);
        await page.getByTestId('doubtful-ok').click();
        await page.getByTestId('doubtful').click();
        await page.getByTestId('agreed').click();
        await expectAccessible(page);
        await page.getByTestId('text').fill('In June');
        await page.getByTestId('form-save').click();
        await page.getByTestId('person-about').click();
        await page.getByTestId('name').fill('Karim');
        await page.getByTestId('phone').fill('0600');
        await expectAccessible(page);
        await page.getByTestId('form-close').click();
        await expectAccessible(page);
        await page.getByTestId('keep-writing').click();
        await page.getByTestId('form-save').click();
        await expectAccessible(page);
        // Every target is big enough for a finger.
        for (const id of ['doubtful', 'what-doubtful', 'agreed', 'person-about', 'call']) {
            const box = await page.getByTestId(id).boundingBox();
            expect(Math.min(box?.width ?? 0, box?.height ?? 0), id).toBeGreaterThanOrEqual(44);
        }
    });
}
