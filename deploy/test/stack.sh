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
UNFINISHED=$SHARED/unfinished.env # CURRENT and a snapshot of its database, only while a switch to NEXT is under way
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
    -f "$dir/base.yml" -f "$dir/$(value "$env" OVERLAY)" "$@"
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
    # Docker would follow a link in place of the Caddyfile to any file of the host
    [ -z "$(find "$dir.part" -type l)" ] || die "this version contains symbolic links"
    mkdir -p "$dir.part/Deep Learning/artifacts" "$dir.part/Deep Learning/assignment2/artifacts" "$dir.part/.ui"
    mv "$1/ui" "$dir.part/.ui/ui"
    chmod -R u=rwX,go=rX "$dir.part/.ui"
    # Production's file names its project qazaq-crm. Renamed twice over, so that a "docker compose up" typed in this
    # folder by mistake cannot replace production's containers.
    sed "s/^name: .*/name: $PROJECT/" "$dir.part/deploy/oracle/compose.yml" > "$dir.part/deploy/oracle/base.yml"
    rm "$dir.part/deploy/oracle/compose.yml"
    for name in crm.conf db.env site.env; do ln -s "$SHARED/$name" "$dir.part/deploy/oracle/$name"; done
    sync # a power cut must not leave a folder that looks complete and is not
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

check_isolation() { # catches mistakes in the commit's compose file; ship.ps1 asks a person about every change to it
  local config
  config=$(compose "$NEXT" --profile '*' config)
  if grep -qE 'published:|external: true|: host$|privileged: true|docker\.sock|qazaq-crm_|/opt/qazaq-crm(/|$)' <<< "$config"; then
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
    die "the image did not build, so nothing was changed"
  fi
  say "image: built in $SECONDS s"
}

migrations_of() { (cd "$RELEASES/$1/backend/alembic/versions" && sha256sum -- *.py | sort); }

unknown_migrations() { # migrations the database has been through that release $1 lacks or has with other content
  comm -23 <(migrations_of "$(value "$CURRENT" RELEASE)") <(migrations_of "$1") | awk '{print $2}'
}

# --- database ----------------------------------------------------------------------------------------------------
# These steps run inside conditions, where bash does not stop at an error by itself: hence "&&" and "|| return".

start_db() { compose "$1" up -d --no-build --wait --wait-timeout 90 "${@:2}" db; } # start_db <env file> [options of "up"]

take_snapshot() { # take_snapshot [name]: prints the file name
  local file note keep
  file=$SNAPSHOTS/$(date -u +%Y%m%d-%H%M%S)-${1:-$(value "$CURRENT" RELEASE)}.dump
  start_db "$CURRENT" --no-recreate >&2 || return
  if ! (umask 077 && compose "$CURRENT" exec -T db pg_dump -U crm -d crm -Fc < /dev/null > "$file.part"); then
    rm -f "$file.part"
    return 1
  fi
  mv "$file.part" "$file" || return
  keep=(! -path "$file")
  for note in "$PREVIOUS" "$UNFINISHED"; do # a rollback or a recovery may ask for these
    if [ -f "$note" ]; then keep+=(! -path "$(value "$note" SNAPSHOT)"); fi
  done
  find "$SNAPSHOTS" -name '*.dump' "${keep[@]}" | sort -r | tail -n +"$KEEP_SNAPSHOTS" | xargs -r rm -f
  say "$file"
}

empty_database() { # empty_database <env file>
  compose "$1" stop app \
    && start_db "$1" \
    && compose "$1" exec -T db dropdb -U crm --force --if-exists crm < /dev/null \
    && compose "$1" exec -T db createdb -U crm crm < /dev/null
}

restore_snapshot() { # restore_snapshot <env file> <dump>: into an empty database, so nothing newer is left behind
  if [ ! -f "$2" ]; then
    say "the snapshot $2 is gone"
    return 1
  fi
  empty_database "$1" && compose "$1" exec -T db pg_restore -U crm -d crm --exit-on-error < "$2"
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
  if docker exec "${names[@]}" "$(compose "$1" ps -q app)" python -m app.seed --demo > "$SHARED/seed.log" 2>&1; then return; fi
  say "the demo data did not load: $(grep -E '^[A-Za-z_.]+(Error|Exception)' "$SHARED/seed.log" | tail -1 | cut -c1-300)"
  say "all of it is in $SHARED/seed.log on the server"
  return 1
}

# --- start and check ---------------------------------------------------------------------------------------------

start() { # start <env file>
  compose "$1" up -d --no-build --remove-orphans --wait --wait-timeout 180 || return
  # apart from the rest, so that trouble with Cloudflare does not count as a broken version
  if [ -f "$SHARED/tunnel.env" ] && ! start_tunnel "$1"; then
    say "WARNING: the tunnel is not connected to Cloudflare, so the address does not work"
  fi
}

start_tunnel() { # succeeds once Cloudflare has accepted the connection
  compose "$1" --profile tunnel up -d --no-build --no-deps --wait --wait-timeout 60 tunnel || return
  # asked once more, because "up --wait" may end without an error when its time is over
  compose "$1" --profile tunnel exec -T tunnel cloudflared tunnel --metrics 127.0.0.1:20241 ready < /dev/null
}

remove_tunnel() {
  compose "$CURRENT" --profile tunnel rm --stop --force tunnel
  rm -f "$SHARED/tunnel.env"
}

smoke() { # smoke <env file>: this version answers through Caddy, as a visitor would reach it, and its database fits;
  # prints nothing, or what is wrong in one line
  compose "$1" exec -T app python - "$(value "$1" SITE)" "$(value "$1" VERSION)" << 'PY'
import json, re, sys, urllib.request

sys.excepthook = lambda kind, error, trace: print(str(error).split("\n")[0] or kind.__name__)

from sqlalchemy import select

from app import models  # noqa: F401  (fills Base.metadata)
from app.db import Base, engine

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
with engine.connect() as connection:  # a migration left out of the commit would otherwise show only at the first sign-in
    for table in Base.metadata.sorted_tables:
        connection.execute(select(table).limit(0))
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
  find "$ROOT/incoming" -mindepth 1 -maxdepth 1 -mmin +60 -exec rm -rf {} + # uploads of releases that were cut off
}

# --- from one version to another ----------------------------------------------------------------------------------
# begin notes in UNFINISHED what to go back to, switch starts NEXT, settle turns the note into PREVIOUS. While the note
# is there, a failure or even a power cut can be undone: recover puts CURRENT back with the database it had.

begin() { # begin [fresh]
  local snapshot
  [ ! -f "$UNFINISHED" ] || return 0 # left by a switch that was cut off, and still the right one
  if ! snapshot=$(take_snapshot); then
    [ "${1:-}" = fresh ] || die "the test database cannot be saved, so nothing was changed; -ResetDb starts from a fresh one"
    say "WARNING: the old database could not be saved"
    snapshot=""
  fi
  { cat "$CURRENT" && say "SNAPSHOT=$snapshot"; } > "$UNFINISHED.part"
  mv "$UNFINISHED.part" "$UNFINISHED"
  sync # from here on even a power cut has to find the note and the snapshot
}

settle() {
  if [ ! -f "$UNFINISHED" ]; then return; fi
  if [ "$(value "$UNFINISHED" RELEASE)" = "$(value "$CURRENT" RELEASE)" ]; then # the same version once more
    rm "$UNFINISHED"
  else
    mv "$UNFINISHED" "$PREVIOUS"
  fi
}

recover() { # CURRENT with the database it had; fails if it does not answer then
  local snapshot
  snapshot=$(value "$UNFINISHED" SNAPSHOT)
  if [ -n "$snapshot" ]; then
    restore_snapshot "$CURRENT" "$snapshot" || return
  else
    say "WARNING: there is no saved database to go back to"
  fi
  start "$CURRENT" && smoke "$CURRENT" && rm "$UNFINISHED"
}

cut_off() { # is there a switch that did not get to its end, for example because the VM went down?
  if [ ! -f "$UNFINISHED" ]; then return 1; fi
  if [ "$(value "$UNFINISHED" RELEASE)" = "$(value "$CURRENT" RELEASE)" ]; then return 0; fi
  settle # it had already gone through
  return 1
}

resume() { # resume [fresh]: after a switch that was cut off
  local left
  say "the last release or rollback was cut off"
  if left=$(take_snapshot cut-off); then
    say "the database it left behind is saved in $left"
  else
    say "WARNING: the database it left behind could not be saved"
  fi
  if [ "${1:-}" = fresh ]; then return; fi # a fresh database replaces whatever is there
  recover || die "$(value "$CURRENT" VERSION) did not come back; ship a version with -ResetDb to start from a fresh database"
  say "$(value "$CURRENT" VERSION) is back"
}

prepare_database() { # prepare_database keep | fresh | <dump>
  case "$1" in
    keep) start_db "$NEXT" ;;
    fresh) empty_database "$NEXT" ;;
    *) restore_snapshot "$NEXT" "$1" ;;
  esac
}

switch() { # switch keep | fresh | <dump>: NEXT becomes CURRENT, or CURRENT comes back
  local failed part=app reason="" outcome="is running again"
  SECONDS=0
  if prepare_database "$1" && start "$NEXT" && { [ "$1" != fresh ] || seed "$NEXT"; } \
    && reason=$(smoke "$NEXT" 2>&1); then
    mv "$NEXT" "$CURRENT"
    settle
    return
  fi
  failed=$(value "$NEXT" RELEASE)
  # the part that is down knows the reason; the app would only say that it cannot reach it
  if ! compose "$NEXT" exec -T db pg_isready -q -U crm < /dev/null 2> /dev/null; then
    part=db
  elif ! compose "$NEXT" exec -T caddy true < /dev/null 2> /dev/null; then
    part=caddy
  fi
  say "--- last lines of the $part in $failed"
  compose "$NEXT" logs --no-log-prefix --tail 30 "$part" || true
  if [ ! -f "$CURRENT" ]; then
    compose "$NEXT" stop
    die "the first release did not work${reason:+: $reason}"
  fi
  say "--- going back to $(value "$CURRENT" VERSION)"
  recover || outcome="did not come back either; ship a version with -ResetDb to start from a fresh database"
  die "$failed did not work${reason:+: $reason}
$(value "$CURRENT" VERSION) $outcome"
}

# --- commands ----------------------------------------------------------------------------------------------------

release() {
  local id="" branch="" site="" database=keep base overlay unknown saved=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --commit) id=$2 && shift 2 ;;
      --branch) branch=$2 && shift 2 ;;
      --site) site=$2 && shift 2 ;;
      --reset-db) database=fresh && shift ;;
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
  if cut_off; then resume "$database"; fi
  unpack "$upload" "$id"
  # kept with the version and under a name of its own: going back, even to the same commit, must not bring newer settings
  overlay=compose.test.$(sha256sum < "$upload/bin/compose.test.yml" | cut -c1-10).yml
  install -m 644 "$upload/bin/compose.test.yml" "$RELEASES/$id/deploy/oracle/$overlay"
  write_settings "$site"
  base=$(sed -n 's/^ *APP_VERSION: str = "\(.*\)"$/\1/p' "$RELEASES/$id/backend/app/config.py")
  printf 'RELEASE=%s\nOVERLAY=%s\nSITE=%s\nVERSION=%s+%s.%s\n' \
    "$id" "$overlay" "$site" "${base:-0}" "$branch" "$id" > "$NEXT"

  check_isolation
  build "$id"

  if [ -f "$CURRENT" ]; then
    unknown=$(unknown_migrations "$id")
    if [ -n "$unknown" ] && [ "$database" = keep ]; then
      die "the test database has been through migrations this version does not have: ${unknown//$'\n'/, }
Ship it with -ResetDb to start from a fresh demo database (the present one is saved first)."
    fi
    begin "$database"
    saved=$(value "$UNFINISHED" SNAPSHOT)
  else
    database=fresh
    compose "$NEXT" run --rm --no-deps --user root --cap-add CHOWN app chown 10002:10002 /app/uploads < /dev/null
  fi
  switch "$database"

  prune
  say "running: $(value "$CURRENT" VERSION), restarted in $SECONDS s"
  if [ "$database" = fresh ] && [ -n "$saved" ]; then say "the old database is saved in $saved"; fi
  [[ $(production_state) == *"(healthy)"* ]] || say "WARNING: production is not healthy: $(production_state)"
}

rollback() { # the previous version; if the two differ in migrations, with the database it had
  local id had database=keep
  [ -f "$CURRENT" ] || die "nothing has been shipped yet"
  if cut_off; then # then the version that ran before is what was asked for
    resume
    return
  fi
  [ -f "$PREVIOUS" ] || die "there is no earlier version to go back to"
  id=$(value "$PREVIOUS" RELEASE)
  had=$(value "$PREVIOUS" SNAPSHOT)
  docker image inspect "$PROJECT:$id" > /dev/null 2>&1 || die "the image of $id is gone; ship that commit again instead"
  if ! cmp -s <(migrations_of "$(value "$CURRENT" RELEASE)") <(migrations_of "$id"); then
    [ -f "$had" ] || die "the database $id had is gone; ship that commit again instead"
    database=$had
  fi
  begin
  grep -v '^SNAPSHOT=' "$PREVIOUS" > "$NEXT"
  switch "$database"

  if [ "$database" = keep ]; then
    say "the database stays as it is${had:+; the one this version had before is in $had}"
  else
    say "the database is the one this version had; the one in use until now is saved in $(value "$PREVIOUS" SNAPSHOT)"
  fi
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
  read -rsp "Paste the tunnel's token from Cloudflare (nothing is shown): " input
  echo
  [[ $input =~ eyJ[A-Za-z0-9+/=_-]{60,} ]] || die "no tunnel token in what was pasted"
  if [ -f "$SHARED/tunnel.env" ]; then mv "$SHARED/tunnel.env" "$SHARED/tunnel.old"; fi
  (umask 077 && printf 'TUNNEL_TOKEN=%s\n' "${BASH_REMATCH[0]}" > "$SHARED/tunnel.env")
  if start_tunnel "$CURRENT"; then
    rm -f "$SHARED/tunnel.old"
    say "connected: https://$(value "$CURRENT" SITE)"
    return
  fi
  compose "$CURRENT" --profile tunnel logs --no-log-prefix --tail 5 tunnel || true
  if [ ! -f "$SHARED/tunnel.old" ]; then
    remove_tunnel
    die "the tunnel did not connect, and the token was not kept"
  fi
  mv "$SHARED/tunnel.old" "$SHARED/tunnel.env"
  start_tunnel "$CURRENT" || say "WARNING: the earlier token does not connect either"
  die "the tunnel did not connect with the new token; the earlier one is back"
}

status() {
  local containers
  if [ ! -f "$CURRENT" ]; then
    say "nothing has been shipped yet"
    return
  fi
  say "running:    $(value "$CURRENT" VERSION)"
  if [ -f "$PREVIOUS" ]; then say "previous:   $(value "$PREVIOUS" VERSION)"; fi
  if [ -f "$UNFINISHED" ]; then
    if flock -n "$ROOT/.lock" true; then
      say "WARNING:    a release or rollback was cut off; the next one puts $(value "$CURRENT" RELEASE) back first"
    else
      say "            a release or rollback is under way"
    fi
  fi
  say "address:    https://$(value "$CURRENT" SITE)$([ -f "$SHARED/tunnel.env" ] || printf ' (no tunnel yet: stack.sh tunnel)')"
  say "production: $(production_state)"
  say "memory:     $(awk '/MemAvailable/ {print int($2 / 1024)}' /proc/meminfo) MB free on the VM"
  docker ps -a --filter label=com.docker.compose.project=$PROJECT --format '  {{.Names}}  {{.Status}}'
  mapfile -t containers < <(docker ps -q --filter label=com.docker.compose.project=$PROJECT)
  if [ ${#containers[@]} -gt 0 ]; then # without names "docker stats" would list production's containers
    docker stats --no-stream --format '  {{.Name}}  {{.MemUsage}}' "${containers[@]}"
  fi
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
