#!/usr/bin/env bash
# Puts a backup back: sudo bash deploy/restore.sh backups/FILE.dump
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
f="${1:-}"; [ -s "$f" ] || die "Name a backup file, for example: $(ls backups/*.dump 2>/dev/null | tail -1)"
read -rp "This replaces ALL current data with $f. Type RESTORE to continue: " a; [ "$a" = RESTORE ] || die "Nothing was changed."
dc exec -T db pg_restore --list < "$f" > /dev/null
bash backup.sh
dc stop web worker
dc exec -T db psql -qU postgres -c 'DROP DATABASE IF EXISTS dpdp_new' -c 'CREATE DATABASE dpdp_new'
# The current data stays untouched unless the whole restore works.
dc exec -T db pg_restore -U postgres -d dpdp_new --exit-on-error --single-transaction < "$f"
dc exec -T db psql -qU postgres -c 'DROP DATABASE dpdp WITH (FORCE)' -c 'ALTER DATABASE dpdp_new RENAME TO dpdp'
dc run --rm migrate
dc up -d --wait web
dc up -d worker
say "Restored."
