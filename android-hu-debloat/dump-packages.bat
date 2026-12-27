@echo off
setlocal EnableExtensions
cd /d "%~dp0"

where adb >nul 2>&1
if errorlevel 1 (
  echo ERROR: adb not found on PATH. Install Android platform-tools first.
  exit /b 1
)

adb start-server >nul
adb get-state 1>nul 2>nul
if errorlevel 1 (
  echo ERROR: No device. Plug in USB, enable USB debugging, accept the prompt.
  adb devices
  exit /b 1
)

if not exist "out" mkdir "out"

echo Dumping packages...
adb shell pm list packages > "out\packages-all.raw.txt"
adb shell pm list packages -3 > "out\packages-thirdparty.raw.txt"
adb shell pm list packages -s > "out\packages-system.raw.txt"

powershell -NoProfile -Command ^
  "(Get-Content 'out\packages-all.raw.txt') -replace '^package:','' | Sort-Object | Set-Content 'out\packages-all.txt' -Encoding UTF8; ^
   (Get-Content 'out\packages-thirdparty.raw.txt') -replace '^package:','' | Sort-Object | Set-Content 'out\packages-thirdparty.txt' -Encoding UTF8; ^
   (Get-Content 'out\packages-system.raw.txt') -replace '^package:','' | Sort-Object | Set-Content 'out\packages-system.txt' -Encoding UTF8; ^
   Select-String -Path 'out\packages-all.txt' -Pattern 'bluetooth|btmusic|a2dp|hfp|telecom|dialer|incall|phonebook|contacts|headset' -CaseSensitive:$false | ForEach-Object { $_.Line } | Sort-Object -Unique | Set-Content 'out\packages-bluetooth.txt' -Encoding UTF8; ^
   Select-String -Path 'out\packages-all.txt' -Pattern 'radio|fmradio|\.fm\.|fmradio' -CaseSensitive:$false | ForEach-Object { $_.Line } | Sort-Object -Unique | Set-Content 'out\packages-radio.txt' -Encoding UTF8; ^
   Get-Content 'out\packages-bluetooth.txt','out\packages-radio.txt' -ErrorAction SilentlyContinue | Sort-Object -Unique | Set-Content 'out\packages-keep-candidates.txt' -Encoding UTF8"

echo.
echo Wrote:
echo   out\packages-all.txt
echo   out\packages-system.txt
echo   out\packages-thirdparty.txt
echo   out\packages-bluetooth.txt
echo   out\packages-radio.txt
echo   out\packages-keep-candidates.txt
echo.
echo Policy: KEEP radio + bluetooth only. Review keep-candidates before debloating.
exit /b 0
