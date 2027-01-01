import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { verifyApkProvenance } from './android-provenance.mjs';

const lock = JSON.parse(
  readFileSync(new URL('../buggybooks-android.lock.json', import.meta.url), 'utf8')
);
const serial = process.env.ANDROID_SERIAL;
assert.match(serial ?? '', /^emulator-\d+$/);
const digest = await verifyApkProvenance(process.env.BUGGYBOOKS_APK_PATH);
const adb = (args) => execFileSync('adb', ['-s', serial, ...args], { encoding: 'utf8' }).trim();
// The x86_64 release build is a single APK. Reject split or unexpected paths.
// Validate shell-safe path syntax before passing it to adb shell.
const packages = adb(['shell', 'pm', 'path', lock.appId]).split(/\r?\n/);
assert.equal(packages.length, 1, 'Expected exactly one installed APK');
const file = /^package:(\/data\/app\/[A-Za-z0-9._=~/\-]+\/base\.apk)$/.exec(packages[0])?.[1];
assert(file, 'Installed APK path was not a valid single base APK');
assert.equal(
  adb(['shell', 'sha256sum', file]).split(/\s+/)[0],
  digest,
  'Installed Android APK does not match the verified build artifact'
);
console.log('Installed Android APK SHA-256 matches the pinned test artifact.');
