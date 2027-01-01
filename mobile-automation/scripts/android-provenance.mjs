import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import path from 'node:path';

const lock = JSON.parse(
  readFileSync(new URL('../buggybooks-android.lock.json', import.meta.url), 'utf8')
);

export async function hashApk(apk) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(apk)) hash.update(chunk);
  return hash.digest('hex');
}

export function assertApkProvenance({ revision, checksum, filename, digest, bundle }) {
  assert.equal(revision?.trim(), lock.commit, 'APK source-revision.txt must match the source pin');
  assert.match(digest, /^[a-f0-9]{64}$/, 'Invalid computed APK digest');
  assert.equal(
    checksum?.trim(),
    `${digest}  ${filename}`,
    'APK SHA-256 sidecar is missing or does not match'
  );
  // Hermes retains ASCII URL literals in the compiled JS string table. Reject a
  // missing bundled CI endpoint and known shared-staging endpoints. This is a
  // check of the intended artifact, not a general network sandbox or signature.
  assert(
    bundle?.includes(Buffer.from('http://localhost:4000')),
    'APK JavaScript does not contain the bundled CI loopback endpoint'
  );
  for (const staging of ['buggy-books.onrender.com', 'buggy-books-fe.onrender.com']) {
    assert(
      !bundle.includes(Buffer.from(staging)),
      'APK JavaScript includes a shared staging hostname'
    );
  }
}

export async function verifyApkProvenance(apk) {
  const revision = readFileSync(path.join(path.dirname(apk), 'source-revision.txt'), 'utf8');
  const checksum = readFileSync(`${apk}.sha256`, 'utf8');
  const digest = await hashApk(apk);
  const bundle = execFileSync('unzip', ['-p', apk, 'assets/index.android.bundle'], {
    maxBuffer: 64 * 1024 * 1024
  });
  assertApkProvenance({ revision, checksum, filename: path.basename(apk), digest, bundle });
  return digest;
}
