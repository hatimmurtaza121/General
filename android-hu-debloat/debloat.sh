#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

MODE="${1:-dry}"
case "$MODE" in
  dry|disable|uninstall) ;;
  *)
    echo "Usage: $0 [dry|disable|uninstall]"
    exit 1
    ;;
esac

command -v adb >/dev/null || { echo "ERROR: adb not on PATH"; exit 1; }
adb get-state >/dev/null 2>&1 || { echo "ERROR: no device"; adb devices; exit 1; }
[[ -f packages-SAFE.txt ]] || { echo "ERROR: packages-SAFE.txt missing"; exit 1; }
[[ -f packages-KEEP.txt ]] || { echo "ERROR: packages-KEEP.txt missing"; exit 1; }

mkdir -p out
LOG="out/debloat-${MODE}-$(date +%Y%m%d-%H%M%S).log"

mapfile -t KEEP_LIST < <(grep -vE '^\s*(#|$)' packages-KEEP.txt | sed 's/\r$//' | awk '{$1=$1};1')

is_keep() {
  local pkg="$1" k
  for k in "${KEEP_LIST[@]}"; do
    [[ "$pkg" == "$k" ]] && return 0
  done
  [[ "$pkg" =~ [Bb]luetooth|[Tt]elecom|[Rr]adio|[Ff]mradio|[Mm]cu|[Cc]anbus|\.fm\. ]] && return 0
  return 1
}

done_c=0; keep_c=0; miss_c=0; fail_c=0
echo "Mode: $MODE"
echo "Log:  $LOG"

while IFS= read -r raw || [[ -n "$raw" ]]; do
  pkg="$(echo "$raw" | sed 's/\r$//;s/#.*//;s/^[[:space:]]*//;s/[[:space:]]*$//')"
  [[ -z "$pkg" ]] && continue

  if is_keep "$pkg"; then
    echo "KEEP-SKIP  $pkg" | tee -a "$LOG"
    keep_c=$((keep_c+1))
    continue
  fi

  if ! adb shell pm path "$pkg" >/dev/null 2>&1; then
    echo "MISSING    $pkg" | tee -a "$LOG"
    miss_c=$((miss_c+1))
    continue
  fi

  case "$MODE" in
    dry)
      echo "WOULD      $pkg" | tee -a "$LOG"
      done_c=$((done_c+1))
      ;;
    disable)
      if adb shell pm disable-user --user 0 "$pkg" >>"$LOG" 2>&1; then
        echo "DISABLED   $pkg"
        done_c=$((done_c+1))
      else
        echo "FAIL       $pkg"
        fail_c=$((fail_c+1))
      fi
      ;;
    uninstall)
      if adb shell pm uninstall --user 0 "$pkg" >>"$LOG" 2>&1; then
        echo "UNINSTALLED $pkg"
        done_c=$((done_c+1))
      else
        echo "FAIL       $pkg"
        fail_c=$((fail_c+1))
      fi
      ;;
  esac
done < packages-SAFE.txt

echo
echo "Summary: acted=$done_c  keep-skipped=$keep_c  missing=$miss_c  fail=$fail_c"
echo "Restore: adb shell pm install-existing --user 0 <package>"
echo "Next: ./verify-bluetooth.sh"
