# NXOS / Y6 (MT6580A) Head Unit — ADB Debloat & Optimize Guide

Target: **1GB RAM / 16GB storage**, Android vendor skin `Y6_V1.2.1_NXOS-OG2`, screen **1024x600**.

Goal: keep **Radio (FM)** + **Bluetooth (phone/audio)** only. Strip everything else that burns RAM (browsers, video, stores, maps/nav, Google junk, stock launchers after you install a tiny replacement).

---

## Critical rules (read first)

1. **`pm uninstall --user 0` is reversible** (package stays on system partition; only removed for current user). It does **not** free `/system` space, but it stops the app from running and using RAM.
2. **Always dump packages first.** Chinese HU package names vary by firmware. Never blind-fire a huge list.
3. **Install a replacement launcher BEFORE removing the stock launcher**, or you can end up with a black home screen.
4. **Never remove packages in `packages-KEEP.txt`.**
5. Know your factory-reset path first. On many Y6/NXOS units the factory/engineering PIN is **`888888`** (sometimes `8888` / `1234`). Confirm on your unit before you start.
6. Prefer **DRY_RUN** → **DISABLE** → **UNINSTALL** for risky packages.

Restore a package:
```bat
adb shell pm install-existing --user 0 com.example.package
```
or:
```bat
adb shell cmd package install-existing com.example.package
```

---

## 0. Laptop setup

1. Install [platform-tools](https://developer.android.com/tools/releases/platform-tools) and put `adb` on PATH.
2. On the head unit: **Settings → About → tap Build number 7×** → enable **USB debugging**.
3. Connect USB (use the data USB port on the HU, not charge-only).
4. Verify:
```bat
adb devices
```
You want `device` (not `unauthorized` / `offline`). Accept the RSA prompt on the HU screen.

Optional device fingerprint:
```bat
adb shell getprop ro.product.model
adb shell getprop ro.product.board
adb shell getprop ro.build.display.id
adb shell getprop ro.product.cpu.abi
```

---

## 1. Dump everything (do this every time)

```bat
dump-packages.bat
```

Creates:
- `out\packages-all.txt`
- `out\packages-bluetooth.txt`  ← verify keep list against this
- `out\packages-thirdparty.txt`
- `out\packages-system.txt`

Manually scan `packages-all.txt` and **cross off** anything that looks like:
- `bluetooth`, `bt`, `a2dp`, `hfp`, `headset`, `phone`, `telecom`, `dialer`, `incall`
- `car`, `mcu`, `canbus`, `radio`, `fm`, `eq`, `audio`, `media`
- `settings`, `systemui`, `packageinstaller`, `inputmethod`, `keyboard`
- your chosen launcher / maps / nav app

---

## 2. Verify Bluetooth is untouched (before AND after)

```bat
verify-bluetooth.bat
```

You want these (or close equivalents) **still present and enabled**:

| Role | Typical packages |
|------|------------------|
| Core BT stack | `com.android.bluetooth` |
| Phone / dialer UI | `com.android.dialer`, `com.android.phone`, `com.android.server.telecom` |
| Contacts (for HFP phonebook) | `com.android.contacts`, `com.android.providers.contacts` |
| Media / A2DP helpers | vendor music/BT music apps if labeled Bluetooth Music |
| Telecom providers | `com.android.providers.telephony` |

Also confirm functionally:
1. Pair phone → connect.
2. Play music on phone → HU speakers (A2DP).
3. Place/receive a call → HU mic/speaker (HFP).
4. Contacts sync (if you use it).

If any of those fail after a change, restore the last removed package immediately.

---

## 3. Performance tweaks (safe, do early)

```bat
optimize.bat
```

What it does:
- Disables window / transition / animator scales (`0`)
- Caps background processes
- Forces GPU rendering (helps some UIs; if you see glitches, undo with the restore section in the script)
- Lowers animation overhead on 1GB RAM

These settings survive reboot on most firmwares; a factory reset clears them.

---

## 4. Debloat workflow

### Recommended order
1. Install replacements first:
   - Lightweight launcher (e.g. **Niagara**, **Before Launcher**, **KISS**, or a simple car launcher)
   - Lightweight nav (offline maps preferred on weak Wi‑Fi units)
2. Run `optimize.bat`
3. Edit `packages-SAFE.txt` — delete any line that matches something you need
4. Run dry-run:
   ```bat
   debloat.bat dry
   ```
5. Soft pass (disable only):
   ```bat
   debloat.bat disable
   ```
6. Reboot, test BT + launcher + nav for a day
7. Hard pass (uninstall for user 0):
   ```bat
   debloat.bat uninstall
   ```
8. Run `verify-bluetooth.bat` again

### Mac / Linux
```bash
chmod +x *.sh
./dump-packages.sh
./verify-bluetooth.sh
./optimize.sh
./debloat.sh dry
./debloat.sh disable
./debloat.sh uninstall
```

---

## 5. What “aggressive” still should NOT remove

Do **not** put these on the kill list unless you accept a possible soft-brick / no-boot / no-audio:

- `com.android.bluetooth`
- `com.android.systemui`
- `com.android.settings`
- `com.android.phone` / `com.android.server.telecom`
- `com.android.providers.contacts` / `com.android.providers.telephony`
- `com.android.packageinstaller`
- `com.android.inputmethod.*` (keep at least one keyboard)
- Anything with `radio`, `fm`, `fmradio`, `mcu`, `canbus`
- Vendor radio / EQ / car audio apps if they are how FM actually plays
- You do **not** need Maps, Play Store, Chrome, or YouTube for this policy

---

## 6. Reality check for 1GB RAM

Biggest wins, in order:
1. Kill stock video / browser / app store / weather / chrome / youtube / dual-app junk
2. Animations off + background process limit
3. One launcher + one nav app only
4. Disable Google telemetry / feedback / setup leftovers
5. Avoid “live wallpaper”, widgets, always-on maps with 3D buildings

`uninstall --user 0` will **not** turn 16GB into a spacious disk for system apps; it mainly frees **RAM and CPU**.

---

## Files in this folder

| File | Purpose |
|------|---------|
| `packages-SAFE.txt` | Candidate bloat list (edit before use) |
| `packages-KEEP.txt` | Never-touch list used by scripts |
| `dump-packages.bat` / `.sh` | Inventory |
| `verify-bluetooth.bat` / `.sh` | BT health check |
| `optimize.bat` / `.sh` | Performance settings |
| `debloat.bat` / `.sh` | Disable / uninstall automation |
| `GUIDE.md` | This document |
