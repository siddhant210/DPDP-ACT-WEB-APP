#!/usr/bin/env bash
# Changes the email (SMTP) login: sudo bash deploy/email.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
[ -e app.env ] || die "Run deploy/setup.sh first."
APP_NAME=$(LC_ALL=C sed -n "s/^APP_NAME='\(.*\)'$/\1/p" app.env)
ask_email
{ grep -avE '^(SMTP_URL|MAIL_FROM)=' app.env; email_settings; } > app.env.new
mv app.env.new app.env
dc up -d --wait web
dc up -d worker
check_email
