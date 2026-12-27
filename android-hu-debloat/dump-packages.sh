#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

command -v adb >/dev/null || { echo "ERROR: adb not on PATH"; exit 1; }
adb get-state >/dev/null 2>&1 || { echo "ERROR: no device"; adb devices; exit 1; }

mkdir -p out
echo "Dumping packages..."
adb shell pm list packages | sed 's/^package://' | sort > out/packages-all.txt
adb shell pm list packages -3 | sed 's/^package://' | sort > out/packages-thirdparty.txt
adb shell pm list packages -s | sed 's/^package://' | sort > out/packages-system.txt
grep -Ei 'bluetooth|btmusic|a2dp|hfp|telecom|dialer|incall|phonebook|contacts|headset' out/packages-all.txt \
  | sort -u > out/packages-bluetooth.txt || true
grep -Ei 'radio|fmradio|\.fm\.' out/packages-all.txt \
  | sort -u > out/packages-radio.txt || true
cat out/packages-bluetooth.txt out/packages-radio.txt 2>/dev/null | sort -u > out/packages-keep-candidates.txt || true

echo "Wrote out/packages-*.txt — policy: KEEP radio + bluetooth only."
echo "Review out/packages-keep-candidates.txt before debloating."
