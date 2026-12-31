import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { verifyApkProvenance } from './android-provenance.mjs';

const lock = JSON.parse(
  readFileSync(new URL('../buggybooks-android.lock.json', import.meta.url), 'utf8')
);
const apk = process.env.BUGGYBOOKS_APK_PATH;
const serial = process.env.ANDROID_SERIAL;
assert(
  apk && path.isAbsolute(apk) && apk.endsWith('.apk') && existsSync(apk) && statSync(apk).isFile(),
  'Set BUGGYBOOKS_APK_PATH to the absolute path of the pinned test APK'
);
assert.match(serial ?? '', /^emulator-\d+$/, 'Set ANDROID_SERIAL to the Android emulator serial');
assert.equal(
  process.env.API_BASE_URL,
  'http://127.0.0.1:4000',
  'Only the disposable loopback backend is supported'
);

await verifyApkProvenance(apk);

const command = (tool, args) => execFileSync(tool, args, { encoding: 'utf8' }).trim();
const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
assert(sdk, 'Android SDK location is required');
const toolName = process.platform === 'win32' ? 'aapt.exe' : 'aapt';
const buildTools = path.join(sdk, 'build-tools');
const aapt = readdirSync(buildTools)
  .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
  .map((version) => path.join(buildTools, version, toolName))
  .find(existsSync);
assert(aapt, 'Android SDK build-tools aapt is required');
const badging = command(aapt, ['dump', 'badging', apk]);
assert.equal(
  /^package: name='([^']+)'/m.exec(badging)?.[1],
  lock.appId,
  'APK application ID must match the source contract'
);
assert(/^native-code:.*'x86_64'/m.test(badging), 'APK must contain x86_64 native code');

const adb = (args) => command('adb', ['-s', serial, ...args]);
assert.equal(adb(['get-state']), 'device');
assert.equal(
  adb(['shell', 'getprop', 'ro.kernel.qemu']),
  '1',
  'Physical Android devices are outside this baseline'
);
assert.equal(adb(['shell', 'getprop', 'ro.build.version.sdk']), '34', 'This baseline uses API 34');
// Never clear data on an already-installed app. Start a disposable emulator
// with no BuggyBooks install; subsequent WDIO setup must install the checked APK.
const installed = spawnSync('adb', ['-s', serial, 'shell', 'pm', 'list', 'packages', lock.appId], {
  encoding: 'utf8'
});
assert.equal(installed.status, 0, 'Could not inspect installed Android packages');
assert(
  !(installed.stdout ?? '').split(/\r?\n/).includes(`package:${lock.appId}`),
  'BuggyBooks is already installed: use a fresh disposable emulator'
);

assert.match(
  adb(['reverse', '--list']),
  /(?:^|\n)\S+\s+tcp:4000\s+tcp:4000(?:\s|$)/,
  'adb reverse tcp:4000 tcp:4000 is required'
);

const inspect = (format) =>
  command('docker', [
    'inspect',
    '--type=container',
    '--format',
    format,
    'buggybooks-android-backend'
  ]);
assert.equal(inspect('{{.State.Running}}'), 'true', 'Disposable backend must be running');
assert.equal(
  inspect('{{.Config.Image}}'),
  lock.backendImage,
  'Backend image must match the immutable pin'
);
assert.equal(
  inspect('{{index .Config.Labels "org.opencontainers.image.revision"}}'),
  lock.commit,
  'Backend source revision must match the APK source'
);
assert.deepEqual(
  JSON.parse(inspect('{{json .Mounts}}')),
  [],
  'Disposable backend must not mount persistent data'
);
assert.deepEqual(
  JSON.parse(inspect('{{json .NetworkSettings.Ports}}'))['4000/tcp'],
  [{ HostIp: '127.0.0.1', HostPort: '4000' }],
  'Backend must be published only to loopback'
);

const health = await fetch('http://127.0.0.1:4000/api/health', {
  redirect: 'error',
  signal: AbortSignal.timeout(10000)
});
assert(health.ok, 'Pinned disposable backend health check failed');
console.log('Verified APK provenance, fresh emulator, pinned backend and adb tunnel.');
