@echo off
setlocal EnableExtensions
cd /d "%~dp0"

where adb >nul 2>&1 || (echo ERROR: adb not on PATH & exit /b 1)
adb get-state 1>nul 2>nul || (echo ERROR: no device & adb devices & exit /b 1)

if not exist "out" mkdir "out"

echo Policy: KEEP Radio + Bluetooth. Everything else is removable.
echo.

echo === Bluetooth-related packages ===
adb shell pm list packages | findstr /i "bluetooth btmusic a2dp hfp telecom dialer incall phonebook contacts headset"
adb shell pm list packages | findstr /i "bluetooth btmusic a2dp hfp telecom dialer incall phonebook contacts headset" > "out\packages-bluetooth.txt"

echo.
echo === Radio / FM packages ===
adb shell pm list packages | findstr /i "radio fmradio"
adb shell pm list packages | findstr /i "radio fmradio" > "out\packages-radio.txt"

echo.
echo === Core keep checks (OK / MISSING) ===
call :check com.android.bluetooth
call :check com.android.server.telecom
call :check com.android.phone
call :check com.android.providers.contacts
call :check com.android.providers.telephony
call :check com.android.systemui
call :check com.android.settings
call :check com.android.fmradio
call :check com.mediatek.fmradio

echo.
echo === Bluetooth adapter state (0=off, 1=on) ===
adb shell settings get global bluetooth_on

echo.
echo Manual checklist:
echo   RADIO: open FM app, tune a station, hear audio
echo   BT:    pair phone, A2DP music, HFP call
echo.
echo Snapshots: out\packages-bluetooth.txt  out\packages-radio.txt
exit /b 0

:check
adb shell pm path %1 1>nul 2>nul
if errorlevel 1 (
  echo   MISSING  %1   ^(ok if your firmware uses a different name^)
) else (
  echo   OK       %1
)
exit /b 0
