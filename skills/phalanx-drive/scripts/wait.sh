#!/bin/sh
# wait.sh SESSION WATCHLOG [LINES]: wait until the session asks something or stays idle (at most 9 min), then
# print the prompt, the state and what is new in the watch log. run from the phalanx checkout or set PHALANX.
s=$1 log=$2
[ -n "$s" ] && [ -n "$log" ] || { echo "usage: wait.sh SESSION WATCHLOG [LINES]" >&2; exit 2; }
cd "${PHALANX:-$HOME/Sources/phalanx}" || exit 1
idle=0 n=0
while [ $n -lt 53 ]; do
  a=$(timeout 15 qjsm ctl.js -s "$s" asks 2>/dev/null)
  case "$a" in '?'*) break ;; esac
  if qjsm ctl.js list | grep "^$s[[:space:]]" | grep -q 'idle$'; then idle=$((idle + 1)); else idle=0; fi
  [ $idle -ge 3 ] && break
  sleep 10
  n=$((n + 1))
done
echo "$a"
qjsm ctl.js list | grep "^$s[[:space:]]"
[ -f "$log" ] || exit 0
from=$(cat "$log.pos" 2>/dev/null || echo 0)
wc -c < "$log" > "$log.pos"
tail -c +$((from + 1)) "$log" | grep -v '^[[:space:]]*$' | tail -n "${3:-30}" | cut -c1-200
