import {expect, expectAccessible, openApp, setTheme, test, write} from './support/test';

// axe on every screen, in both themes. Contrast is part of it (WCAG 2 AA: 4.5:1 for text).
for (const theme of ['light', 'dark'] as const) {
    test(`no accessibility problems, ${theme} theme @rtl`, async ({page}) => {
        await openApp(page);
        await setTheme(page, theme);
        await expectAccessible(page);
        await write(page, 'Khadija', {way: 'received', kind: 'amanah', amount: '20000', currency: 'MAD'});
        await expectAccessible(page);
        await page.getByTestId('what-amanah').click();
        await expectAccessible(page);
        await page.getByTestId('amanah-ok').click();
        await page.getByTestId('add').click();
        await expectAccessible(page);
        await page.getByTestId('who-search').fill('Kha');
        await expectAccessible(page);
        await page.getByTestId('person').click();
        await expectAccessible(page);
        await page.getByTestId('amount').fill('1,500');
        await page.getByTestId('more').click();
        await expectAccessible(page);
        await page.getByTestId('amount').fill('1500');
        await expectAccessible(page);
        await page.getByTestId('currency').click();
        await expectAccessible(page);
        await page.getByTestId('currency-close').click();
        await page.getByTestId('entry-close').click();
        await expectAccessible(page);
    });
}

test('nothing tappable is smaller than 44 px @rtl', async ({page}) => {
    await openApp(page);
    const small = () =>
        page.evaluate(() => {
            const found: string[] = [];
            const walk = (root: Document | ShadowRoot) => {
                for (const el of root.querySelectorAll('*')) {
                    if (el.shadowRoot) walk(el.shadowRoot);
                    if (!el.matches('button, input')) continue;
                    const {width, height} = el.getBoundingClientRect();
                    if (width && (width < 43.5 || height < 43.5)) found.push(`${el.id} ${width}x${height}`);
                }
            };
            walk(document);
            return found;
        });
    await write(page, 'Khadija', {way: 'received', kind: 'amanah', amount: '5'});
    expect(await small()).toEqual([]);
    await page.getByTestId('add').click();
    expect(await small()).toEqual([]);
    await page.getByTestId('person').click();
    await page.getByTestId('more').click();
    expect(await small()).toEqual([]);
    await page.getByTestId('currency').click();
    expect(await small()).toEqual([]);
    await page.getByTestId('currency-close').click();
    await page.getByTestId('entry-close').click();
    await page.getByTestId('open').click();
    expect(await small()).toEqual([]);
    await page.getByTestId('line').click();
    await page.getByTestId('entry-correct').click();
    await page.getByTestId('cancel').click();
    expect(await small()).toEqual([]);
});
