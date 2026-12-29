# Shared by the other scripts.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
umask 077
dc() { docker compose "$@"; }
say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
die() { printf '\n\033[31mSTOP: %s\033[0m\n' "$*" >&2; exit 1; }
keep_logs() { # the Rules ask for at least one year of logs
  [ -d /run/systemd/system ] || return 0
  mkdir -p /etc/systemd/journald.conf.d /var/log/journal
  printf '[Journal]\nStorage=persistent\nMaxRetentionSec=400day\nSystemMaxUse=15G\nSystemKeepFree=5G\nRateLimitBurst=0\n' > /etc/systemd/journald.conf.d/consentdesk.conf
  chmod 755 /etc/systemd/journald.conf.d; chmod 644 /etc/systemd/journald.conf.d/consentdesk.conf
  systemctl restart systemd-journald
}
start_app() {
  keep_logs
  say "Building the app. This takes several minutes the first time."
  dc build web
  dc up -d --wait db
  if [ -n "$(dc ps -q web)" ]; then bash backup.sh; fi
  dc run --rm migrate
  dc up -d --wait --remove-orphans web
  dc up -d worker caddy
  printf '15 2 * * * root bash %q >> /var/log/consentdesk-backup.log 2>&1\n' "$PWD/backup.sh" > /etc/cron.d/consentdesk
  chmod 644 /etc/cron.d/consentdesk
  docker image prune -f > /dev/null # removes the previous version of the app
}

clean() { # removes what some terminals add around pasted text, and spaces at both ends
  local s="$1"
  s="${s//$'\e[200~'/}"; s="${s//$'\e[201~'/}"; s="${s//$'\r'/}"
  s="${s#"${s%%[![:space:]]*}"}"; printf '%s' "${s%"${s##*[![:space:]]}"}"
}
readable() { [[ "$1" != *[[:cntrl:]]* ]] && printf '%s' "$1" | iconv -f UTF-8 -t UTF-8 > /dev/null 2>&1; }
ask() { # ask VARIABLE "Question" [pattern] [default]
  local v
  while true; do
    read -rp "$2${4:+ [$4]}: " v || die "No answer received."
    v=$(clean "$v"); v="${v:-${4:-}}"
    if ! readable "$v"; then echo "  There is a hidden or broken character in that answer. Please type it again."; continue; fi
    if [[ "$v" == *"'"* || "$v" == *\\* ]]; then echo "  Please do not use ' or \\ here."; continue; fi
    if [[ "$v" =~ ${3:-.} ]]; then printf -v "$1" '%s' "$v"; return; fi
    echo "  That does not look right. Please try again."
  done
}
MAIL_RE='^[^ @]+@[^ @]+\.[a-zA-Z]{2,}$'
ask_email() {
  say "Now your email service. Use the values from the file you downloaded in Amazon SES > SMTP settings"
  ask MAIL_FROM "Send emails from (example: no-reply@yourcompany.in)" "$MAIL_RE"
  ask SMTP_HOST "SMTP server" '^[a-zA-Z0-9.-]+$' email-smtp.ap-south-1.amazonaws.com
  local port=465; [[ "$SMTP_HOST" == *.mail-manager-smtp.* ]] && port=587
  ask SMTP_PORT "SMTP port" '^(465|587|2587|2465)$' "$port"
  while true; do
    ask SMTP_USER "SMTP username"
    [[ "$(printf '%s' "$SMTP_USER" | base64 -d 2>/dev/null | tr -d '\0')" != inp-* ]] && break
    echo "  That is the base64 version. Use the plain username, which starts with inp-, and the plain password."
  done
  read -rsp "SMTP password (hidden while you paste): " SMTP_PASS || die "No answer received."; echo
  SMTP_PASS=$(clean "$SMTP_PASS")
  [ -n "$SMTP_PASS" ] || die "The SMTP password is empty."
}
enc() { local s="$1" out="" i c; for ((i = 0; i < ${#s}; i++)); do c="${s:i:1}"; case "$c" in [a-zA-Z0-9.~_-]) out+="$c" ;; *) out+=$(printf '%%%02X' "'$c") ;; esac; done; printf '%s' "$out"; }
email_settings() {
  local kind=smtps end=""; case "$SMTP_PORT" in *587) kind=smtp end="?requireTLS=true" ;; esac # both are always encrypted
  echo "SMTP_URL='$kind://$(enc "$SMTP_USER"):$(enc "$SMTP_PASS")@$SMTP_HOST:$SMTP_PORT$end'"
  echo "MAIL_FROM='\"${APP_NAME//\"/}\" <$MAIL_FROM>'"
}
check_email() { # logs in to the email service without sending anything
  if dc run --rm -T --no-deps worker node -e 'require("nodemailer").createTransport({url:process.env.SMTP_URL,connectionTimeout:15000}).verify().then(()=>{},e=>{console.error(e.message);process.exit(1)})' < /dev/null; then
    say "Email login works."
  else
    say "EMAIL DOES NOT WORK YET, so nobody can sign up. Check the SMTP username and password, then run: sudo bash deploy/email.sh"
  fi
}
