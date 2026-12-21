#!/usr/bin/env bash
# Connect the CRM on this VM to CSIP: store the DSN of a CSIP "sentry" source in crm.conf and restart the app.
# Run as root from this directory:  sudo ./connect-csip.sh
# The DSN is read from the terminal without echo, so it stays out of shell history and logs.
#   sudo ./connect-csip.sh --off     disconnect (empty SENTRY_DSN)
#   sudo ./connect-csip.sh --test    send a test warning (a failed sign-in) and show what the app logged
set -euo pipefail
cd "$(dirname "$0")"
[ -f crm.conf ] || { echo "crm.conf not found: run setup.sh first" >&2; exit 1; }

set_var() {  # set_var NAME VALUE: replace or append one line of crm.conf
  local name=$1 value=$2
  grep -v "^${name}=" crm.conf > crm.conf.new || true
  printf '%s=%s\n' "$name" "$value" >> crm.conf.new
  chmod 600 crm.conf.new
  mv crm.conf.new crm.conf
}

site_host=$(sed -n 's/^SITE_HOST=//p' crm.conf)

test_event() {
  local code
  code=$(curl -s -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -H "Origin: https://${site_host}" \
    -d '{"username":"csip-connection-test","password":"not-a-real-password"}' "https://${site_host}/api/auth/login")
  echo "test sign-in answered ${code} (401 expected); CSIP should show an auth.login_failed warning from qazaq-crm"
  sleep 2
  docker compose logs --since 30s app 2>&1 | grep -iE 'sentry|auth.login_failed' | tail -5 || true
}

case "${1:-}" in
  --off)
    set_var SENTRY_DSN ""
    docker compose up -d app >/dev/null
    echo "disconnected: SENTRY_DSN is empty"
    exit 0
    ;;
  --test)
    test_event
    exit 0
    ;;
esac

read -rsp "CSIP DSN (Sources -> the CRM source -> DSN): " dsn
echo
if ! [[ $dsn =~ ^https?://[A-Za-z0-9]+@[A-Za-z0-9.-]+(:[0-9]+)?(/[A-Za-z0-9._-]+)*/[0-9]+/?$ ]]; then
  echo "this does not look like a DSN (https://<key>@<host>/<source id>)" >&2
  exit 1
fi
set_var SENTRY_DSN "$dsn"
set_var SENTRY_ENVIRONMENT "${SENTRY_ENVIRONMENT:-oracle}"
docker compose up -d app >/dev/null
for _ in $(seq 1 30); do
  docker compose exec -T app python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:9000/health')" 2>/dev/null && break
  sleep 2
done
echo "connected: the app restarted with the new DSN"
test_event
