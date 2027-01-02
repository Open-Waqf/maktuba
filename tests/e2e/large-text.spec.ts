import type {Locator, Page} from '@playwright/test';
import {expect, openApp, test, write} from './support/test';

// A phone with the largest text and the largest display size, both at once.
test.use({viewport: {width: 320, height: 660}});
const enlarge = (page: Page) =>
    page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
    });

/** The words that are cut in two by the end of a line. */
const cutWords = (where: Locator) =>
    where.evaluateAll((all) => {
        const cut: string[] = [];
        for (const el of all) {
            const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            for (let n = walk.nextNode(); n; n = walk.nextNode())
                for (const m of (n.textContent ?? '').matchAll(/[^\s\u00a0]+/g)) {
                    const range = document.createRange();
                    range.setStart(n, m.index);
                    range.setEnd(n, m.index + m[0].length);
                    const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
                    if (tops.size > 1) cut.push(m[0]);
                }
        }
        return cut;
    });

async function expectInside(page: Page, ...ids: string[]) {
    for (const id of ids) {
        const box = await page.getByTestId(id).first().boundingBox();
        expect(box?.x, id).toBeGreaterThanOrEqual(0);
        expect((box?.x ?? 0) + (box?.width ?? 999), id).toBeLessThanOrEqual(320);
    }
}

test('home: a name is never cut, and every button is on the screen @rtl', async ({page}) => {
    await openApp(page);
    await write(page, 'Youssef', {amount: '120000', currency: 'MAD'});
    await write(page, 'عبد الرحمن', {amount: '120000', currency: 'MAD'});
    await enlarge(page);
    expect(await cutWords(page.getByTestId('open'))).toEqual([]);
    await expectInside(page, 'open-settings', 'open-totals', 'open', 'add-with');
});

test('home: a name wider than the screen is cut, and stays inside @rtl', async ({page}) => {
    await openApp(page);
    await write(page, 'A'.repeat(40), {amount: '120000', currency: 'MAD'});
    await enlarge(page);
    await expectInside(page, 'open', 'add-with');
    const name = await page.getByTestId('open').locator('bdi').boundingBox();
    expect(name?.x).toBeGreaterThanOrEqual(0);
    expect((name?.x ?? 0) + (name?.width ?? 999)).toBeLessThanOrEqual(320);
});

test('a new entry: no word is cut in the name and the choices @rtl', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5', currency: 'MAD'});
    await page.getByTestId('add-with').click();
    await enlarge(page);
    expect(await cutWords(page.getByTestId('entry-person'))).toEqual([]);
    expect(await cutWords(page.locator('.seg:not(.up) span'))).toEqual([]);
    await expectInside(page, 'change-person', 'way-gave', 'way-received', 'kind-debt', 'kind-amanah');
});

test('old records: the number of a step has room beside its text @rtl', async ({page}) => {
    await openApp(page);
    await page.getByTestId('open-settings').click();
    await page.getByTestId('open-import').click();
    const step = page.locator('ol li').first();
    // The steps are counted: 1, 2, 3.
    await expect(step).toHaveCSS('counter-increment', 'step 1');
    /** The space between the start of the line and its text. */
    const room = () =>
        step.evaluate((li) => {
            const range = document.createRange();
            range.selectNodeContents(li);
            const [text, line] = [range.getBoundingClientRect(), li.getBoundingClientRect()];
            return document.documentElement.dir === 'rtl' ? line.right - text.right : text.left - line.left;
        });
    expect(await room()).toBeCloseTo(22, 0);
    // As Android does it: only the letters grow.
    await step.evaluate((li) => {
        li.style.fontSize = '40px';
    });
    expect(await room()).toBeGreaterThan(30);
    await expectInside(page, 'import-back');
});
