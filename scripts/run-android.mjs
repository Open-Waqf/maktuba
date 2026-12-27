#!/usr/bin/env node
/**
 * run-android.mjs: build "Maktuba Dev" and open it on the phone.
 *
 *   npm run android:run
 *
 * The test app has its own id (org.openwaqf.maktuba.dev), name and data, so it never touches
 * the real app. It is installed for the phone's main user only (--user 0): a plain install
 * would also put it in the work or private profiles.
 */
import {spawnSync} from 'node:child_process';
import {ANDROID, androidEnv, ensureGradlewExecutable, ROOT, requireDevice} from './android-env.mjs';

const APP_ID = 'org.openwaqf.maktuba.dev';
const APK = 'android/app/build/outputs/apk/debug/app-debug.apk';
const env = androidEnv();

function run(cmd, args, cwd = ROOT) {
    const r = spawnSync(cmd, args, {stdio: 'inherit', cwd, env});
    if (r.status !== 0) {
        console.error(`\n✖ \`${cmd} ${args.join(' ')}\` failed (see above).`);
        process.exit(1);
    }
}

if (!requireDevice(env)) {
    console.error('✖ No phone is connected.');
    process.exit(1);
}
run('npm', ['run', 'build']);
run('npx', ['cap', 'sync', 'android']);
ensureGradlewExecutable();
run('./gradlew', ['--no-daemon', '-q', 'assembleDebug'], ANDROID);
run('adb', ['install', '--user', '0', '-r', APK]);
run('adb', ['shell', 'am', 'start', '--user', '0', '-n', `${APP_ID}/org.openwaqf.maktuba.MainActivity`]);
console.log('✓ Maktuba Dev is open on the phone.');
