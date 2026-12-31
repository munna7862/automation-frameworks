import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const lock = JSON.parse(
  readFileSync(new URL('../buggybooks-android.lock.json', import.meta.url), 'utf8')
);
const source = process.argv[2];
assert(source, 'Provide the pinned BuggyBooks source checkout');
assert.match(lock.commit, /^[a-f0-9]{40}$/);
assert.match(lock.backendImage, /^ghcr\.io\/munna7862\/buggy-books-backend@sha256:[a-f0-9]{64}$/);
assert.equal(
  execFileSync('git', ['-C', source, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  lock.commit,
  'BuggyBooks checkout must match the source pin'
);
assert.equal(
  execFileSync(
    'git',
    ['-C', source, 'status', '--porcelain', '--', 'shared/contracts', 'mobile/app.config.ts'],
    { encoding: 'utf8' }
  ).trim(),
  '',
  'Contract and app config must be unmodified'
);
const fromSource = (file) =>
  import(pathToFileURL(path.resolve(source, 'shared/contracts', file)).href);
const { MOBILE_APP_ID, MOBILE_TEST_IDS, bookRowTestId } = await fromSource('testIds.ts');
const { SEEDED_USERS, SEEDED_BOOKS } = await fromSource('fixtures.ts');

assert.equal(lock.appId, MOBILE_APP_ID);
assert.deepEqual(lock.user, SEEDED_USERS.testuser);
const book = SEEDED_BOOKS.find(({ id }) => id === lock.book.id);
assert.equal(book?.title, lock.book.title);
assert(lock.book.title.includes(lock.book.query), 'Search query must match seeded title');
assert.equal(lock.testIds.bookRow, bookRowTestId(lock.book.id));

for (const section of ['login', 'catalog', 'bookDetail']) {
  for (const [name, value] of Object.entries(lock.testIds[section])) {
    assert.equal(value, MOBILE_TEST_IDS[section][name], `${section}.${name}`);
  }
}

console.log(`Android source contract matches ${lock.commit} (synthetic fixture and native IDs)`);
