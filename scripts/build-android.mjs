#!/usr/bin/env node
/**
 * build-android.mjs: Android unit tests, then the test app and the release app.
 * Called by `npm run android:build`, after the web build and `cap sync`.
 */
import {spawnSync} from 'node:child_process';
import {ANDROID, androidEnv, ensureGradlewExecutable} from './android-env.mjs';

ensureGradlewExecutable();
// --no-daemon: Gradle must not stay in memory after the build.
const args = ['--no-daemon', '-q', 'testDebugUnitTest', 'assembleDebug', 'assembleRelease'];
const r = spawnSync('./gradlew', args, {stdio: 'inherit', cwd: ANDROID, env: androidEnv()});
if (r.status !== 0) {
    console.error('\n✖ The Android build failed (see above).');
    process.exit(1);
}
console.log('✓ Android unit tests passed. Apps are in android/app/build/outputs/apk/.');
