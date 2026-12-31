import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertApkProvenance } from './android-provenance.mjs';

const lock = JSON.parse(
  readFileSync(new URL('../buggybooks-android.lock.json', import.meta.url), 'utf8')
);
const digest = 'a'.repeat(64);
const fixture = () => ({
  revision: lock.commit + '\n',
  checksum: `${digest}  app-release.apk\n`,
  filename: 'app-release.apk',
  digest,
  bundle: Buffer.from('bytecode strings: http://localhost:4000')
});

test('accepts matching source, checksum, name and loopback endpoint', () => {
  assert.doesNotThrow(() => assertApkProvenance(fixture()));
});
test('rejects missing or wrong source pin', () => {
  assert.throws(() => assertApkProvenance({ ...fixture(), revision: undefined }));
  assert.throws(() => assertApkProvenance({ ...fixture(), revision: 'b'.repeat(40) }));
});
test('rejects missing or mismatched checksum and renamed APK', () => {
  assert.throws(() => assertApkProvenance({ ...fixture(), checksum: undefined }));
  assert.throws(() => assertApkProvenance({ ...fixture(), digest: 'b'.repeat(64) }));
  assert.throws(() => assertApkProvenance({ ...fixture(), filename: 'different.apk' }));
});
test('rejects missing bundled loopback URL and known staging hostnames even when loopback is present', () => {
  assert.throws(() =>
    assertApkProvenance({ ...fixture(), bundle: Buffer.from('unrelated bytecode') })
  );
  for (const staging of ['buggy-books.onrender.com', 'buggy-books-fe.onrender.com']) {
    assert.throws(() =>
      assertApkProvenance({
        ...fixture(),
        bundle: Buffer.from(`http://localhost:4000 https://${staging}`)
      })
    );
  }
});
