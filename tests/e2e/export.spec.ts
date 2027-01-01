import type {Page} from '@playwright/test';
import {type FakePhone, fakeAndroid, nativeCalls, pressBack} from './support/native-fake';
import {expect, expectAccessible, openApp, read, setTheme, test, write} from './support/test';

const prints = async (page: Page) => (await nativeCalls(page, 'Maktuba')).filter((c) => c.method === 'print');

async function start(page: Page, phone: FakePhone = {}) {
    await fakeAndroid(page, phone);
    await openApp(page);
    await write(page, 'Karim', {
        way: 'received',
        amount: '1500',
        currency: 'EUR',
    });
}

async function print(page: Page, name?: string) {
    if (name) await page.getByTestId('owner').fill(name);
    await page.getByTestId('print').click();
}

test('the name is typed once, the page is printed, and the count starts again', async ({page}) => {
    await start(page);
    await expect(page.getByTestId('open-export')).toHaveText('Debts and amanahs as PDFNot exported yet');
    await page.getByTestId('open-export').click();
    await expect(page.getByTestId('print')).toBeDisabled();
    // The witnesses sign in both ways: an app does not take their place.
    await expect(page.getByTestId('export-hint')).toHaveText(
        'Sign it with two witnesses, by hand or with a signing app.',
    );
    await print(page, '  Ahmed El Idrissi ');
    await expect(page.getByTestId('export-hint')).toHaveText('PDF exported');
    expect(await read(page, 'page')).toMatch(/^Record of Ahmed El Idrissi .*WHAT I OWE Karim 1 500 EUR/);
    expect(await read(page, 'page')).toMatch(
        / A personal record\. It is not a will and does not share out an estate\. It gives no religious ruling\.$/,
    );

    const [job] = await prints(page);
    expect(job?.options.name).toMatch(/^Maktuba \d{4}-\d\d-\d\d$/);
    expect(job?.options.html).toContain('Ahmed El Idrissi');
    expect(job?.options.html).toContain('First witness');

    await page.getByTestId('export-back').click();
    await expect(page.getByTestId('open-export')).toHaveCount(0);
    await write(page, 'Karim', {amount: '500', currency: 'EUR'});
    await write(page, 'Samir', {amount: '5', currency: 'EUR'});
    expect(await read(page, 'open-export')).toMatch(
        /^Debts and amanahs as PDF ?Last export: \d+ \w+ · 2 changes$/,
    );

    // Remembered, also after the app was closed.
    await openApp(page);
    await page.getByTestId('open-export').click();
    await expect(page.getByTestId('owner')).toHaveCount(0);
    await page.getByTestId('rename').click();
    await expect(page.getByTestId('owner')).toHaveValue('Ahmed El Idrissi');
});

for (const how of ['stopped', 'fails'] as const) {
    test(`a print that ${how === 'fails' ? 'cannot open' : 'was cancelled'} is not an export`, async ({
        page,
    }) => {
        await start(page, {print: how});
        await page.getByTestId('open-export').click();
        await print(page, 'Ahmed');
        await expect.poll(() => prints(page)).toHaveLength(1);
        await expect(page.getByTestId('rename')).toBeVisible();
        await expect(page.getByTestId('failed')).toHaveCount(how === 'fails' ? 1 : 0);
        await expect(page.getByTestId('export-hint')).toContainText('Sign it with two witnesses');
        await page.getByTestId('export-back').click();
        await expect(page.getByTestId('open-export')).toHaveText('Debts and amanahs as PDFNot exported yet');
    });
}

test('two quick taps open one print screen', async ({page}) => {
    await start(page, {print: 'waits'});
    await page.getByTestId('open-export').click();
    await page.getByTestId('owner').fill('Ahmed');
    await page.getByTestId('print').dblclick();
    await expect(page.getByTestId('rename')).toBeVisible();
    expect(await prints(page)).toHaveLength(1);
});

test('a name cannot put anything else on the printed page', async ({page}) => {
    await start(page);
    await page.getByTestId('open-export').click();
    await print(page, '<img src=x>');
    await expect.poll(() => prints(page)).toHaveLength(1);
    const html = String((await prints(page))[0]?.options.html);
    expect(html).toContain('&lt;img src=x&gt;');
    expect(html).not.toContain('<img');
});

test('from the totals, and Android Back returns there', async ({page}) => {
    await start(page);
    await page.getByTestId('open-totals').click();
    await page.getByTestId('totals-export').click();
    await expect(page.getByTestId('page')).toBeVisible();
    await pressBack(page);
    await expect(page.getByTestId('totals-export')).toBeVisible();
    await pressBack(page);
    await expect(page.getByTestId('add')).toBeVisible();
});

test('the printed page fits A4, and the signatures stay together', async ({page, context}) => {
    await start(page);
    for (let i = 0; i < 3; i++) await write(page, `Person ${i}`, {amount: '5', currency: 'EUR'});
    await page.getByTestId('open-export').click();
    await print(page, 'Ahmed');
    await expect.poll(() => prints(page)).toHaveLength(1);
    const html = String((await prints(page))[0]?.options.html);
    const paper = await context.newPage();
    await paper.setContent(html);
    const {scrollWidth, clientWidth} = await paper.evaluate(() => {
        document.body.style.width = '178mm'; // A4 without its margins
        const {scrollWidth, clientWidth} = document.querySelector('.paper') as HTMLElement;
        return {scrollWidth, clientWidth};
    });
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    expect(await paper.locator('.end').evaluate((e) => getComputedStyle(e).breakInside)).toBe('avoid');
});

test('in Arabic, as approved @rtl-only', async ({page}) => {
    await start(page);
    await expect(page.getByTestId('open-export')).toHaveText('الديون والأمانات في ملف PDFلم يُصدَّر السجلّ بعد');
    await page.getByTestId('open-export').click();
    await print(page, 'أحمد');
    await expect(page.getByTestId('export-hint')).toHaveText('تم تصدير PDF');
    expect(await read(page, 'page')).toMatch(/^سجلّ أحمد .*ما عليّ/);
    expect(String((await prints(page))[0]?.options.html)).toContain('dir="rtl"');
});

for (const theme of ['light', 'dark'] as const) {
    test(`no accessibility problems on the export, ${theme} theme @rtl`, async ({page}) => {
        await start(page);
        await setTheme(page, theme);
        await expectAccessible(page);
        expect((await page.getByTestId('open-export').boundingBox())?.height).toBeGreaterThanOrEqual(44);
        await page.getByTestId('open-export').click();
        await expectAccessible(page);
        await print(page, 'Ahmed');
        await expect(page.getByTestId('rename')).toBeVisible();
        await expectAccessible(page);
    });
}

test('the PDF row is a plain row at the end of the list, not a warning', async ({page}) => {
    await start(page);
    const row = page.getByTestId('open-export');
    await expect(page.getByTestId('on-paper')).toContainText('On paper');
    const last = await row.evaluate((el) => {
        const groups = [...(el.getRootNode() as ShadowRoot).querySelectorAll('[data-testid^="group-"]')];
        return (
            groups.length > 0 &&
            groups.every((g) => g.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
        );
    });
    expect(last).toBe(true);
    expect(await row.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
});
