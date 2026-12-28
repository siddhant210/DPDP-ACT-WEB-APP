#!/usr/bin/env bash
# Installs the code that is in this folder now. First: git pull. Then: sudo bash deploy/update.sh
# Also run it after you change app.env.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
[ -e app.env ] || die "Run deploy/setup.sh first."
start_app
say "Updated."
if [ ! -e .keys-shown ]; then
  echo "SAVE THESE TWO KEYS in a password manager, then clear the screen:"
  grep -E '^(ENCRYPTION|HASH)_KEY' app.env
  touch .keys-shown
fi
