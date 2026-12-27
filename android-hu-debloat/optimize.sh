#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

command -v adb >/dev/null || { echo "ERROR: adb not on PATH"; exit 1; }
adb get-state >/dev/null 2>&1 || { echo "ERROR: no device"; adb devices; exit 1; }

if [[ "${1:-}" == "restore" ]]; then
  echo "Restoring defaults..."
  adb shell settings put global window_animation_scale 1
  adb shell settings put global transition_animation_scale 1
  adb shell settings put global animator_duration_scale 1
  adb shell settings put global force_gpu_rendering 0 || true
  adb shell setprop debug.hwui.force_gpu 0 || true
  adb shell settings delete global activity_manager_constants || true
  echo "Restored. Reboot the unit."
  exit 0
fi

echo "Applying performance tweaks for 1GB RAM HU..."

adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0

adb shell settings put global wifi_networks_available_notification_on 0 || true
adb shell settings put global ble_scan_always_enabled 0 || true
adb shell settings put global activity_manager_constants "max_cached_processes=2" || true

adb shell setprop debug.hwui.force_gpu 1 || true
adb shell settings put global force_gpu_rendering 1 || true

adb shell settings put secure screensaver_enabled 0 || true
adb shell settings put secure screensaver_activate_on_sleep 0 || true
adb shell settings put secure screensaver_activate_on_dock 0 || true
adb shell settings put global package_verifier_enable 0 || true
adb shell settings put global verifier_verify_adb_installs 0 || true

echo
echo "Animation scales:"
adb shell settings get global window_animation_scale
adb shell settings get global transition_animation_scale
adb shell settings get global animator_duration_scale
echo
echo "Done. Reboot recommended: adb reboot"
echo "Undo: ./optimize.sh restore"
