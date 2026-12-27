import {fakeAndroid, nativeCalls, pressBack} from './support/native-fake';
import {expect, openApp, test} from './support/test';

test('Android learns the theme, for the status bar and the next launch screen', async ({page}) => {
    await fakeAndroid(page);
    await page.addInitScript(() => localStorage.setItem('maktuba.theme', 'dark'));
    await openApp(page);
    const themes = async () => (await nativeCalls(page, 'Maktuba')).filter((c) => c.method === 'setTheme');
    await expect.poll(themes).toHaveLength(1);
    expect((await themes())[0]?.options).toEqual({theme: 'dark'});
    expect((await nativeCalls(page, 'SystemBars'))[0]?.options).toEqual({style: 'DARK'});
});

test('Back on the home screen leaves the app', async ({page}) => {
    await fakeAndroid(page);
    await openApp(page);
    await expect.poll(() => pressBack(page)).toBeGreaterThan(0);
    await expect
        .poll(async () => (await nativeCalls(page, 'App')).some((c) => c.method === 'minimizeApp'))
        .toBe(true);
});
