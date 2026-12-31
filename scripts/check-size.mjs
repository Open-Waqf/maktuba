#!/usr/bin/env node
/**
 * check-size.mjs: the app must stay small, so it opens at once on any phone.
 *
 *   npm run check-size      (after `npm run build`)
 *
 * Adds up the JavaScript and CSS in dist/ and fails above the budget. The real size is
 * printed on every run, so growth is seen long before the budget is reached.
 * Raise the budget only on purpose, with the reason in the commit message.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';

// Raised from 250 for stage 2 (what the family must find), agreed by the owner on 31 December 2026.
const BUDGET_KB = 300;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
if (!fs.existsSync(DIST)) {
    console.error('✖ No dist/ folder. Run `npm run build` first.');
    process.exit(1);
}

const files = [];
const walk = (dir) => {
    for (const f of fs.readdirSync(dir)) {
        const p = path.join(dir, f);
        if (fs.statSync(p).isDirectory()) walk(p);
        else if (/\.(js|css)$/.test(f)) files.push(p);
    }
};
walk(DIST);

const sum = (list, fn) => list.reduce((n, p) => n + fn(fs.readFileSync(p)), 0);
const kb = (bytes) => (bytes / 1024).toFixed(1);

const raw = sum(files, (b) => b.length);
const gz = sum(files, (b) => gzipSync(b).length);

const line = `app ${kb(raw)} KB (${kb(gz)} KB gzipped). Budget ${BUDGET_KB} KB.`;
if (raw > BUDGET_KB * 1024) {
    console.error(`✖ Too big: ${line}`);
    for (const p of files.sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)) {
        console.error(`   ${kb(fs.statSync(p).size).padStart(7)} KB  ${path.relative(ROOT, p)}`);
    }
    process.exit(1);
}
console.log(`✓ Size OK: ${line}`);
