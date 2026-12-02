#!/bin/sh
set -eu
src="$1"
dst="$2"
helper="$(dirname "$0")/main-road-bias.lua"
awk -v helper="$helper" '
/^function process_way\(/ && !fn {
  while ((getline line < helper) > 0) print line
  fn = 1
}
/^[[:space:]]+WayHandlers\.weights,/ && !hook {
  print
  print ""
  print "    main_road_bias,"
  hook = 1
  next
}
{ print }
END { if (!fn || !hook) exit 1 }
' "$src" > "$dst"
