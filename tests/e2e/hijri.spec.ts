import type {Movement} from '../../src/lib/money/entry';
import {fakeAndroid} from './support/native-fake';
import {
    expect,
    expectAccessible,
    openApp,
    type Page,
    putRecord,
    read,
    setTheme,
    stored,
    test,
    write,
} from './support/test';

// 1 January 2027 is 23 Rajab 1448 in the Umm al-Qura calendar.
const NEW_YEAR = new Date('2027-01-01T10:00:00');

const openPerson = (page: Page, name: string) =>
    page.getByTestId('open').filter({hasText: name}).first().click();

const saved = (page: Page) =>
    page.evaluate(() => [
        localStorage.getItem('maktuba.calendar'),
        localStorage.getItem('maktuba.hijri_shift'),
    ]);

/** Karim with three debts: 1 January 2027, 1 December 2026 and 12 March 2024. Dates shown in Hijri. */
async function start(page: Page, name = 'Karim') {
    await page.clock.setFixedTime(NEW_YEAR);
    await fakeAndroid(page);
    await openApp(page);
    await write(page, name, {amount: '1200', currency: 'MAD'});
    const all = [...(await stored(page))];
    const one = all.at(-1) as Movement;
    all.push({...one, id: 'december', date: '2026-12-01'}, {...one, id: 'ramadan', date: '2024-03-12'});
    await putRecord(page, all);
    await page.evaluate(() => localStorage.setItem('maktuba.calendar', 'hijri'));
    await openApp(page);
}

test('dates are Gregorian until Hijri is chosen; the day can be moved by one, and all of it is kept', async ({
    page,
}) => {
    await page.clock.setFixedTime(NEW_YEAR);
    await openApp(page);
    await page.getByTestId('open-settings').click();
    await expect(page.getByTestId('dates-gregorian')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('hijri-day')).toHaveCount(0);

    await page.getByTestId('dates-hijri').click();
    await expect(page.getByTestId('dates-hijri')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('shift-0')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('hijri-today')).toHaveText('Today: 23 Rajab 1448 AH');
    await page.getByTestId('shift-1').click();
    await expect(page.getByTestId('hijri-today')).toHaveText('Today: 24 Rajab 1448 AH');
    await page.getByTestId('shift--1').click();
    await expect(page.getByTestId('hijri-today')).toHaveText('Today: 22 Rajab 1448 AH');
    await expect(page.getByTestId('shift--1')).toHaveAttribute('aria-checked', 'true');
    expect(await saved(page)).toEqual(['hijri', '-1']);
    await expectAccessible(page);

    // Kept for the next start.
    await openApp(page);
    await page.getByTestId('open-settings').click();
    await expect(page.getByTestId('dates-hijri')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('hijri-today')).toHaveText('Today: 22 Rajab 1448 AH');

    // Back to Gregorian: the correction is not shown, and it is not lost.
    await page.getByTestId('dates-gregorian').click();
    await expect(page.getByTestId('hijri-day')).toHaveCount(0);
    expect(await saved(page)).toEqual(['gregorian', '-1']);
});

test('a phone that does not know the Hijri calendar has no such setting, and its dates stay Gregorian', async ({
    page,
}) => {
    await page.addInitScript(() => {
        const real = Intl.DateTimeFormat.prototype.resolvedOptions;
        Intl.DateTimeFormat.prototype.resolvedOptions = function () {
            return {...real.call(this), calendar: 'gregory'};
        };
        localStorage.setItem('maktuba.calendar', 'hijri');
    });
    await page.clock.setFixedTime(NEW_YEAR);
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await expect(page.getByTestId('open').first()).toContainText('1 January');
    await page.getByTestId('open-settings').click();
    await expect(page.getByTestId('theme-system')).toBeVisible();
    await expect(page.getByTestId('dates-hijri')).toHaveCount(0);
    await expect(page.getByTestId('hijri-day')).toHaveCount(0);
});

test('a person has their months and days in Hijri, and the record keeps the Gregorian day', async ({
    page,
}) => {
    await start(page);
    await openPerson(page, 'Karim');
    await expect(page.locator('mk-person-page h2.label')).toHaveText([
        'Rajab 1448',
        'Jumada II 1448',
        'Ramadan 1445',
    ]);
    const lines = page.getByTestId('line');
    await expect(lines.nth(0)).toContainText('23 Rajab');
    await expect(lines.nth(1)).toContainText('21 Jumada II');
    await expect(lines.nth(2)).toContainText('2 Ramadan');
    const dates = (await stored(page)).flatMap((c) => (c.type === 'movement' ? [c.date] : []));
    expect(dates).toEqual(['2027-01-01', '2026-12-01', '2024-03-12']);

    // With the day moved, the same entries, one day later.
    await page.evaluate(() => localStorage.setItem('maktuba.hijri_shift', '1'));
    await openApp(page);
    await openPerson(page, 'Karim');
    await expect(page.getByTestId('line').nth(0)).toContainText('24 Rajab');
    await expect(page.getByTestId('line').nth(2)).toContainText('3 Ramadan');
});

test('a new entry shows the Hijri day under the date, and only in Hijri', async ({page}) => {
    await start(page);
    await page.getByTestId('add').click();
    await page.getByTestId('who-search').fill('Karim');
    await page.getByTestId('person').first().click();
    await expect(page.getByTestId('more')).toContainText('Today, 23 Rajab');
    await page.getByTestId('more').click();
    await expect(page.getByTestId('date-hijri')).toHaveText('23 Rajab 1448 AH');
    await page.getByTestId('date').fill('2026-12-01');
    await expect(page.getByTestId('date-hijri')).toHaveText('21 Jumada II 1448 AH');
    await expect(page.getByTestId('date')).toHaveValue('2026-12-01');
    await expectAccessible(page);
    await page.getByTestId('entry-close').click();

    await page.evaluate(() => localStorage.setItem('maktuba.calendar', 'gregorian'));
    await openApp(page);
    await page.getByTestId('add').click();
    await page.getByTestId('who-search').fill('Karim');
    await page.getByTestId('person').first().click();
    await expect(page.getByTestId('more')).toContainText('Today, 1 January');
    await page.getByTestId('more').click();
    await expect(page.getByTestId('date-hijri')).toHaveCount(0);
});

test('the statement and the printed page carry both days', async ({page}) => {
    await start(page);
    await openPerson(page, 'Karim');
    await page.getByTestId('open-statement').click();
    const said = await read(page, 'statement');
    expect(said).toContain('23 Rajab 1448 AH (1 January 2027)');
    expect(said).toContain('21 Jumada II 1448 AH (1 Dec 2026)');
    expect(said).toContain('2 Ramadan 1445 AH (12 Mar 2024)');
    await page.getByTestId('statement-back').click();
    await page.getByTestId('person-back').click();

    await page.getByTestId('open-export').click();
    await page.getByTestId('owner').fill('Ahmed El Idrissi');
    expect(await read(page, 'page')).toContain('23 Rajab 1448 AH (1 January 2027)');
});

test('in Arabic, as approved @rtl-only', async ({page}) => {
    await start(page, 'كريم');
    await page.getByTestId('open-settings').click();
    await expect(page.locator('#dates-label')).toHaveText('التقويم');
    await expect(page.getByTestId('dates-gregorian')).toHaveText('ميلادي');
    await expect(page.getByTestId('dates-hijri')).toHaveText('هجري');
    await expect(page.locator('#shift-label')).toHaveText('اليوم الهجري');
    await expect(page.getByTestId('hijri-today')).toHaveText('اليوم: 23 رجب 1448 هـ');
    // The sign stays in front of the number.
    expect(await page.getByTestId('shift-1').innerText()).toBe('\u2066+1\u2069');
    expect(await page.getByTestId('shift--1').innerText()).toBe('\u2066\u22121\u2069');
    await page.getByTestId('settings-back').click();

    await openPerson(page, 'كريم');
    await expect(page.locator('mk-person-page h2.label')).toHaveText([
        'رجب 1448',
        'جمادى الآخرة 1448',
        'رمضان 1445',
    ]);
    await expect(page.getByTestId('line').nth(1)).toContainText('21 جمادى الآخرة');
    await page.getByTestId('open-statement').click();
    expect(await read(page, 'statement')).toContain('23 رجب 1448 هـ (1 يناير 2027)');
});

for (const theme of ['light', 'dark'] as const) {
    test(`no accessibility problems with Hijri dates, ${theme} theme @rtl`, async ({page}) => {
        await start(page);
        await setTheme(page, theme);
        await page.getByTestId('open-settings').click();
        await expect(page.getByTestId('hijri-day')).toBeVisible();
        await expectAccessible(page);
        await page.getByTestId('settings-back').click();
        await page.getByTestId('add').click();
        await page.getByTestId('who-search').fill('K');
        await page.getByTestId('person').first().click();
        await page.getByTestId('more').click();
        await expect(page.getByTestId('date-hijri')).toBeVisible();
        await expectAccessible(page);
    });
}
