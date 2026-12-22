/**
 * Sprint 10.3: Allure results in Mocha's parallel mode.
 *
 * allure-mocha hooks Mocha's parallel reporter in each worker by patching
 * `lib/nodejs/reporters/parallel-buffered` of the Mocha copy it resolves itself. In this monorepo
 * that is the root Mocha, while selenium-e2e runs its own newer Mocha, so the patch never reached
 * our workers and they wrote no results. This applies the same patch to the Mocha this workspace
 * actually runs. It is a no-op outside parallel mode.
 */
'use strict';

// The package's main export is the reporter class itself.
const AllureMochaReporter = require('allure-mocha');

function loadParallelBuffered() {
  for (const ext of ['.cjs', '.js']) {
    try {
      return require(require.resolve(`mocha/lib/nodejs/reporters/parallel-buffered${ext}`));
    } catch {
      // try the next extension (Mocha 12 ships .cjs, older versions .js)
    }
  }
  return undefined;
}

const ParallelBuffered = loadParallelBuffered();
if (ParallelBuffered && !ParallelBuffered.prototype.__allurePatched) {
  const originalCreateListeners = ParallelBuffered.prototype.createListeners;
  ParallelBuffered.prototype.createListeners = function (runner) {
    const result = originalCreateListeners.call(this, runner);
    // Mocha 12 hands workers the parent options, parallel flag included; the reporter would then
    // try to set up parallel mode again instead of listening, so drop the flag here.
    new AllureMochaReporter(runner, { ...this.options, parallel: false }, true);
    return result;
  };
  ParallelBuffered.prototype.__allurePatched = true;
}
