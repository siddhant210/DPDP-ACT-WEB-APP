#!/usr/bin/env bash
# Sends one real test email: sudo bash deploy/test-email.sh you@example.com
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
[ -e app.env ] || die "Run deploy/setup.sh first."
[[ "${1:-}" =~ $MAIL_RE ]] || die "Give an email address, like this: sudo bash deploy/test-email.sh you@example.com"
dc run --rm -T --no-deps -e TEST_TO="$1" worker node -e '
const e = process.env
require("nodemailer").createTransport({ url: e.SMTP_URL, connectionTimeout: 15000 }).sendMail({ from: e.MAIL_FROM, to: e.TEST_TO, subject: "Test email", text: "Your app can send email to this address." })
  .then(r => console.log("The email service answered: " + r.response), x => { console.error("The email service refused it: " + x.message); process.exit(1) })' < /dev/null \
  || die "The email was not sent. If it says 'not verified', AWS still limits you to verified addresses: ask for production access in SES. For a login error, run: sudo bash deploy/email.sh"
say "Sent. Look in the inbox and the spam folder of $1."
echo "Nothing after 5 minutes? Open SES in AWS, then Account dashboard. If it says sandbox, AWS drops email to every address you have not verified there."
