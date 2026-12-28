#!/usr/bin/env bash
# Saves the database to deploy/backups and keeps 14 days. Runs every night by itself.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
mkdir -p backups
f="backups/$(date -u +%Y%m%d-%H%M%S).dump"
dc exec -T db pg_dump -U postgres -Fc dpdp > "$f.part"
dc exec -T db pg_restore --list < "$f.part" > /dev/null
mv "$f.part" "$f"
find backups -name '*.dump*' -mtime +14 -delete
echo "Saved $f"
