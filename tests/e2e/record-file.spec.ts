import type {Page} from '@playwright/test';
import {decode, fromBase64} from '../../src/lib/record-file';
import {fakeAndroid} from './support/native-fake';
import {expect, expectAccessible, keyIn, openApp, read, setTheme, stored, test, write} from './support/test';

const movements = async (page: Page) => (await stored(page)).filter((c) => c.type === 'movement').length;

/** Types an entry and taps Save, without waiting for "saved". */
async function tapSave(page: Page, name: string, amount: string) {
    await page.getByTestId('add').click();
    await page.getByTestId('who-search').fill(name);
    const known = page.getByTestId('person').filter({hasText: name});
    if (await known.count()) await known.first().click();
    else await page.getByTestId('person-new').click();
    await page.getByTestId('amount').fill(amount);
    await page.getByTestId('save').click();
}

const set = (page: Page, key: string, value: string | null) =>
    page.evaluate(
        ([k, v]) =>
            v === null
                ? localStorage.removeItem(k as string)
                : localStorage.setItem(k as string, v as string),
        [key, value],
    );

/** The file as it is on the fake disk, opened with the key next to it. */
async function onDisk(page: Page) {
    const {local, record} = await page.evaluate(() => ({
        local: JSON.parse(localStorage.getItem('maktuba.local') ?? 'null'),
        record: JSON.parse(localStorage.getItem('maktuba.record') ?? 'null'),
    }));
    return {
        data: record.data as string,
        found: await decode(fromBase64(record.data), fromBase64(keyIn(JSON.stringify(local)))),
    };
}

// The app is killed at every moment of a save. After it, the record always opens, with the entry or
// without it, never with half of it. And the next save works.
const MOMENTS = ['before the key', 'after the key', 'before the record', 'while writing', 'after the record'];

for (const moment of MOMENTS) {
    test(`killed ${moment}, during the very first save`, async ({page}) => {
        await fakeAndroid(page);
        await openApp(page);
        await set(page, 'fake.kill', moment);
        await tapSave(page, 'Karim', '5');
        await page.waitForTimeout(300);
        await expect(page.getByTestId('saved')).toHaveCount(0);

        await set(page, 'fake.kill', null);
        await openApp(page);
        const kept = moment === 'after the record' ? 1 : 0;
        expect(await movements(page)).toBe(kept);
        await expect(page.getByTestId('open')).toHaveCount(kept);
        await write(page, 'Samir', {amount: '7'});
        expect(await movements(page)).toBe(kept + 1);
    });
}

for (const moment of MOMENTS.slice(2)) {
    test(`killed ${moment}, during a later save`, async ({page}) => {
        await fakeAndroid(page);
        await openApp(page);
        await write(page, 'Karim', {amount: '5'});
        await set(page, 'fake.kill', moment);
        await tapSave(page, 'Samir', '7');
        await page.waitForTimeout(300);
        await expect(page.getByTestId('saved')).toHaveCount(0);

        await set(page, 'fake.kill', null);
        await openApp(page);
        const kept = moment === 'after the record' ? 2 : 1;
        expect(await movements(page)).toBe(kept);
        await expect(page.getByTestId('open')).toHaveCount(kept);
        await write(page, 'Karim', {amount: '1'});
        expect(await movements(page)).toBe(kept + 1);
    });
}

test('two saves at the same moment are both kept', async ({page}) => {
    await fakeAndroid(page, {print: 'late'});
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await page.getByTestId('open-export').click();
    await page.getByTestId('owner').fill('Ahmed');
    await page.getByTestId('print').click();
    await page.getByTestId('export-back').click();
    // The printer finishes while an entry is being saved.
    await set(page, 'fake.slow', '1');
    await tapSave(page, 'Samir', '7');
    await set(page, 'fake.printed', '1');
    await expect(page.getByTestId('saved')).toBeVisible();
    await expect
        .poll(async () => (await stored(page)).map((c) => c.type))
        .toEqual(['person', 'movement', 'owner', 'person', 'movement', 'export']);
});

test('nothing readable is kept: no name, no amount, and the old unencrypted entries are gone', async ({
    page,
}) => {
    await openApp(page);
    await set(page, 'maktuba.temporary', '[{"type":"person","id":"x","name":"Old Karim"}]');
    await openApp(page);
    await write(page, 'Karim Tazi', {amount: '1234', currency: 'EUR'});
    const kept = await page.evaluate(() => Object.entries(localStorage).flat().join('\n'));
    const plain = kept + Buffer.from((await onDisk(page)).data, 'base64').toString('latin1');
    for (const secret of ['Karim', 'Tazi', '1234', '123400', 'EUR', 'movement'])
        expect(plain).not.toContain(secret);
    expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual([
        'maktuba.local',
        'maktuba.record',
    ]);
});

test('a record that does not open is never written over', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    const before = (await onDisk(page)).data;
    // Another key on the phone than the one of the file.
    await page.evaluate(() => {
        const local = JSON.parse(localStorage.getItem('maktuba.local') ?? '{}');
        localStorage.setItem('maktuba.local', JSON.stringify({...local, secret: btoa('0123456789abcdef')}));
    });
    await openApp(page);
    await expect(page.getByTestId('record-problem')).toHaveText(
        'The record on this phone could not be read. Nothing was changed or deleted.',
    );
    await expect(page.getByTestId('open')).toHaveCount(0);
    await expect(page.getByTestId('add')).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('maktuba.record') ?? '{}').data)).toBe(
        before,
    );

    // A record that came back without any key (Android's backup on a new phone).
    await set(page, 'maktuba.local', null);
    await openApp(page);
    // It waits for the owner's key (tests/e2e/restore.spec.ts).
    await expect(page.getByTestId('restore-came')).toBeVisible();
    await expect(page.getByTestId('add')).toHaveCount(0);
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['maktuba.record']);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('maktuba.record') ?? '{}').data)).toBe(
        before,
    );
});

test('a key file that makes no sense shows the problem, and nothing is written over', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    const before = (await onDisk(page)).data;
    await page.evaluate(() => {
        const local = JSON.parse(localStorage.getItem('maktuba.local') ?? '{}');
        // Not a key: too short.
        localStorage.setItem('maktuba.local', JSON.stringify({...local, secret: 'AAAA'}));
    });
    await openApp(page);
    await expect(page.getByTestId('record-problem')).toBeVisible();
    await expect(page.getByTestId('add')).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('maktuba.record') ?? '{}').data)).toBe(
        before,
    );
});

test('a file cut short is not shown as the record, and is not written over', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await write(page, 'Samir', {amount: '7'});
    const cut = await page.evaluate(() => {
        const record = JSON.parse(localStorage.getItem('maktuba.record') ?? '{}');
        const bytes = atob(record.data);
        record.data = btoa(bytes.slice(0, bytes.length - 150));
        localStorage.setItem('maktuba.record', JSON.stringify(record));
        return record.data as string;
    });
    await openApp(page);
    await expect(page.getByTestId('record-problem')).toBeVisible();
    await expect(page.getByTestId('open')).toHaveCount(0);
    await expect(page.getByTestId('add')).toHaveCount(0);
    expect((await onDisk(page)).data).toBe(cut);
});

test('one damaged change is carried along, untouched, when the record is written again', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await write(page, 'Samir', {amount: '7'});
    // One bit of the last change, Samir's entry.
    await page.evaluate(() => {
        const record = JSON.parse(localStorage.getItem('maktuba.record') ?? '{}');
        const bytes = [...atob(record.data)];
        // Inside what is encrypted, before its last 16 bytes: those also tie the seal to this change.
        const at = bytes.length - 28 - 16 - 4;
        bytes[at] = String.fromCharCode((bytes[at] as string).charCodeAt(0) ^ 1);
        record.data = btoa(bytes.join(''));
        localStorage.setItem('maktuba.record', JSON.stringify(record));
    });
    await openApp(page);
    await expect(page.getByTestId('open')).toHaveText([/Karim/]);
    expect(await read(page, 'record-unread')).toBe(
        '1 change could not be read. The rest is shown. Nothing was deleted.',
    );
    const hurt = await onDisk(page);
    if (typeof hurt.found === 'string') throw new Error(hurt.found);
    expect([hurt.found.unread, hurt.found.whole]).toEqual([1, true]);

    await write(page, 'Karim', {amount: '1'});
    const {found} = await onDisk(page);
    if (typeof found === 'string') throw new Error(found);
    expect([found.blocks.length, found.unread, found.whole]).toEqual([5, 1, true]);
    expect(
        Buffer.from(found.blocks[3] as Uint8Array).equals(Buffer.from(hurt.found.blocks[3] as Uint8Array)),
    ).toBe(true);
});

/** Changes one byte of the record file on the fake disk: `at` counts from the start, or from the end when negative. */
const hurtFile = (page: Page, at: number, to?: number) =>
    page.evaluate(
        ([at, to]) => {
            const record = JSON.parse(localStorage.getItem('maktuba.record') ?? '{}');
            const bytes = [...atob(record.data)];
            const i = (at as number) < 0 ? bytes.length + (at as number) : (at as number);
            const now = (bytes[i] as string).charCodeAt(0);
            bytes[i] = String.fromCharCode(to ?? now ^ 1);
            record.data = btoa(bytes.join(''));
            localStorage.setItem('maktuba.record', JSON.stringify(record));
        },
        [at, to],
    );

test('a record written by a newer version says so, and is left alone', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await hurtFile(page, 5, 2); // the format number
    const before = await page.evaluate(() => localStorage.getItem('maktuba.record'));
    await openApp(page);
    await expect(page.getByTestId('record-problem')).toHaveText(
        'This record was written by a newer version of Maktuba. Update the app to open it.',
    );
    await expect(page.getByTestId('add')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('maktuba.record'))).toBe(before);
});

test('in Arabic, as approved @rtl-only', async ({page}) => {
    await openApp(page);
    await write(page, 'Karim', {amount: '5'});
    await write(page, 'Samir', {amount: '7'});
    await hurtFile(page, -48);
    await openApp(page);
    expect(await read(page, 'record-unread')).toBe('تعذّرت قراءة تغيير واحد. الباقي معروض، ولم يُحذف شيء.');
    await hurtFile(page, 5, 2);
    await openApp(page);
    await expect(page.getByTestId('record-problem')).toHaveText(
        'هذا السجلّ مكتوب بإصدار أحدث من «مكتوبة». يلزم تحديث التطبيق لفتحه.',
    );
    await hurtFile(page, 0);
    await openApp(page);
    await expect(page.getByTestId('record-problem')).toHaveText(
        'تعذّرت قراءة السجلّ على هذا الهاتف. لم يُغيَّر شيء ولم يُحذف شيء.',
    );
});

for (const theme of ['light', 'dark'] as const) {
    test(`no accessibility problems when the record is damaged, ${theme} theme @rtl`, async ({page}) => {
        await openApp(page);
        await write(page, 'Karim', {amount: '5'});
        await write(page, 'Samir', {amount: '7'});
        await hurtFile(page, -48);
        await openApp(page);
        await setTheme(page, theme);
        await expect(page.getByTestId('record-unread')).toBeVisible();
        await expectAccessible(page);
        await hurtFile(page, 0);
        await openApp(page);
        await setTheme(page, theme);
        await expect(page.getByTestId('record-problem')).toBeVisible();
        await expectAccessible(page);
    });
}
