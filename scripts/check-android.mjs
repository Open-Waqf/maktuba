#!/usr/bin/env node
/**
 * check-android.mjs: proves the built app cannot send anything or track anyone.
 *
 *   npm run check:android          (after `npm run android:build`)
 *   node scripts/check-android.mjs path/to/app.apk
 *
 * Checks the release and the test APK (or the one given):
 *   1. permissions: only the fingerprint, and the one AndroidX adds for itself. Never
 *      INTERNET, so the app could not send anything even if a library tried.
 *   2. trackers: no analytics or crash-reporting library inside.
 *   3. Android's own backup may carry the encrypted record folder and nothing else.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {unzipSync} from 'fflate';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'android/app/build/outputs/apk');
const RES = path.join(ROOT, 'android/app/src/main/res/xml');
const APP_ID = 'org.openwaqf.maktuba';

/** The newest release APK (signed or not, so an old file is never checked by mistake). */
const newestRelease = () =>
    ['app-release.apk', 'app-release-unsigned.apk']
        .map((f) => path.join(OUT, 'release', f))
        .filter((f) => fs.existsSync(f))
        .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] ||
    path.join(OUT, 'release/app-release-unsigned.apk');
const APKS = process.argv[2]
    ? [path.resolve(process.argv[2])]
    : [newestRelease(), path.join(OUT, 'debug/app-debug.apk')];

const ALLOWED = [
    // Opening the app with the fingerprint or the phone's PIN. The second is the old name of the
    // first (Android 8). Neither lets the app see a fingerprint.
    /^android\.permission\.USE_BIOMETRIC$/,
    /^android\.permission\.USE_FINGERPRINT$/,
    // AndroidX core adds this one so the app's own broadcast receivers stay private. It gives no
    // access to anything.
    /^org\.openwaqf\.maktuba(\.\w+)?\.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION$/,
];

/** @type {[string, string[]][]} */
const TRACKERS = [
    ['Firebase Analytics', ['com/google/firebase/analytics']],
    ['Firebase Crashlytics', ['com/google/firebase/crashlytics']],
    ['Google Analytics', ['com/google/android/gms/analytics']],
    ['Sentry', ['io/sentry']],
    ['Amplitude', ['com/amplitude']],
    ['Mixpanel', ['com/mixpanel']],
    ['Segment', ['com/segment/analytics']],
    ['AppsFlyer', ['com/appsflyer']],
    ['Bugsnag', ['com/bugsnag']],
    ['Datadog', ['com/datadog']],
    ['PostHog', ['com/posthog']],
    ['Facebook SDK', ['com/facebook/appevents']],
];

function aapt2() {
    const sdk =
        process.env.ANDROID_HOME ||
        process.env.ANDROID_SDK_ROOT ||
        path.join(process.env.HOME || '', 'Android/Sdk');
    const tools = path.join(sdk, 'build-tools');
    if (!fs.existsSync(tools)) return null;
    const versions = fs.readdirSync(tools).sort((a, b) => a.localeCompare(b, undefined, {numeric: true}));
    const bin = path.join(tools, versions.at(-1) ?? '', 'aapt2');
    return fs.existsSync(bin) ? bin : null;
}

const tool = aapt2();
if (!tool) {
    console.error('✖ aapt2 not found (Android SDK build-tools). Set ANDROID_HOME.');
    process.exit(1);
}

function check(apk) {
    const problems = [];
    const r = spawnSync(tool, ['dump', 'permissions', apk], {encoding: 'utf8'});
    if (r.status !== 0) problems.push(`aapt2 failed: ${r.stderr}`);
    for (const [, p] of (r.stdout || '').matchAll(/uses-permission[\w-]*: name='([^']+)'/g)) {
        if (!ALLOWED.some((ok) => ok.test(p))) problems.push(`permission ${p}: not allowed`);
    }
    const pkg = /^package: (\S+)/m.exec(r.stdout || '')?.[1] ?? '';
    if (pkg !== APP_ID && !pkg.startsWith(`${APP_ID}.`))
        problems.push(`package is ${pkg}, expected ${APP_ID}`);

    // The screens are made for a phone held upright: 1 is "portrait" in the built manifest.
    const tree = spawnSync(tool, ['dump', 'xmltree', '--file', 'AndroidManifest.xml', apk], {
        encoding: 'utf8',
    });
    if (!/screenOrientation\([^)]*\)=1\b/.test(tree.stdout || ''))
        problems.push('the app is not held upright');

    const files = unzipSync(new Uint8Array(fs.readFileSync(apk)), {filter: (f) => f.name.endsWith('.dex')});
    if (!Object.keys(files).length) problems.push('no code found inside');
    const dex = Object.values(files)
        .map((b) => Buffer.from(b).toString('latin1'))
        .join('\n');
    // R8 renames most classes, so a tracker's class path is no longer readable in the DEX. R8
    // writes the real names to mapping.txt (with dots): read it too.
    const mapping = path.join(OUT, '../mapping', path.basename(path.dirname(apk)), 'mapping.txt');
    const realNames = fs.existsSync(mapping) ? fs.readFileSync(mapping, 'latin1').replaceAll('.', '/') : '';
    for (const [name, needles] of TRACKERS) {
        if (needles.some((n) => dex.includes(n) || realNames.includes(n)))
            problems.push(`tracker inside: ${name}`);
    }
    return problems;
}

let failed = false;
const report = (what, problems, good) => {
    if (!problems.length) return console.log(`✓ ${what}: ${good}`);
    failed = true;
    console.error(`✖ ${what}:`);
    for (const p of problems) console.error(`   - ${p}`);
};

for (const apk of APKS) {
    const name = path.relative(ROOT, apk);
    if (!fs.existsSync(apk)) report(name, ['not found. Run `npm run android:build` first.'], '');
    else
        report(
            name,
            check(apk),
            'no INTERNET, no permission but the fingerprint, no trackers, upright only.',
        );
}
for (const file of ['backup_rules.xml', 'data_extraction_rules.xml']) {
    const rules = fs.readFileSync(path.join(RES, file), 'utf8').matchAll(/<(include|exclude)\b([^>]*)>/g);
    const wrong = [...rules].filter(
        ([, kind, a]) => kind !== 'include' || !/domain="file" path="record\/"/.test(a),
    );
    const list = wrong.map(([tag]) => `${tag} is not the record folder`);
    report(file, list, "Android's backup takes only the encrypted record.");
}
if (failed) process.exit(1);
