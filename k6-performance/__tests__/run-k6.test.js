const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { describe, it } = require('node:test');
const { buildK6Env, curlCommand, tarExtractArgs } = require('../scripts/run-k6.js');

describe('run-k6 dashboard export env', () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'k6-env-'));

  it('exports a per-scenario dashboard with the server off', () => {
    const env = buildK6Env(['run', 'scenarios/smoke-load.js'], {}, baseDir);
    assert.strictEqual(env.K6_WEB_DASHBOARD, 'true');
    assert.strictEqual(env.K6_WEB_DASHBOARD_PORT, '-1');
    assert.strictEqual(env.K6_WEB_DASHBOARD_PERIOD, '2s');
    assert.strictEqual(
      env.K6_WEB_DASHBOARD_EXPORT,
      path.join(baseDir, 'reports', 'k6-dashboard-smoke-load.html')
    );
    assert.ok(fs.existsSync(path.join(baseDir, 'reports')));
  });

  it('keeps an export path or port the caller already set', () => {
    const env = buildK6Env(
      ['run', 'scenarios/soak-load.js'],
      { K6_WEB_DASHBOARD_EXPORT: 'custom/soak.html', K6_WEB_DASHBOARD_PORT: '5665' },
      baseDir
    );
    assert.strictEqual(env.K6_WEB_DASHBOARD_EXPORT, 'custom/soak.html');
    assert.strictEqual(env.K6_WEB_DASHBOARD_PORT, '5665');
  });

  it('leaves the env alone when opted out or not running a script', () => {
    const off = buildK6Env(
      ['run', 'scenarios/smoke-load.js'],
      { K6_WEB_DASHBOARD: 'false' },
      baseDir
    );
    assert.strictEqual(off.K6_WEB_DASHBOARD_EXPORT, undefined);
    const version = buildK6Env(['version'], {}, baseDir);
    assert.strictEqual(version.K6_WEB_DASHBOARD, undefined);
  });
});

it('curlCommand uses curl.exe only on Windows', () => {
  assert.strictEqual(curlCommand('win32'), 'curl.exe');
  assert.strictEqual(curlCommand('linux'), 'curl');
  assert.strictEqual(curlCommand('darwin'), 'curl');
});

it('tarExtractArgs strips the versioned top folder so k6 lands in bin/', () => {
  assert.deepStrictEqual(tarExtractArgs('/b/k6.zip', '/b'), [
    '-xzf',
    '/b/k6.zip',
    '-C',
    '/b',
    '--strip-components=1'
  ]);
});
