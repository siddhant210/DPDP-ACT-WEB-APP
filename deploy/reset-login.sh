#!/usr/bin/env bash
# For someone who lost both the phone and the recovery codes: sudo bash deploy/reset-login.sh person@company.in
# First make sure that it is really them, for example with a video call. They must still know the password or own the email.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
[ "$(id -u)" = 0 ] || die "Run it like this: sudo bash deploy/reset-login.sh person@company.in"
[[ "${1:-}" =~ $MAIL_RE ]] || die "Give the email address of the account."
read -rp "Turn off two-step login for $1? Type YES: " a || a=
[ "$a" = YES ] || die "Nothing was changed."
n=$(dc exec -T db psql -U postgres -d dpdp -v ON_ERROR_STOP=1 -v email="${1,,}" -qtA <<'SQL'
WITH u AS (UPDATE users SET totp_secret_enc = NULL, totp_enabled = false, totp_next_enc = NULL, totp_next_at = NULL WHERE email = :'email' RETURNING id),
  s AS (DELETE FROM sessions WHERE user_id IN (SELECT id FROM u)), c AS (DELETE FROM user_recovery_codes WHERE user_id IN (SELECT id FROM u))
SELECT count(*) FROM u;
SQL
) || die "The database could not be changed."
[ "$n" = 1 ] || die "No account has that email. Nothing was changed."
say "Done. They must log in and scan a new QR code."
