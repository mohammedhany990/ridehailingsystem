#!/usr/bin/env sh
# Fails the build when the schema would break at boot: two migrations at one version in a
# module, a migration that is not recorded in the manifest, a recorded one that changed after
# landing, or a recorded one that disappeared. Run from anywhere; it finds the repo itself.
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
manifest="$root/db/migration-manifest.txt"
status=0

fail() {
    printf '%s\n' "$@" >&2
    status=1
}

if [ ! -f "$manifest" ]; then
    fail "FAIL db/migration-manifest.txt is missing; every migration must be recorded"
    exit 1
fi

# 1. One version per module: Flyway refuses a service that has two migrations at the same version.
for dir in "$root"/*/src/main/resources/db/migration; do
    [ -d "$dir" ] || continue
    module=${dir#"$root"/}
    duplicates=$(ls "$dir" | sed -n 's/^V\([0-9][0-9]*\)__.*\.sql$/\1/p' | sort -n | uniq -d)
    if [ -n "$duplicates" ]; then
        fail "FAIL $module has more than one migration at version: $(echo "$duplicates" | tr '\n' ' ')"
        ls "$dir" | grep -E "^V($(echo "$duplicates" | paste -sd'|' -))__" | sed 's/^/       /' >&2
    fi
done

# 2. Every migration on disk is recorded, and every recorded migration still hashes the same.
recorded=$(mktemp)
actual=$(mktemp)
trap 'rm -f "$recorded" "$actual"' EXIT
grep -v '^#' "$manifest" | grep -v '^[[:space:]]*$' | awk '{print $1"  "$2}' | sort -k2 > "$recorded"

for dir in "$root"/*/src/main/resources/db/migration; do
    [ -d "$dir" ] || continue
    for file in "$dir"/*.sql; do
        [ -f "$file" ] || continue
        rel=${file#"$root"/}
        printf '%s  %s\n' "$(sha256sum "$file" | cut -d' ' -f1)" "$rel"
    done
done | sort -k2 > "$actual"

while IFS= read -r line; do
    [ -n "$line" ] || continue
    hash=$(echo "$line" | cut -d' ' -f1)
    path=$(echo "$line" | cut -d' ' -f3)
    known=$(grep -F "  $path" "$recorded" | cut -d' ' -f1 || true)
    if [ -z "$known" ]; then
        fail "FAIL $path is not recorded in db/migration-manifest.txt"
    elif [ "$known" != "$hash" ]; then
        fail "FAIL $path changed after it was recorded; a landed migration must not be edited"
    fi
done < "$actual"

while IFS= read -r line; do
    [ -n "$line" ] || continue
    path=$(echo "$line" | cut -d' ' -f3)
    if [ ! -f "$root/$path" ]; then
        fail "FAIL $path is recorded but no longer exists"
    fi
done < "$recorded"

if [ "$status" -eq 0 ]; then
    echo "OK migrations: $(wc -l < "$actual" | tr -d ' ') recorded, one version each"
fi
exit "$status"
