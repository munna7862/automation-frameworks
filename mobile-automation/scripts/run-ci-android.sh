#!/usr/bin/env bash
# Run within the API 34 CI emulator. One script preserves environment exports
# even if an emulator-runner action executes YAML script lines in separate shells.
set -euo pipefail
export ANDROID_SERIAL="$(adb get-serialno)"
export BUGGYBOOKS_APK_PATH="$PWD/apk/app-release.apk"
adb -s "$ANDROID_SERIAL" shell settings put global hide_error_dialogs 1
adb -s "$ANDROID_SERIAL" reverse tcp:4000 tcp:4000
# Appium's app capability installs the verified APK; preflight rejects a wrong
# package before WDIO starts. No need to install twice.
mkdir -p mobile-automation/logs/android-baseline
if npm run test:mobile:smoke; then
  exit 0
fi
adb -s "$ANDROID_SERIAL" logcat -d > mobile-automation/logs/android-baseline/logcat.txt || true
adb -s "$ANDROID_SERIAL" exec-out screencap -p > mobile-automation/logs/android-baseline/final-screen.png || true
exit 1
