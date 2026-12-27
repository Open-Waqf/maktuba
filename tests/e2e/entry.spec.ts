import {fakeAndroid, nativeCalls, pressBack} from './support/native-fake';
import {expect, openApp, read, test, write} from './support/test';

test('the first entry: from the empty screen to a line on home', async ({page}) => {
    await openApp(page);
    await page.getByTestId('add').click();
    await expect(page.getByTestId('who-search')).toBeFocused();
    await page.getByTestId('who-search').fill('  Youssef   Benali ');
    await page.getByTestId('person-new').click();
    await expect(page.getByTestId('entry-person')).toHaveText('Youssef Benali');
    // Ready for the number at once, nothing to save yet.
    await expect(page.getByTestId('amount')).toBeFocused();
    await expect(page.getByTestId('save')).toBeDisabled();
    await expect(page.getByTestId('after')).toHaveCount(0);
    await page.getByTestId('amount').fill('500');
    expect(await read(page, 'after')).toBe(
        'After saving: Youssef Benali owes you 500 EUR Now: No debt between you in EUR',
    );
    await page.getByTestId('save').click();
    expect(await read(page, 'group-owedToMe')).toMatch(/^I AM OWED Youssef Benali \d+ \w+ 500 EUR$/);
    await expect(page.getByTestId('saved')).toContainText('Entry saved');
});

test('the sentence follows every choice', async ({page}) => {
    await openApp(page);
    await write(page, 'Youssef', {amount: '300'});
    await page.getByTestId('add-with').click();
    await expect(page.getByTestId('entry-person')).toHaveText('Youssef');
    await page.getByTestId('amount').fill('400');
    const after = () => read(page, 'after');
    expect(await after()).toBe('After saving: Youssef owes you 700 EUR Now: Youssef owes you 300 EUR');
    await page.getByTestId('way-received').check();
    expect(await after()).toBe('After saving: You owe Youssef 100 EUR Now: Youssef owes you 300 EUR');
    await page.getByTestId('kind-amanah').check();
    expect(await after()).toBe(
        'After saving: You keep 400 EUR for Youssef Now: Nothing kept between you in EUR',
    );
    await page.getByTestId('way-gave').check();
    expect(await after()).toBe(
        'After saving: Youssef keeps 400 EUR for you Now: Nothing kept between you in EUR',
    );
    await page.getByTestId('kind-debt').check();
    await page.getByTestId('way-received').check();
    await page.getByTestId('amount').fill('300');
    expect(await after()).toBe('After saving: No debt between you in EUR Now: Youssef owes you 300 EUR');
});

test('four groups, each shown only when it holds something', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {way: 'received', amount: '1500'});
    await expect(page.getByTestId('group-iOwe')).toContainText('Karim');
    for (const g of ['iKeep', 'owedToMe', 'keptForMe'])
        await expect(page.getByTestId(`group-${g}`)).toHaveCount(0);
    await write(page, 'Aunt Khadija', {way: 'received', kind: 'amanah', amount: '20 000', currency: 'MAD'});
    await write(page, 'Youssef', {amount: '300', currency: 'EUR'});
    await write(page, 'Youssef', {amount: '2000', currency: 'MAD'});
    await write(page, 'Youssef', {kind: 'amanah', amount: '500', currency: 'EUR'});
    const groups = await page
        .locator('mk-home section')
        .evaluateAll((all) => all.map((s) => s.dataset.testid));
    expect(groups).toEqual(['group-iOwe', 'group-iKeep', 'group-owedToMe', 'group-keptForMe']);
    await expect(page.getByTestId('row-owedToMe')).toHaveCount(1);
    expect(await read(page, 'row-owedToMe')).toMatch(/300 EUR 2 000 MAD$/);
    // Settled: out of the groups, still in the list of people.
    await write(page, 'Karim', {way: 'gave', amount: '1500', currency: 'EUR'});
    await expect(page.getByTestId('group-iOwe')).toHaveCount(0);
    await page.getByTestId('add').click();
    await page.getByTestId('who-search').fill('kar');
    expect(await read(page, 'person')).toBe('K Karim Nothing open');
});

test('everything is still there after the app was closed', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {way: 'received', amount: '12.50'});
    await page.reload();
    expect(await read(page, 'row-iOwe')).toMatch(/12.50 EUR$/);
});

test('an unclear amount is explained, not guessed', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '1'});
    await page.getByTestId('add-with').click();
    const amount = page.getByTestId('amount');
    for (const typed of ['1,500', 'abc', '-5', '1.234']) {
        await amount.fill(typed);
        await expect(page.getByTestId('unclear')).toBeVisible();
        await expect(page.getByTestId('save')).toBeDisabled();
    }
    // Still being typed: no message.
    for (const typed of ['', '0', '0.', '12.', '٠٫']) {
        await amount.fill(typed);
        await expect(page.getByTestId('unclear')).toHaveCount(0);
        await expect(page.getByTestId('save')).toBeDisabled();
    }
    await amount.fill('٥٠٠٫٥٠');
    expect(await read(page, 'after')).toContain('owes you 501.50 EUR');
});

test('a known name is offered before a new person', async ({page}) => {
    await openApp(page);
    await write(page, 'خالتي خديجة', {way: 'received', kind: 'amanah', amount: '20000', currency: 'MAD'});
    await write(page, 'Khalid', {amount: '5'});
    await page.getByTestId('add').click();
    await expect(page.getByTestId('person')).toHaveCount(2);
    await page.getByTestId('who-search').fill('خديجه');
    await expect(page.getByTestId('person')).toHaveCount(1);
    expect(await read(page, 'person')).toContain('You keep 20 000 MAD');
    await expect(page.getByTestId('person-new')).toContainText('خديجه');
});

test('the currency: search, any in the world, then the last one used with that person', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await page.getByTestId('add-with').click();
    await page.getByTestId('currency').click();
    await page.getByTestId('currency-search').fill('moroc');
    await page.getByTestId('currency-MAD').click();
    await expect(page.getByTestId('currency')).toHaveText('MAD');
    await page.getByTestId('amount').fill('70');
    await page.getByTestId('save').click();
    await write(page, 'Samir', {amount: '1000', currency: 'JPY'});
    await page.getByTestId('row-owedToMe').filter({hasText: 'Karim'}).getByTestId('add-with').click();
    await expect(page.getByTestId('currency')).toHaveText('MAD');
    await page.getByTestId('currency').click();
    await page.getByTestId('currency-search').fill('zzz');
    await expect(page.getByText('No currency found')).toBeVisible();
});

test('how, note and date are kept, and the future is refused', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await page.getByTestId('add-with').click();
    await page.getByTestId('amount').fill('7');
    await page.getByTestId('more').click();
    await page.getByTestId('means-cash').click();
    await page.getByTestId('means-transfer').click();
    await page.getByTestId('note').fill(' for the car ');
    await page.getByTestId('date').fill('2999-01-01');
    await expect(page.getByTestId('save')).toBeDisabled();
    await page.getByTestId('date').fill('2025-10-12');
    await page.getByTestId('save').click();
    await expect(page.getByTestId('saved')).toBeVisible();
    const stored = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('maktuba.temporary') ?? '[]').at(-1),
    );
    expect(stored).toMatchObject({
        date: '2025-10-12',
        means: 'transfer',
        note: 'for the car',
        amount: {minor: 700, currency: 'EUR', decimals: 2},
    });
});

test('closing asks only when an amount would be lost', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await page.getByTestId('add-with').click();
    await page.getByTestId('entry-close').click();
    await expect(page.getByTestId('add')).toBeVisible();
    await page.getByTestId('add-with').click();
    await page.getByTestId('amount').fill('9');
    await page.getByTestId('entry-close').click();
    await page.getByTestId('keep-writing').click();
    await expect(page.getByTestId('amount')).toHaveValue('9');
    await page.getByTestId('entry-close').click();
    await page.getByTestId('discard').click();
    expect(await read(page, 'row-owedToMe')).toMatch(/ 5 EUR$/);
});

test('changing the person keeps what was typed', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await page.getByTestId('add-with').click();
    await page.getByTestId('amount').fill('9');
    await page.getByTestId('change-person').click();
    await page.getByTestId('who-close').click();
    await expect(page.getByTestId('entry-person')).toHaveText('Karim');
    await page.getByTestId('change-person').click();
    await page.getByTestId('who-search').fill('Samir');
    await page.getByTestId('person-new').click();
    await expect(page.getByTestId('amount')).toHaveValue('9');
    expect(await read(page, 'after')).toContain('Samir owes you 9 EUR');
});

test('two quick taps on Save write one entry', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await page.getByTestId('add-with').click();
    await page.getByTestId('amount').fill('9');
    await page.getByTestId('save').evaluate((b: HTMLButtonElement) => {
        b.click();
        b.click();
    });
    expect(await read(page, 'row-owedToMe')).toMatch(/14 EUR$/);
});

test('when saving fails, it says so and nothing typed is lost', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await page.evaluate(() => {
        Storage.prototype.setItem = () => {
            throw new Error('full');
        };
    });
    await page.getByTestId('add-with').click();
    await page.getByTestId('amount').fill('9');
    await page.getByTestId('save').click();
    await expect(page.getByTestId('failed')).toBeVisible();
    await expect(page.getByTestId('amount')).toHaveValue('9');
    await expect(page.getByTestId('save')).toBeEnabled();
});

test('a name is shown as typed, never run as code', async ({page}) => {
    await openApp(page);
    const name = '<img src=x onerror=alert(1)> {{amount}}';
    await write(page, name, {amount: '5'});
    await expect(page.getByTestId('row-owedToMe')).toContainText(name);
});

test.describe('on the phone', () => {
    test('the first currency is the one of the phone', async ({page}) => {
        await fakeAndroid(page, {currency: 'MAD'});
        await openApp(page);
        await page.getByTestId('add').click();
        await page.getByTestId('who-search').fill('Karim');
        await page.getByTestId('person-new').click();
        await expect(page.getByTestId('currency')).toHaveText('MAD');
    });

    test('Back goes one step at a time, then leaves the app', async ({page}) => {
        await fakeAndroid(page);
        await openApp(page);
        await write(page, 'Karim', {way: 'received', kind: 'amanah', amount: '5'});
        await page.getByTestId('what-amanah').click();
        await expect(page.getByTestId('amanah-sheet')).toBeVisible();
        await pressBack(page);
        await expect(page.getByTestId('amanah-sheet')).toBeHidden();
        await page.getByTestId('add-with').click();
        await page.getByTestId('amount').fill('9');
        await page.getByTestId('currency').click();
        await pressBack(page);
        await expect(page.getByTestId('amount')).toHaveValue('9');
        await pressBack(page);
        await expect(page.getByTestId('discard-sheet')).toBeVisible();
        await pressBack(page);
        await expect(page.getByTestId('discard-sheet')).toBeHidden();
        await page.getByTestId('amount').fill('');
        await pressBack(page);
        await expect(page.getByTestId('add')).toBeVisible();
        const left = async () =>
            (await nativeCalls(page, 'App')).filter((c) => c.method === 'minimizeApp').length;
        expect(await left()).toBe(0);
        await pressBack(page);
        await expect.poll(left).toBe(1);
    });

    test('a build that is not for tests never saves unencrypted data', async ({page}) => {
        await fakeAndroid(page, {testBuild: false});
        await openApp(page);
        await page.getByTestId('add').click();
        await page.getByTestId('who-search').fill('Karim');
        await page.getByTestId('person-new').click();
        await page.getByTestId('amount').fill('5');
        await page.getByTestId('save').click();
        await expect(page.getByTestId('failed')).toBeVisible();
        expect(await page.evaluate(() => localStorage.getItem('maktuba.temporary'))).toBeNull();
    });
});

test('in Arabic: sentences and amounts in the right order @rtl-only', async ({page}) => {
    await openApp(page);
    await write(page, 'كريم (الجار)', {way: 'received', amount: '1500', currency: 'EUR'});
    await page.getByTestId('add-with').click();
    await page.getByTestId('amount').fill('500');
    expect(await read(page, 'after')).toBe(
        'بعد الحفظ: عليك دَين لصالح كريم (الجار): 1 000 EUR حاليًا: عليك دَين لصالح كريم (الجار): 1 500 EUR',
    );
    await expect(page.locator('mk-entry')).toHaveCSS('direction', 'rtl');
    // The example number stays in one piece: without the marks it reads "500 1".
    await page.getByTestId('amount').fill('1,500');
    await expect(page.getByTestId('unclear')).toContainText('\u20661\u00a0500\u2069');
    // An empty field follows the page, a filled one follows what is typed.
    await page.getByTestId('more').click();
    await expect(page.getByTestId('note')).toHaveCSS('direction', 'rtl');
    await page.getByTestId('note').fill('car');
    await expect(page.getByTestId('note')).toHaveCSS('direction', 'ltr');
    await page.getByTestId('currency').click();
    await expect(page.getByTestId('currency-search')).toHaveCSS('direction', 'rtl');
});

test('the fields of an entry do not touch each other', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await page.getByTestId('add-with').click();
    const gaps = await page.locator('mk-entry .field').evaluateAll((fields) => {
        const boxes = fields.map((f) => f.getBoundingClientRect());
        return boxes.slice(1).map((b, i) => b.top - (boxes[i]?.bottom ?? 0));
    });
    expect(gaps).toHaveLength(3);
    for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(8);
});
