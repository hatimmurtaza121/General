@echo off
setlocal EnableExtensions
cd /d "%~dp0"

where adb >nul 2>&1 || (echo ERROR: adb not on PATH & exit /b 1)
adb get-state 1>nul 2>nul || (echo ERROR: no device & adb devices & exit /b 1)

if /I "%~1"=="restore" goto RESTORE

echo Applying performance tweaks for 1GB RAM HU...
echo.

REM --- Kill animations (biggest cheap win) ---
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0

REM --- Limit background apps ---
adb shell settings put global always_finish_activities 0
adb shell "settings put global limited_networking_functions 1" 2>nul
adb shell settings put global wifi_networks_available_notification_on 0 2>nul
adb shell settings put global ble_scan_always_enabled 0 2>nul

REM Background process limit: -1=standard, 0=no bg, 1=at most 1, etc.
REM Use 2 as a compromise so Bluetooth/media don't get murdered mid-call.
adb shell settings put global activity_manager_constants "max_cached_processes=2" 2>nul

REM --- Force GPU rendering (Developer option). Undo with: optimize.bat restore ---
adb shell setprop debug.hwui.force_gpu 1 2>nul
adb shell settings put global force_gpu_rendering 1 2>nul
adb shell settings put system pointer_speed 0 2>nul

REM --- Reduce logging noise / disable window blur-ish extras where present ---
adb shell settings put global zen_mode 0 2>nul
adb shell settings put secure screensaver_enabled 0 2>nul
adb shell settings put secure screensaver_activate_on_sleep 0 2>nul
adb shell settings put secure screensaver_activate_on_dock 0 2>nul

REM Soften Google/usage reporting if present
adb shell settings put secure usage_logging_enabled 0 2>nul
adb shell settings put global package_verifier_enable 0 2>nul
adb shell settings put global verifier_verify_adb_installs 0 2>nul

echo.
echo Current animation scales:
adb shell settings get global window_animation_scale
adb shell settings get global transition_animation_scale
adb shell settings get global animator_duration_scale

echo.
echo Done. Reboot recommended:
echo   adb reboot
echo.
echo To undo GPU force + restore default animations:
echo   optimize.bat restore
exit /b 0

:RESTORE
echo Restoring defaults...
adb shell settings put global window_animation_scale 1
adb shell settings put global transition_animation_scale 1
adb shell settings put global animator_duration_scale 1
adb shell settings put global force_gpu_rendering 0 2>nul
adb shell setprop debug.hwui.force_gpu 0 2>nul
adb shell settings delete global activity_manager_constants 2>nul
echo Restored. Reboot the unit.
exit /b 0
