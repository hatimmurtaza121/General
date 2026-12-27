@echo off
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"

set "MODE=%~1"
if "%MODE%"=="" set "MODE=dry"

if /I not "%MODE%"=="dry" if /I not "%MODE%"=="disable" if /I not "%MODE%"=="uninstall" (
  echo Usage: debloat.bat [dry^|disable^|uninstall]
  echo   dry       - show what would be acted on ^(default^)
  echo   disable   - pm disable-user --user 0
  echo   uninstall - pm uninstall --user 0
  exit /b 1
)

where adb >nul 2>&1 || (echo ERROR: adb not on PATH & exit /b 1)
adb get-state 1>nul 2>nul || (echo ERROR: no device & adb devices & exit /b 1)

if not exist "packages-SAFE.txt" (
  echo ERROR: packages-SAFE.txt missing
  exit /b 1
)
if not exist "packages-KEEP.txt" (
  echo ERROR: packages-KEEP.txt missing
  exit /b 1
)
if not exist "out" mkdir "out"

set "LOG=out\debloat-%MODE%-%DATE:~-4%%DATE:~4,2%%DATE:~7,2%-%TIME:~0,2%%TIME:~3,2%%TIME:~6,2%.log"
set "LOG=%LOG: =0%"

echo Mode: %MODE%
echo Log:  %LOG%
echo.

set /a DONE=0
set /a SKIP=0
set /a MISS=0
set /a FAIL=0
set /a KEEP=0

for /f "usebackq tokens=* eol=#" %%P in ("packages-SAFE.txt") do (
  set "PKG=%%P"
  rem trim spaces
  for /f "tokens=* delims= " %%T in ("!PKG!") do set "PKG=%%T"
  if not "!PKG!"=="" (
    call :is_keep "!PKG!"
    if !ISKEEP! EQU 1 (
      echo KEEP-SKIP  !PKG!
      echo KEEP-SKIP  !PKG!>>"%LOG%"
      set /a KEEP+=1
    ) else (
      adb shell pm path !PKG! 1>nul 2>nul
      if errorlevel 1 (
        echo MISSING    !PKG!
        echo MISSING    !PKG!>>"%LOG%"
        set /a MISS+=1
      ) else (
        if /I "%MODE%"=="dry" (
          echo WOULD      !PKG!
          echo WOULD      !PKG!>>"%LOG%"
          set /a DONE+=1
        ) else if /I "%MODE%"=="disable" (
          adb shell pm disable-user --user 0 !PKG! >>"%LOG%" 2>&1
          if errorlevel 1 (
            echo FAIL       !PKG!
            set /a FAIL+=1
          ) else (
            echo DISABLED   !PKG!
            set /a DONE+=1
          )
        ) else if /I "%MODE%"=="uninstall" (
          adb shell pm uninstall --user 0 !PKG! >>"%LOG%" 2>&1
          if errorlevel 1 (
            echo FAIL       !PKG!
            set /a FAIL+=1
          ) else (
            echo UNINSTALLED !PKG!
            set /a DONE+=1
          )
        )
      )
    )
  )
)

echo.
echo Summary: acted=%DONE%  keep-skipped=%KEEP%  missing=%MISS%  fail=%FAIL%
echo Restore example: adb shell pm install-existing --user 0 com.example.pkg
echo Next: verify-bluetooth.bat
exit /b 0

:is_keep
set "ISKEEP=0"
set "CAND=%~1"
for /f "usebackq tokens=* eol=#" %%K in ("packages-KEEP.txt") do (
  set "K=%%K"
  for /f "tokens=* delims= " %%T in ("!K!") do set "K=%%T"
  if /I "!K!"=="!CAND!" set "ISKEEP=1"
)
rem substring safety net
echo !CAND!| findstr /i "bluetooth telecom radio fmradio mcu canbus bluetoothmidiservice" >nul && set "ISKEEP=1"
echo !CAND!| findstr /i "\.fm\." >nul && set "ISKEEP=1"
exit /b 0
