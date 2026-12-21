#!/usr/bin/env bash
# One-time setup and redeploy of Qazaq CRM on an Ubuntu 24.04 VM (Oracle Cloud Always Free).
# Run as root from this directory:  sudo ./setup.sh crm.<ip-with-dashes>.sslip.io
# Re-running it rebuilds the image and restarts the stack; secrets and data are kept.
set -euo pipefail
cd "$(dirname "$0")"

SITE_HOST="${1:?usage: setup.sh <site host name>}"
CREDENTIALS=/root/qazaq-crm-credentials.txt

# 1. Swap: the E2.1.Micro shape has 1 GB of RAM, not enough to build the frontend
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 4G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# 2. Docker from the Ubuntu archive
if ! command -v docker >/dev/null; then
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q docker.io docker-compose-v2
  systemctl enable --now docker
fi

# 3. Host firewall: Oracle's Ubuntu image rejects everything but SSH; open HTTP and HTTPS
for rule in "-p tcp --dport 80" "-p tcp --dport 443" "-p udp --dport 443"; do
  # shellcheck disable=SC2086
  iptables -C INPUT $rule -m state --state NEW -j ACCEPT 2>/dev/null \
    || iptables -I INPUT 5 $rule -m state --state NEW -j ACCEPT
done
command -v netfilter-persistent >/dev/null && netfilter-persistent save >/dev/null

# 4. Secrets, generated once
if [ ! -f crm.conf ]; then
  umask 077
  db_password=$(openssl rand -hex 24)
  cat > crm.conf <<EOF
SITE_HOST=${SITE_HOST}
POSTGRES_DB=crm
POSTGRES_USER=crm
POSTGRES_PASSWORD=${db_password}
DATABASE_URL=postgresql+psycopg://crm:${db_password}@db:5432/crm
ENVIRONMENT=production
CRM_MODE=clean
STAND_CONTROL_ENABLED=false
SECRET_KEY=$(openssl rand -hex 32)
PAYMENT_WEBHOOK_SECRET=$(openssl rand -hex 32)
BASE_URL=https://${SITE_HOST}
CORS_ORIGINS=https://${SITE_HOST}
COOKIE_SECURE=true
EOF
fi

# 5. Each container gets only the settings it needs: the database its POSTGRES_* lines, Caddy the host name
(
  umask 077
  grep '^POSTGRES_' crm.conf > db.env
  grep '^SITE_HOST=' crm.conf > site.env
)

# 6. Build and start
docker compose build app
docker compose up -d db
docker compose run --rm --no-deps --user root --cap-add CHOWN app sh -c 'chown 10002:10002 /app/uploads'
docker compose up -d

# 7. Users and demo data, once: passwords go to a root-only file, never to the terminal
if [ ! -f "$CREDENTIALS" ]; then
  umask 077
  for _ in $(seq 1 30); do
    docker compose exec -T app python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:9000/health')" 2>/dev/null && break
    sleep 2
  done
  env_args=()
  : > "$CREDENTIALS"
  for user in admin manager viewer aliya daniyar; do
    password=$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-20)
    echo "${user}: ${password}" >> "$CREDENTIALS"
    env_args+=(-e "SEED_${user^^}_PASSWORD=${password}")
  done
  docker compose exec -T "${env_args[@]}" app python -m app.seed --demo > /root/qazaq-crm-seed.log 2>&1
  echo "seed done: $(grep -c . /root/qazaq-crm-seed.log) log lines; passwords in $CREDENTIALS"
fi

docker compose ps
