#!/usr/bin/env node
/**
 * test-android.mjs: run the Maestro flows on the phone.
 *
 *   npm run test:android                 install Maktuba Dev, then run all flows
 *   npm run test:android -- --no-install run the flows on the Maktuba Dev already installed
 *   npm run test:android -- <flow.yaml>  run one flow instead of all
 *
 * The flows only ever open Maktuba Dev, never the real app.
 * Keep the phone unlocked with the screen on while they run.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {androidEnv, ROOT, requireDevice} from './android-env.mjs';

const APP_ID = 'org.openwaqf.maktuba.dev';
const args = process.argv.slice(2);
const flow = args.find((a) => a.endsWith('.yaml')) || 'maestro/android/suite.yaml';
const env = androidEnv();

function findMaestro() {
    const which = spawnSync('which', ['maestro'], {encoding: 'utf8'});
    if (which.status === 0) return which.stdout.trim();
    const home = path.join(process.env.HOME || '', '.maestro/bin/maestro');
    return fs.existsSync(home) ? home : null;
}

const maestro = findMaestro();
if (!maestro) {
    console.error('✖ Maestro is not installed. It drives the app on the phone for these tests.');
    console.error('  See https://maestro.mobile.dev, then run `npm run test:android` again.');
    process.exit(1);
}
if (!fs.existsSync(path.join(ROOT, flow))) {
    console.error(`✖ Flow not found: ${flow}`);
    process.exit(1);
}
requireDevice(env);

if (!args.includes('--no-install')) {
    const r = spawnSync('node', ['scripts/run-android.mjs'], {stdio: 'inherit', cwd: ROOT, env});
    if (r.status !== 0) process.exit(1);
}
const r = spawnSync(maestro, ['test', '-e', `APP_ID=${APP_ID}`, flow], {stdio: 'inherit', cwd: ROOT, env});
if (r.status !== 0) {
    console.error('\n✖ Some flows failed (see above). Screenshots are in ~/.maestro/tests/.');
    process.exit(1);
}
console.log('\n✓ All flows passed on the phone.');
