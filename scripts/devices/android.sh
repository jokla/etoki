#!/usr/bin/env bash
# The phone check in Chrome on Android: on the one emulator that runs, or on the one phone on the cable (with USB
# debugging on). A phone has to be unlocked.
#   ETOKI_DEVICE_PAGE=out/devices/presentation.html bash scripts/devices/android.sh
set -euo pipefail

adb wait-for-device
adb shell dumpsys package com.android.chrome | grep -m1 versionName || { echo "This Android has no Chrome."; exit 1; }

# A new emulator is busy with updates of its own at first.
if [ -n "${CI:-}" ]; then sleep 60; adb logcat -c || true; fi

if ! ETOKI_DEVICE=android npm run test:devices; then
  # Whether Android closed Chrome, for want of memory for example. An emulator that is gone would be waited for for ever.
  echo "Still there: $(adb devices | sed 1d | tr '\n' ' ')"
  timeout 20 adb logcat -d | grep -iE 'lowmemory|lmkd|am_kill|fatal|crash' | grep -vE 'NamespaceManager|cr_CrashFileManager|crashed service' | tail -60 || true
  exit 1
fi
