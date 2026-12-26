#!/usr/bin/env bash
# The test environment of Qazaq CRM on the production VM: its own Compose project, database, secrets and images.
# Production (/opt/qazaq-crm, project qazaq-crm) is only looked at from here, never changed.
# ship.ps1 uploads this file and calls it. By hand on the VM:
#   sudo /opt/qazaq-crm-test/bin/stack.sh status | logs | rollback | tunnel | tunnel --off
set -euo pipefail
shopt -s inherit_errexit # without it a failed pg_dump inside $(take_snapshot) would pass for a good snapshot
export LC_ALL=C

PROJECT=qazaq-crm-test
ROOT=/opt/$PROJECT
SHARED=$ROOT/shared # secrets and state, root only
RELEASES=$ROOT/releases
SNAPSHOTS=/var/backups/$PROJECT
CREDENTIALS=/root/$PROJECT-credentials.txt
CURRENT=$SHARED/current.env
PREVIOUS=$SHARED/previous.env # also names the snapshot of the database that version had
NEXT=$SHARED/next.env
APPLIED=$SHARED/migrations.applied # checksums of the migrations the database has been through
KEEP_RELEASES=3
KEEP_SNAPSHOTS=5

say() { printf '%s\n' "$*"; }
die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}
value() { sed -n "s/^$2=//p" "$1"; } # value <env file> <name>

compose() { # compose <env file of a release> <docker compose arguments>
  local env=$1 dir
  shift
  dir=$RELEASES/$(value "$env" RELEASE)/deploy/oracle
  docker compose -p "$PROJECT" --project-directory "$dir" --env-file "$env" --progress quiet \
    -f "$dir/base.yml" -f "$ROOT/bin/compose.test.yml" "$@"
}

production_state() {
  docker ps --filter label=com.docker.compose.project=qazaq-crm --filter label=com.docker.compose.service=app \
    --format '{{.Status}}'
}

# --- steps of a release ------------------------------------------------------------------------------------------

check_room() {
  local memory disk
  memory=$(awk '/MemAvailable/ {print int($2 / 1024)}' /proc/meminfo)
  disk=$(df --output=avail -BG / | tail -1 | tr -dc 0-9)
  [ "$memory" -ge 200 ] || die "only $memory MB of memory is free, and production shares this VM"
  [ "$disk" -ge 4 ] || die "only $disk GB of disk is free"
}

unpack() { # unpack <upload folder> <release>
  local dir=$RELEASES/$2 name
  if [ ! -d "$dir" ]; then
    rm -rf "$dir.part"
    mkdir -p "$dir.part"
    tar --no-same-owner -xf "$1/app.tar" -C "$dir.part"
    mkdir -p "$dir.part/Deep Learning/artifacts" "$dir.part/Deep Learning/assignment2/artifacts" "$dir.part/.ui"
    mv "$1/ui" "$dir.part/.ui/ui"
    chmod -R u=rwX,go=rX "$dir.part/.ui"
    # Production's file names its project qazaq-crm. Renamed twice over, so that a "docker compose up" typed in this
    # folder by mistake cannot replace production's containers.
    sed "s/^name: .*/name: $PROJECT/" "$dir.part/deploy/oracle/compose.yml" > "$dir.part/deploy/oracle/base.yml"
    rm "$dir.part/deploy/oracle/compose.yml"
    for name in crm.conf db.env site.env; do ln -s "$SHARED/$name" "$dir.part/deploy/oracle/$name"; done
    mv "$dir.part" "$dir"
  fi
  touch "$dir" # prune keeps the newest
}

write_settings() { # write_settings <site>: secrets are generated once, production's are never read
  local password
  (
    umask 077
    if [ ! -f "$SHARED/crm.conf" ]; then
      password=$(openssl rand -hex 24)
      cat > "$SHARED/crm.conf" << EOF
POSTGRES_DB=crm
POSTGRES_USER=crm
POSTGRES_PASSWORD=$password
DATABASE_URL=postgresql+psycopg://crm:$password@db:5432/crm
ENVIRONMENT=production
CRM_MODE=clean
STAND_CONTROL_ENABLED=false
SECRET_KEY=$(openssl rand -hex 32)
PAYMENT_WEBHOOK_SECRET=$(openssl rand -hex 32)
COOKIE_SECURE=true
SENTRY_ENVIRONMENT=test
EOF
    fi
    grep '^POSTGRES_' "$SHARED/crm.conf" > "$SHARED/db.env"
    # plain HTTP inside the VM: TLS ends at Cloudflare
    printf 'SITE_HOST=http://%s\n' "$1" > "$SHARED/site.env"
  )
}

check_isolation() { # the compose file comes from the commit under test: it must not reach production or the host
  local config
  config=$(compose "$NEXT" config)
  if grep -qE 'published:|external: true|network_mode: host|privileged: true|docker\.sock|qazaq-crm_|/opt/qazaq-crm/' <<< "$config"; then
    die "this version's deploy/oracle/compose.yml asks for host ports, host access or production's volumes"
  fi
}

build() { # build <release>
  local log=$SHARED/build.log
  if docker image inspect "$PROJECT:$1" > /dev/null 2>&1; then
    say "image: already built"
    return
  fi
  SECONDS=0
  if ! compose "$NEXT" --progress plain build app > "$log" 2>&1; then
    tail -30 "$log" >&2
    die "the image did not build; the running version is untouched"
  fi
  say "image: built in $SECONDS s"
}

migrations_of() { (cd "$RELEASES/$1/backend/alembic/versions" && sha256sum -- *.py | sort); }

unknown_migrations() { # migrations the database has been through that release $1 lacks or has with other content
  [ -f "$APPLIED" ] || return 0
  comm -23 "$APPLIED" <(migrations_of "$1") | awk '{print $2}'
}

# --- database ----------------------------------------------------------------------------------------------------

take_snapshot() { # prints the file name
  local file needed=""
  file=$SNAPSHOTS/$(date -u +%Y%m%d-%H%M%S)-$(value "$CURRENT" RELEASE).dump
  (umask 077 && compose "$CURRENT" exec -T db pg_dump -U crm -d crm -Fc < /dev/null > "$file.part")
  mv "$file.part" "$file"
  if [ -f "$PREVIOUS" ]; then needed=$(value "$PREVIOUS" SNAPSHOT); fi # a rollback may ask for it
  find "$SNAPSHOTS" -name '*.dump' ! -path "$needed" | sort -r | tail -n +$((KEEP_SNAPSHOTS + 1)) | xargs -r rm -f
  say "$file"
}

empty_database() { # empty_database <env file>
  compose "$1" stop app
  compose "$1" exec -T db dropdb -U crm --force --if-exists crm < /dev/null
  compose "$1" exec -T db createdb -U crm crm < /dev/null
}

restore_snapshot() { # restore_snapshot <env file> <dump>: into an empty database, so nothing newer is left behind
  [ -f "$2" ] || die "the snapshot $2 is gone"
  empty_database "$1"
  compose "$1" exec -T db pg_restore -U crm -d crm --exit-on-error < "$2"
}

seed() { # seed <env file>: demo year; the passwords stay the same after a reset and are never printed
  local user password names=()
  if [ ! -f "$CREDENTIALS" ]; then
    (
      umask 077
      for user in admin manager viewer aliya daniyar; do
        printf '%s: %s\n' "$user" "$(openssl rand -base64 24 | tr -d '/+=' | cut -c1-20)"
      done > "$CREDENTIALS"
    )
  fi
  while IFS=': ' read -r user password; do
    export "SEED_${user^^}_PASSWORD=$password"
    names+=(-e "SEED_${user^^}_PASSWORD")
  done < "$CREDENTIALS"
  docker exec "${names[@]}" "$(compose "$1" ps -q app)" python -m app.seed --demo > "$SHARED/seed.log" 2>&1
}

# --- start and check ---------------------------------------------------------------------------------------------

start() { # start <env file>
  compose "$1" up -d --no-build --remove-orphans --wait --wait-timeout 180 || return
  # apart from the rest, so that trouble with Cloudflare does not count as a broken version
  if [ -f "$SHARED/tunnel.env" ]; then start_tunnel "$1" || say "WARNING: the tunnel did not start"; fi
}

start_tunnel() { compose "$1" --profile tunnel up -d --no-build --no-deps tunnel; }

remove_tunnel() {
  compose "$CURRENT" --profile tunnel rm --stop --force tunnel
  rm -f "$SHARED/tunnel.env"
}

smoke() { # smoke <env file>: this version answers through Caddy, as a visitor would reach it
  compose "$1" exec -T app python - "$(value "$1" SITE)" "$(value "$1" VERSION)" << 'PY'
import json, re, sys, urllib.request

site, version = sys.argv[1:]


def get(path):
    request = urllib.request.Request("http://caddy" + path, headers={"Host": site})
    with urllib.request.urlopen(request, timeout=10) as response:
        return response.headers, response.read().decode()


health = json.loads(get("/health")[1])
assert health["version"] == version, f"running {health['version']}, expected {version}"
assert json.loads(get("/api/stand/public")[1])["stand_ui"] is False, "the stand is switched on"
headers, page = get("/")
assert "script-src 'self'" in headers.get("Content-Security-Policy", ""), "Caddy sent no Content-Security-Policy"
get(re.search(r'src="(/assets/[^"]+\.js)"', page).group(1))
PY
}

prune() {
  local id kept
  kept=$(for id in "$CURRENT" "$PREVIOUS"; do if [ -f "$id" ]; then value "$id" RELEASE; fi; done)
  find "$RELEASES" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %f\n' | sort -rn | tail -n +$((KEEP_RELEASES + 1)) \
    | cut -d' ' -f2 | while read -r id; do
    if grep -qxF "$id" <<< "$kept"; then continue; fi
    rm -rf "${RELEASES:?}/${id:?}"
    docker image rm "$PROJECT:$id" > /dev/null 2>&1 || true
  done
}

# --- commands ----------------------------------------------------------------------------------------------------

release() {
  local id="" branch="" site="" reset=no base snapshot="" unknown first=no
  while [ $# -gt 0 ]; do
    case "$1" in
      --commit) id=$2 && shift 2 ;;
      --branch) branch=$2 && shift 2 ;;
      --site) site=$2 && shift 2 ;;
      --reset-db) reset=yes && shift ;;
      *) die "unknown option $1" ;;
    esac
  done
  [[ $id =~ ^[0-9a-f]{7,40}$ ]] || die "bad commit"
  [[ $branch =~ ^[A-Za-z0-9.-]+$ ]] || die "bad branch label"
  [[ $site =~ ^[a-z0-9.-]+$ ]] || die "bad site name"
  upload=$(cd "$(dirname "$0")/.." && pwd)
  [[ $upload == "$ROOT"/incoming/* && -f $upload/app.tar && -d $upload/ui/dist ]] || die "a release is started by ship.ps1"
  trap 'rm -rf "${upload:?}"' EXIT

  check_room
  install -d "$ROOT/bin" "$RELEASES"
  install -d -m 700 "$SNAPSHOTS"
  install -m 755 "$upload/bin/stack.sh" "$ROOT/bin/stack.sh"
  install -m 644 "$upload/bin/compose.test.yml" "$ROOT/bin/"
  unpack "$upload" "$id"
  write_settings "$site"
  base=$(sed -n 's/^ *APP_VERSION: str = "\(.*\)"$/\1/p' "$RELEASES/$id/backend/app/config.py")
  printf 'RELEASE=%s\nSITE=%s\nVERSION=%s+%s.%s\n' "$id" "$site" "${base:-0}" "$branch" "$id" > "$NEXT"

  check_isolation
  build "$id"

  if [ ! -f "$CURRENT" ]; then
    first=yes
  else
    unknown=$(unknown_migrations "$id")
    if [ -n "$unknown" ] && [ $reset = no ]; then
      die "the test database has been through migrations this version does not have: ${unknown//$'\n'/, }
Ship it with -ResetDb to start from a fresh demo database (the present one is saved first)."
    fi
    snapshot=$(take_snapshot)
  fi

  SECONDS=0
  compose "$NEXT" up -d --no-build --wait db
  if [ $first = yes ]; then
    compose "$NEXT" run --rm --no-deps --user root --cap-add CHOWN app chown 10002:10002 /app/uploads < /dev/null
  elif [ $reset = yes ]; then
    empty_database "$NEXT"
  fi
  if start "$NEXT" && { [ $first$reset = nono ] || seed "$NEXT"; } && smoke "$NEXT"; then
    migrations_of "$id" > "$APPLIED"
    if [ $first = no ] && [ "$(value "$CURRENT" RELEASE)" != "$id" ]; then
      { grep -v '^SNAPSHOT=' "$CURRENT" && say "SNAPSHOT=$snapshot"; } > "$PREVIOUS"
    fi
    mv "$NEXT" "$CURRENT"
    prune
    say "running: $(value "$CURRENT" VERSION), restarted in $SECONDS s"
    if [ -n "$snapshot" ] && [ $reset = yes ]; then say "the old database is saved in $snapshot"; fi
    [[ $(production_state) == *"(healthy)"* ]] || say "WARNING: production is not healthy: $(production_state)"
    return
  fi

  say "--- last lines of the version that did not start"
  compose "$NEXT" logs --no-log-prefix --tail 30 app || true
  if [ $first = yes ]; then
    compose "$NEXT" stop
    die "the first release did not start"
  fi
  if [ $reset = yes ] || [ "$(migrations_of "$id")" != "$(cat "$APPLIED")" ]; then restore_snapshot "$CURRENT" "$snapshot"; fi
  start "$CURRENT" || die "the new version failed and the old one did not come back; see: $ROOT/bin/stack.sh logs"
  die "$id did not start; $(value "$CURRENT" VERSION) is running again"
}

rollback() { # the previous version, with the database it had if the newer version changed the schema
  local id saved
  [ -f "$PREVIOUS" ] || die "there is no earlier version to go back to"
  id=$(value "$PREVIOUS" RELEASE)
  saved=$(take_snapshot)
  if [ -n "$(unknown_migrations "$id")" ]; then
    restore_snapshot "$CURRENT" "$(value "$PREVIOUS" SNAPSHOT)"
    say "the database is back to what it was before $(value "$CURRENT" RELEASE); the newer one is saved in $saved"
  fi
  if ! { start "$PREVIOUS" && smoke "$PREVIOUS"; }; then die "the earlier version did not start; see: $ROOT/bin/stack.sh logs"; fi
  migrations_of "$id" > "$APPLIED"
  { grep -v '^SNAPSHOT=' "$CURRENT" && say "SNAPSHOT=$saved"; } > "$NEXT"
  grep -v '^SNAPSHOT=' "$PREVIOUS" > "$CURRENT"
  mv "$NEXT" "$PREVIOUS"
  say "running: $(value "$CURRENT" VERSION)"
}

tunnel() { # tunnel [--off]: the token is read without echo and stays in a root-only file
  local input
  [ -f "$CURRENT" ] || die "ship a version first"
  if [ "${1:-}" = --off ]; then
    remove_tunnel
    say "the tunnel is off: the test environment cannot be reached from outside"
    return
  fi
  read -rsp "Paste the tunnel's install command or token from Cloudflare (nothing is shown): " input
  echo
  [[ $input =~ eyJ[A-Za-z0-9+/=_-]{60,} ]] || die "no tunnel token in what was pasted"
  (umask 077 && printf 'TUNNEL_TOKEN=%s\n' "${BASH_REMATCH[0]}" > "$SHARED/tunnel.env")
  start_tunnel "$CURRENT"
  for _ in $(seq 1 15); do
    if [[ $(compose "$CURRENT" --profile tunnel logs tunnel 2>&1) == *"Registered tunnel connection"* ]]; then
      say "connected: https://$(value "$CURRENT" SITE)"
      return
    fi
    sleep 2
  done
  compose "$CURRENT" --profile tunnel logs --no-log-prefix --tail 5 tunnel
  remove_tunnel
  die "the tunnel did not connect, and the token was not kept"
}

status() {
  local containers
  if [ ! -f "$CURRENT" ]; then
    say "nothing has been shipped yet"
    return
  fi
  say "running:    $(value "$CURRENT" VERSION)"
  if [ -f "$PREVIOUS" ]; then say "previous:   $(value "$PREVIOUS" VERSION)"; fi
  say "address:    https://$(value "$CURRENT" SITE)$([ -f "$SHARED/tunnel.env" ] || printf ' (no tunnel yet: stack.sh tunnel)')"
  say "production: $(production_state)"
  say "memory:     $(awk '/MemAvailable/ {print int($2 / 1024)}' /proc/meminfo) MB free on the VM"
  mapfile -t containers < <(docker ps -q --filter label=com.docker.compose.project=$PROJECT)
  docker stats --no-stream --format '  {{.Name}}  {{.MemUsage}}' "${containers[@]}"
}

logs() { # logs [lines]
  [ -f "$CURRENT" ] || die "nothing has been shipped yet"
  compose "$CURRENT" logs --no-log-prefix --tail "${1:-100}" app
}

[ "$(id -u)" = 0 ] || die "run it with sudo"
command=${1:-status}
shift || true
if [[ $command =~ ^(release|rollback|tunnel)$ ]]; then
  install -d -m 700 "$SHARED"
  exec 9> "$ROOT/.lock"
  flock -n 9 || die "another release is running"
fi
if [[ $command =~ ^(release|rollback)$ ]]; then
  # through tee, so that a broken connection to the person who ships does not stop the work halfway
  exec > >(tee -p "$SHARED/last-release.log") 2>&1
fi
case "$command" in
  release | rollback | tunnel | status | logs) "$command" "$@" ;;
  *) die "usage: stack.sh status | logs [lines] | rollback | tunnel [--off]" ;;
esac
