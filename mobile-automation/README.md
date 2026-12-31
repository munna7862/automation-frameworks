# Native Android Appium baseline

The focused baseline executes the actual React Native/Expo BuggyBooks Android app with Appium 3 and UiAutomator2. It is not Selenium, a mobile browser emulation, a mocked app, or a replacement for BuggyBooks's own Appium and Maestro proving ground.

## Scope and reproducibility

- `buggybooks-android.lock.json` binds the APK source, public synthetic test user, seeded book, native `testID` values and same-revision backend image. The source-contract check compares the lock's values against the exact BuggyBooks checkout.
- Source: [BuggyBooks 2783a6c](https://github.com/munna7862/buggy-books/commit/2783a6c304f4d898daa227c5cc08441a7a7656ac), whose own [Mobile CI](https://github.com/munna7862/buggy-books/actions/runs/52916852104) passed. The existing [container image build](https://github.com/munna7862/buggy-books/actions/runs/52916852154) recorded the OCI digest and revision in the lock.
- The workflow checks out the exact source commit, installs from its lockfile with Node 22 and builds a test-only x86_64 release APK using Java 17, Expo prebuild and Gradle. The bundled API is `http://localhost:4000`, not a shared staging URL. The APK checksum and source revision travel with the artifact from the same workflow.
- The test job uses Node 24 (framework `.nvmrc`) and the workspace lockfile Appium 3/UiAutomator2 driver. It pulls the existing digest (no publication), verifies the image revision and starts a fresh no-volume backend container with a synthetic CI-only JWT key. Its sole host binding is `127.0.0.1:4000`. Appium and the API stay loopback-bound on the host.
- A Pixel 6 Android API 34 x86_64 emulator routes its local port 4000 to that backend with `adb reverse`. The test preflight verifies the source-revision and checksum sidecars, checks that the compiled JS contains the intended localhost endpoint and no known shared staging hostname, rejects any existing BuggyBooks installation, then checks package ID, architecture, emulator SDK, reverse tunnel and container isolation. WDIO requests fresh installation and compares the installed base APK SHA-256 with the artifact before the first test. The bundle string check and local checksum are safeguards for accidental mismatch, not a general network sandbox or cryptographic source attestation. No staging credentials or services are used.
- The test runner resets only the app data between cases. The three current-contract cases are invalid-credential refusal, successful sign-in and seeded search/detail, and session restoration plus signed-out UI persistence across explicit process relaunch (with verified stopped/foreground states and a successful fresh login afterward). It does not inspect secure storage or claim token deletion. Result validation requires exactly three distinct passed IDs and rejects empty, skipped, duplicate or unexpected results.

The workflow runs on relevant PRs, relevant main pushes and manual dispatch. It uploads the APK and results/diagnostics as short-lived Actions artifacts. It does not deploy mobile reports, run the old nightly schedule, install on a physical device or claim iOS coverage. The old `src/specs` and configs are quarantined research material; default Android commands select only `src/baseline/android-baseline.spec.ts`. The iOS command fails explicitly. Cart, payment, obfuscation, offline and orientation cases still require separate current-contract porting and hosted verification.

## Local reproduction (from an isolated local test checkout)

Prerequisites: Node 22 for the BuggyBooks build, Node 24 for this framework, Java 17, Docker, `unzip`, Android SDK platform/build-tools, `adb` and a fresh API 34 x86_64 emulator. Do not use a physical phone, existing personal install, shared database, or staging server. The CI artifact and source-check method in [.github/workflows/mobile-ci.yml](../.github/workflows/mobile-ci.yml) are authoritative.

Build and verify the source (the following examples use Bash):

```bash
# From the AutomationFrameworks root
sha=$(node -p "require('./mobile-automation/buggybooks-android.lock.json').commit")
git clone https://github.com/munna7862/buggy-books.git ../buggybooks-mobile-test
git -C ../buggybooks-mobile-test checkout --detach "$sha"
node --experimental-strip-types mobile-automation/scripts/check-android-contract.mjs ../buggybooks-mobile-test
# Switch to Node 22 in your usual version manager.
cd ../buggybooks-mobile-test
npm ci
cd mobile
npm run prebuild:android
cd android
EXPO_PUBLIC_API_URL=http://localhost:4000 ./gradlew :app:assembleRelease -PreactNativeArchitectures=x86_64 --no-daemon
cd app/build/outputs/apk/release
sha256sum app-release.apk > app-release.apk.sha256
git rev-parse HEAD > source-revision.txt
```

Keep the APK with both sidecars. Alternatively download the matching APK and its sidecars from a successful CI build of this baseline. Return to the AutomationFrameworks root, select Node 24 and set up a new disposable container/emulator:

```bash
npm ci
image=$(node -p "require('./mobile-automation/buggybooks-android.lock.json').backendImage")
sha=$(node -p "require('./mobile-automation/buggybooks-android.lock.json').commit")
docker pull "$image"
test "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")" = "$sha"
docker run -d --name buggybooks-android-backend -p 127.0.0.1:4000:4000 \
  -e NODE_ENV=production -e PORT=4000 -e JWT_SECRET=ci-test-secret-only-not-for-production "$image"
curl --fail --retry 30 --retry-all-errors --retry-delay 2 --retry-max-time 60 --max-time 5 http://127.0.0.1:4000/api/health
# Start a fresh API 34 x86_64 emulator with no BuggyBooks install first; adb devices must show it.
export ANDROID_SERIAL=$(adb get-serialno)
export API_BASE_URL=http://127.0.0.1:4000
export BUGGYBOOKS_APK_PATH="$(cd ../buggybooks-mobile-test/mobile/android/app/build/outputs/apk/release && pwd)/app-release.apk"
adb -s "$ANDROID_SERIAL" reverse tcp:4000 tcp:4000
npm run test:mobile:smoke
# Cleanup only your own disposable test container and emulator reverse mapping:
adb -s "$ANDROID_SERIAL" reverse --remove tcp:4000
docker rm -f buggybooks-android-backend
```

On Windows set the same variables using `$env:ANDROID_SERIAL`, `$env:API_BASE_URL` and `$env:BUGGYBOOKS_APK_PATH` (absolute path), and run the same npm command. If rerunning locally, use a fresh disposable emulator again rather than clearing an existing installation. Both local runner scripts delegate to the guarded smoke command without contacting staging. Results are regenerated in `allure-results/android-baseline/`; any failure in preflight, test execution or exact-result validation is a failing command.

The local cloud machine does not provide an Android emulator/KVM; a passing static check or the existing BuggyBooks Mobile CI is not evidence that this new framework suite works. Trust the new workflow's exact-head run and its results artifact for emulator execution.
