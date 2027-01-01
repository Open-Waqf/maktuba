#!/usr/bin/env node
/**
 * play-screenshots.mjs: the Google Play pictures, in every language, from the real app.
 *
 *   npm run build && npm run play:screenshots -- <folder>
 *
 * The folder must be outside the repo: the pictures are not committed.
 *
 * Writes, for each language (en, ar):
 *   screenshots/<lang>-1-home.png ... <lang>-6-page.png   phone screenshots, 1080 x 2160
 *   feature-graphic-<lang>.png                            the store banner, 1024 x 500
 * and once:
 *   icon-512.png                                          the store icon, 512 x 512
 *
 * The screenshots are the production build (dist/) opened in Chromium at a phone size
 * (360 x 720 CSS pixels, drawn at 3x), with invented entries typed in by this script, the
 * way a person does. Nothing is faked: what the picture shows is what the app does. Arabic
 * is taken right to left. The clock is set to one day, so the pictures do not change.
 */
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!process.argv[2]) {
    console.error('Usage: npm run play:screenshots -- <folder>   (a folder outside the repo)');
    process.exit(1);
}
const OUT = path.resolve(process.argv[2]);
if (OUT === ROOT || OUT.startsWith(ROOT + path.sep)) {
    console.error(`✖ ${OUT} is inside the repo. Pick a folder outside it: the pictures are not committed.`);
    process.exit(1);
}
const PORT = 5188;
const LANGS = ['en', 'ar'];
const PHONE = {width: 360, height: 720, scale: 3}; // 1080 x 2160, the Play Store's favourite
const BANNER = {width: 1024, height: 500};
const ICON = 512;
const INK = '#1F4B7A';
const TODAY = new Date('2027-01-01T10:00:00');

// What is typed in each picture. Invented people, the same story in both languages.
const SAMPLES = {
    en: {
        app: 'Maktuba',
        karim: 'Karim',
        samir: 'Samir',
        youssef: 'Youssef',
        nadia: 'Nadia',
        car: 'car repair',
        agreed: 'Pays back 400 each month.',
        owner: 'Ahmed El Idrissi',
        family: [
            ['call', 'Youssef', 'My brother', '+212 6 12 34 56 78'],
            ['papers', 'Deed of the house', 'Grey folder, bedroom cupboard'],
            ['money', 'Bank account', 'Bank Al Amal. Account ending 4821.'],
            ['dues', 'Fasting', '12 days of Ramadan'],
        ],
        tagline: 'Debts and amanahs, written down.',
        sub: 'Private. Offline. No account, no ads.',
    },
    ar: {
        app: 'مكتوبة',
        karim: 'كريم',
        samir: 'سمير',
        youssef: 'يوسف',
        nadia: 'نادية',
        car: 'إصلاح السيارة',
        agreed: 'يسدّد 400 كل شهر.',
        owner: 'أحمد الإدريسي',
        family: [
            ['call', 'يوسف', 'أخي', '+212 6 12 34 56 78'],
            ['papers', 'عقد البيت', 'الملف الرمادي في خزانة غرفة النوم'],
            ['money', 'الحساب البنكي', 'بنك الأمل. الحساب المنتهي بـ 4821.'],
            ['dues', 'صيام', '12 يومًا من رمضان'],
        ],
        tagline: 'الديون والأمانات، مكتوبة.',
        sub: 'يحفظ خصوصيتك. بلا إنترنت. بلا حساب ولا إعلانات.',
    },
};

function fail(msg) {
    console.error(`\n✖ ${msg}`);
    process.exit(1);
}

/** The production build served by vite preview, like the tests. */
async function startServer() {
    if (!fs.existsSync(path.join(ROOT, 'dist/index.html'))) fail('No build. Run `npm run build` first.');
    // Node runs vite itself (not through npx), so server.kill() stops the server: killing npx
    // left vite running in the background.
    const vite = path.join(ROOT, 'node_modules/vite/bin/vite.js');
    const server = spawn(process.execPath, [vite, 'preview', '--port', String(PORT), '--strictPort'], {
        cwd: ROOT,
        stdio: 'ignore',
    });
    const url = `http://localhost:${PORT}/`;
    for (let i = 0; i < 100; i++) {
        try {
            if ((await fetch(url)).ok) return {server, url};
        } catch {
            await new Promise((r) => setTimeout(r, 100));
        }
    }
    server.kill();
    fail(`vite preview did not start on port ${PORT}.`);
}

/** PNG width and height from the file header. */
function pngSize(file) {
    const b = fs.readFileSync(file);
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

function checkSize(file, width, height) {
    const [w, h] = pngSize(file);
    if (w !== width || h !== height) fail(`${file} is ${w} x ${h}, Play wants ${width} x ${height}.`);
}

async function openApp(browser, url, lang) {
    const context = await browser.newContext({
        viewport: {width: PHONE.width, height: PHONE.height},
        deviceScaleFactor: PHONE.scale,
        isMobile: true,
        hasTouch: true,
        locale: lang,
        acceptDownloads: false,
    });
    await context.addInitScript(
        ({lang}) => {
            localStorage.setItem('maktuba.locale', lang);
            localStorage.setItem('maktuba.theme', 'light');
        },
        {lang},
    );
    const page = await context.newPage();
    await page.clock.setFixedTime(TODAY);
    await page.goto(url);
    await page.getByTestId('app').waitFor();
    return page;
}

async function shot(page, lang, n, name) {
    const dir = path.join(OUT, 'screenshots');
    fs.mkdirSync(dir, {recursive: true});
    const file = path.join(dir, `${lang}-${n}-${name}.png`);
    // Fonts settle in a frame or two.
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    await page.screenshot({path: file});
    checkSize(file, PHONE.width * PHONE.scale, PHONE.height * PHONE.scale);
}

/** Writes an entry from the home screen, the way a person does. */
async function write(page, name, e) {
    await page.getByTestId('add').click();
    await page.getByTestId('who-search').fill(name);
    const known = page.getByTestId('person').filter({hasText: name});
    if (await known.count()) await known.first().click();
    else await page.getByTestId('person-new').click();
    if (e.way) await page.getByTestId(`way-${e.way}`).check();
    if (e.kind) await page.getByTestId(`kind-${e.kind}`).check();
    await page.getByTestId('currency').click();
    await page.getByTestId(`currency-${e.currency}`).click();
    await page.getByTestId('amount').fill(e.amount);
    if (e.note || e.date) {
        await page.getByTestId('more').click();
        if (e.note) await page.getByTestId('note').fill(e.note);
        if (e.date) await page.getByTestId('date').fill(e.date);
    }
    await page.getByTestId('save').click();
    await page.getByTestId('saved').waitFor();
}

const openPerson = (page, name) => page.getByTestId('open').filter({hasText: name}).first().click();

async function screenshots(browser, url, lang) {
    const s = SAMPLES[lang];
    const page = await openApp(browser, url, lang);

    await write(page, s.karim, {amount: '1200', currency: 'MAD', note: s.car, date: '2026-12-01'});
    await write(page, s.karim, {way: 'received', amount: '400', currency: 'MAD'});
    await write(page, s.samir, {amount: '2000', currency: 'MAD', date: '2026-11-14'});
    await write(page, s.youssef, {way: 'received', amount: '300', currency: 'EUR', date: '2026-12-20'});
    await write(page, s.nadia, {way: 'received', kind: 'amanah', amount: '500', currency: 'EUR'});
    // The owner checks the key, as the app asks: read on the screen, then typed.
    await page.getByTestId('check-key').click();
    const digits = (await page.getByTestId('key-digits').first().innerText()).replace(/\D/g, '');
    await page.getByTestId('key-type').click();
    await page.getByTestId('key-typed').fill(digits);
    await page.getByTestId('key-check').click();
    await page.getByTestId('key-checked').waitFor();
    // The line "saved" goes away with the next screen.
    await page.reload();
    await page.getByTestId('add').waitFor();
    await shot(page, lang, 1, 'home');

    // 2. A new entry, before it is saved.
    await page.getByTestId('add').click();
    await page.getByTestId('who-search').fill(s.karim);
    await page.getByTestId('person').filter({hasText: s.karim}).first().click();
    await page.getByTestId('way-received').check();
    await page.getByTestId('amount').fill('400');
    await page.getByTestId('amount').blur();
    await shot(page, lang, 2, 'entry');
    await page.getByTestId('entry-close').click();
    await page.getByTestId('discard').click();

    // 3. One person, with what was agreed.
    await openPerson(page, s.karim);
    await page.getByTestId('agreed').click();
    await page.getByTestId('text').fill(s.agreed);
    await page.getByTestId('by').fill('2027-03-31');
    await page.getByTestId('form-save').click();
    await page.getByTestId('agreed').waitFor();
    await shot(page, lang, 3, 'person');

    // 4. The text to send to that person.
    await page.getByTestId('open-statement').click();
    await page.getByTestId('statement').waitFor();
    await shot(page, lang, 4, 'statement');
    await page.getByTestId('statement-back').click();
    await page.getByTestId('person-back').click();

    // 5. What the family must find.
    await page.getByTestId('tab-family').click();
    for (const [part, title, text, phone] of s.family) {
        await page.getByTestId(`add-${part}`).click();
        await page.getByTestId('title').fill(title);
        await page.getByTestId('text').fill(text);
        if (phone) await page.getByTestId('phone').fill(phone);
        await page.getByTestId('note-save').click();
        await page.getByTestId('tab-family').waitFor();
    }
    await page.reload();
    await page.getByTestId('tab-family').click();
    await page.getByTestId('part-call').waitFor();
    await shot(page, lang, 5, 'family');

    // 6. The page to print and sign.
    await page.getByTestId('tab-debts').click();
    await page.getByTestId('open-export').click();
    await page.getByTestId('owner').fill(s.owner);
    await page.getByTestId('owner').blur();
    await shot(page, lang, 6, 'page');
    await page.context().close();
}

/** The drawing of the icon (android/app/src/main/res/drawable/ic_ledger.xml) as SVG paths. */
function mark() {
    const xml = fs.readFileSync(path.join(ROOT, 'android/app/src/main/res/drawable/ic_ledger.xml'), 'utf8');
    const paths = [...xml.matchAll(/<path\b([^>]*)\/>/g)].map(([, attrs]) => {
        const get = (name) => attrs.match(new RegExp(`android:${name}="([^"]*)"`))?.[1];
        const colour = (value) => (value === '@color/ink' ? INK : value);
        const fill = get('fillColor');
        const stroke = get('strokeColor');
        return `<path d="${get('pathData')}" fill="${fill ? colour(fill) : 'none'}"${
            stroke
                ? ` stroke="${colour(stroke)}" stroke-width="${get('strokeWidth')}" stroke-linecap="${get('strokeLineCap') || 'butt'}"`
                : ''
        }/>`;
    });
    if (paths.length < 3) fail('The icon drawing was not read from ic_ledger.xml.');
    return paths.join('');
}

async function picture(browser, html, size, file) {
    const page = await browser.newPage({viewport: size, deviceScaleFactor: 1});
    await page.setContent(html);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({path: file});
    await page.close();
    checkSize(file, size.width, size.height);
}

async function featureGraphic(browser, lang) {
    const s = SAMPLES[lang];
    const rtl = lang === 'ar';
    const html = `<!doctype html><html lang="${lang}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
    <style>
        html, body { margin: 0; width: ${BANNER.width}px; height: ${BANNER.height}px; overflow: hidden; }
        body { background: ${INK}; color: #ffffff; font-family: system-ui, -apple-system, "Segoe UI", Roboto,
               "Noto Sans Arabic", sans-serif; display: flex; align-items: center; gap: 40px; padding: 0 72px;
               box-sizing: border-box; }
        svg { width: 280px; height: 280px; flex: none; }
        h1 { font-size: ${rtl ? 96 : 92}px; line-height: 1.1; margin: 0 0 14px; font-weight: 700; }
        p { font-size: ${rtl ? 38 : 33}px; line-height: 1.3; margin: 0; white-space: nowrap; }
        p + p { font-size: ${rtl ? 27 : 24}px; opacity: 0.85; margin-top: 10px; }
    </style></head><body>
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="24 28 60 52">${mark()}</svg>
        <div><h1>${s.app}</h1><p>${s.tagline}</p><p>${s.sub}</p></div>
    </body></html>`;
    await picture(browser, html, BANNER, path.join(OUT, `feature-graphic-${lang}.png`));
}

/** The launcher icon as Play wants it: a full square, which Play rounds itself. */
async function storeIcon(browser) {
    const html = `<!doctype html><html><head><meta charset="utf-8">
    <style>html, body { margin: 0; background: ${INK}; } svg { display: block; width: ${ICON}px; height: ${ICON}px; }</style>
    </head><body><svg xmlns="http://www.w3.org/2000/svg" viewBox="18 18 72 72">${mark()}</svg></body></html>`;
    await picture(browser, html, {width: ICON, height: ICON}, path.join(OUT, 'icon-512.png'));
}

async function main() {
    process.env.PLAYWRIGHT_HOST_PLATFORM_OVERRIDE ??= 'ubuntu24.04-x64';
    fs.mkdirSync(OUT, {recursive: true});
    const {server, url} = await startServer();
    const browser = await chromium.launch();
    try {
        for (const lang of LANGS) {
            process.stdout.write(`▶ ${lang} `);
            await screenshots(browser, url, lang);
            await featureGraphic(browser, lang);
            console.log('✓');
        }
        await storeIcon(browser);
    } finally {
        await browser.close();
        server.kill();
    }
    console.log(
        `\n✓ ${LANGS.length * 6} screenshots (1080 x 2160), ${LANGS.length} banners (1024 x 500) and the icon (512 x 512) in ${OUT}`,
    );
}

main().catch((e) => fail(e?.stack || String(e)));
