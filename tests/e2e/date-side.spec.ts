import {expect, openApp, test, write} from './support/test';

// An Arabic phone with the app in English: the browser draws a date field in the direction of its own
// language, not of the page. No style can change that, so this file starts the browser in Arabic.
test.use({
    locale: 'ar',
    launchOptions: {
        args: ['--lang=ar', '--disable-background-networking', '--disable-component-update'],
        env: {...process.env, LANGUAGE: 'ar'} as Record<string, string>,
    },
});

test('the hint of an empty date is not over the calendar icon', async ({page}) => {
    await openApp(page);
    await page.getByTestId('open-settings').click();
    await page.getByTestId('open-language').click();
    await page.getByTestId('language-en').click();
    await page.getByTestId('language-back').click();
    await page.getByTestId('settings-back').click();
    await write(page, 'Youssef', {amount: '300'});
    await page.getByTestId('open').first().click();
    await page.getByTestId('agreed').click();
    await expect(page.getByTestId('by-hint')).toHaveText('Choose a day');
    // Without this the test would prove nothing.
    await expect(page.getByTestId('by')).toHaveCSS('direction', 'rtl');
    const field = await page.getByTestId('by').boundingBox();
    const hint = await page.getByTestId('by-hint').boundingBox();
    if (!field || !hint) throw new Error('not drawn');
    // The icon is on the left, so the hint is on the right.
    expect(field.x + field.width - hint.x - hint.width).toBeLessThan(20);
});
