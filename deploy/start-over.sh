#!/usr/bin/env bash
# Removes a setup that went wrong, so that setup.sh can run again: sudo bash deploy/start-over.sh
# It refuses when anyone has signed up.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
[ "$(id -u)" = 0 ] || die "Run it like this: sudo bash deploy/start-over.sh"
[ -e app.env ] || die "Nothing is set up here. Run: sudo bash deploy/setup.sh"
dc up -d --wait db
n=$(dc exec -T db psql -U postgres -d dpdp -tAc "SELECT (SELECT count(*) FROM organisations) + (SELECT count(*) FROM users)" < /dev/null) || die "The database could not be read, so nothing was removed."
[ "$n" = 0 ] || die "The database is not empty ($n accounts or businesses). Nothing was removed."
dc down --remove-orphans
docker volume rm consentdesk_db > /dev/null
rm -f app.env app.env.new db.env owner.env caddy.env .keys-shown
say "Ready. Now run: sudo bash deploy/setup.sh"
