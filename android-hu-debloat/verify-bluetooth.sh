#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

command -v adb >/dev/null || { echo "ERROR: adb not on PATH"; exit 1; }
adb get-state >/dev/null 2>&1 || { echo "ERROR: no device"; adb devices; exit 1; }
mkdir -p out

echo "Policy: KEEP Radio + Bluetooth. Everything else is removable."
echo

echo "=== Bluetooth-related packages ==="
adb shell pm list packages | sed 's/^package://' | grep -Ei 'bluetooth|btmusic|a2dp|hfp|telecom|dialer|incall|phonebook|contacts|headset' \
  | tee out/packages-bluetooth.txt || true

echo
echo "=== Radio / FM packages ==="
adb shell pm list packages | sed 's/^package://' | grep -Ei 'radio|fmradio|\.fm\.' \
  | tee out/packages-radio.txt || true

check() {
  if adb shell pm path "$1" >/dev/null 2>&1; then
    echo "  OK       $1"
  else
    echo "  MISSING  $1   (ok if firmware uses a different name)"
  fi
}

echo
echo "=== Core keep checks (OK / MISSING) ==="
check com.android.bluetooth
check com.android.server.telecom
check com.android.phone
check com.android.providers.contacts
check com.android.providers.telephony
check com.android.systemui
check com.android.settings
check com.android.fmradio
check com.mediatek.fmradio

echo
echo "=== Bluetooth adapter state ==="
adb shell settings get global bluetooth_on || true

echo
echo "Manual: RADIO tune a station; BT A2DP music + HFP call."
