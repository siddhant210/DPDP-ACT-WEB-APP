#!/usr/bin/env bash
# First-time setup on a new Ubuntu server: sudo bash deploy/setup.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
[ "$(id -u)" = 0 ] || die "Run it like this: sudo bash deploy/setup.sh"
if [ -e app.env ]; then die "This server is already set up. To install a new version run: sudo bash deploy/update.sh"; fi

if ! docker compose version >/dev/null 2>&1; then
  say "Installing Docker"
  apt-get update -q && apt-get install -y -q docker.io docker-compose-v2 docker-buildx
fi
# Small servers need extra memory while building.
if [ "$(free -m | awk '/Mem:/{print $2}')" -lt 3500 ] && ! swapon --show | grep -q .; then
  if fallocate -l 3G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile; then echo '/swapfile none swap sw 0 0' >> /etc/fstab; fi
fi

say "Answer these questions. Press Enter after each one."
ask DOMAIN "Your website address, without https:// (example: app.yourcompany.in)" '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
ask APP_NAME "Product name" . ConsentDesk
ask COMPANY "Your company's registered name"
ask ADDRESS "Company address"
ask NUMBER "Company registration number (CIN or LLPIN)"
ask PRIVACY_EMAIL "Company privacy email" "$MAIL_RE"
ask CITY "City for legal disputes (example: Mumbai)"
ask ADMIN "Email you will log in with as the platform owner" "$MAIL_RE"
rnd() { openssl rand -hex 24; }
ask_email
OWNER_PW=$(rnd) APP_PW=$(rnd)
printf "POSTGRES_PASSWORD='%s'\nPOSTGRES_DB='dpdp'\n" "$OWNER_PW" > db.env
printf "DATABASE_OWNER_URL='postgres://postgres:%s@db:5432/dpdp'\n" "$OWNER_PW" > owner.env
printf "DOMAIN='%s'\n" "$DOMAIN" > caddy.env
cat > app.env.new <<EOF
DATABASE_URL='postgres://dpdp_app:$APP_PW@db:5432/dpdp'
ENCRYPTION_KEY='$(openssl rand -base64 32)'
HASH_KEY='$(openssl rand -base64 32)'
APP_NAME='$APP_NAME'
APP_URL='https://$DOMAIN'
TRUSTED_PROXY_HOPS='1'
MESSAGE_MODE='live'
COMPANY_LEGAL_NAME='$COMPANY'
COMPANY_ADDRESS='$ADDRESS'
COMPANY_REGISTRATION_NO='$NUMBER'
COMPANY_PRIVACY_EMAIL='$PRIVACY_EMAIL'
COMPANY_COURT_CITY='$CITY'
PLATFORM_ADMIN_EMAILS='$ADMIN'
RAZORPAY_KEY_ID=''
RAZORPAY_KEY_SECRET=''
RAZORPAY_WEBHOOK_SECRET=''
SMS_GATEWAY_URL=''
SMS_GATEWAY_TOKEN=''
EOF
email_settings >> app.env.new
mv app.env.new app.env
start_app
say "DONE. Open https://$DOMAIN in your browser. The first visit can take a minute."
echo "NOW SAVE YOUR KEYS. If this server dies without them, names and contacts can never be read again."
echo "Copy these two lines into a password manager, then clear the screen:"
grep -E '^(ENCRYPTION|HASH)_KEY' app.env
touch .keys-shown
check_email
