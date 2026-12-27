@echo off
setlocal
if "%~1"=="" (
  echo Usage: restore-package.bat com.example.package
  exit /b 1
)
where adb >nul 2>&1 || (echo ERROR: adb not on PATH & exit /b 1)
echo Restoring %~1 ...
adb shell pm install-existing --user 0 %~1
if errorlevel 1 adb shell cmd package install-existing %~1
adb shell pm enable %~1 2>nul
echo Done. Verify with: adb shell pm path %~1
exit /b 0
