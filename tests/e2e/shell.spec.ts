import {expect, openApp, test} from './support/test';

test('opens on the empty home screen', async ({page}) => {
    await openApp(page);
    await expect(page.getByRole('heading', {name: 'Maktuba'})).toBeVisible();
    await expect(page.getByTestId('home-empty')).toHaveText('Nothing written yet');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
});

test('a phone in Arabic opens the app in Arabic, right to left @rtl-only', async ({page}) => {
    await openApp(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', {name: 'مكتوبة'})).toBeVisible();
});

test('a saved language and theme win over the phone', async ({page}) => {
    await page.addInitScript(() => {
        localStorage.setItem('maktuba.locale', 'ar');
        localStorage.setItem('maktuba.theme', 'dark');
    });
    await openApp(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(20, 25, 23)');
});
