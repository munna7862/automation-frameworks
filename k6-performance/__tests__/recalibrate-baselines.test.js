const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { resolveBaselinesDir } = require('../scripts/recalibrate-baselines.js');

test('resolveBaselinesDir finds k6-performance/baselines from scripts/', () => {
  const dir = resolveBaselinesDir(path.resolve(__dirname, '..', 'scripts'));
  assert.strictEqual(dir, path.resolve(__dirname, '..', 'baselines'));
  assert.ok(fs.existsSync(path.join(dir, 'baseline-smoke.json')));
});

test('resolveBaselinesDir prefers a baselines folder next to the script', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'k6-baselines-'));
  fs.mkdirSync(path.join(tmp, 'baselines'));
  assert.strictEqual(resolveBaselinesDir(tmp), path.join(tmp, 'baselines'));
  fs.rmSync(tmp, { recursive: true, force: true });
});
