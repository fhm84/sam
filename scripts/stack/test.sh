#!/usr/bin/env bash
# Tests the hardening of docker-compose.prod.yml on a throwaway stack with the profiles pocket-id,
# antivirus and monitoring, under its own project name and with its own volumes: every service starts, none
# runs a process as root or keeps a capability, every root filesystem is read-only, and the stack
# still works (the SPA and the API through Caddy, the login host, ClamAV, Grafana, Prometheus'
# targets).
# Also checks that volume-init hands volumes written by root to their service. With user
# namespaces (dockerd's userns-remap; EXPECT_USERNS=yes requires them), "root" is the namespace's
# root. Everything is removed afterwards. Run by CI (.github/workflows/scripts.yml).
#
#   scripts/stack/test.sh
#
# Needs Linux (or WSL) with bash, Docker with the compose plugin (2.24.4 or later), and curl.
# Ports 80, 443 and 3000 must be free on 127.0.0.1. Builds the sam-ui image from this checkout
# under a tag of its own and pulls sam-server's published image (SAM_IMAGE_TAG, default latest).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
for c in docker curl; do
  command -v "$c" >/dev/null || { echo "$c is missing" >&2; exit 2; }
done

work="$(mktemp -d)"
log="$work/log"
project="sam-stack-test-$$"
ui_image="sam-ui:stack-test-$$"
COMPOSE=(docker compose -f "$ROOT/docker-compose.prod.yml" -f "$work/compose.yml" --env-file "$work/env")

# sam-server mounts ./branding; created here, Docker would make it as root
made_branding=no
if [ ! -e "$ROOT/branding" ]; then
  mkdir "$ROOT/branding"
  made_branding=yes
fi

cleanup() {
  # Every profile: --profile replaces COMPOSE_PROFILES instead of adding to it
  "${COMPOSE[@]}" --profile '*' down -v --remove-orphans >/dev/null 2>&1 || true
  docker image rm "$ui_image" >/dev/null 2>&1 || true
  if [ "$made_branding" = yes ]; then rmdir "$ROOT/branding" 2>/dev/null || true; fi
  rm -rf "$work"
}
trap cleanup EXIT

cat >"$work/env" <<EOF
COMPOSE_PROJECT_NAME=$project
SAM_DOMAIN=sam.localhost
LOGIN_DOMAIN=login.localhost
ACME_EMAIL=test@example.org
DB_PASS=test-$RANDOM$RANDOM
OPENAI_API_KEY=unused
SAM_OIDC_PROVIDER=pocket-id
COMPOSE_PROFILES=pocket-id,antivirus,monitoring
POCKET_ID_ENCRYPTION_KEY=$(head -c 32 /dev/urandom | base64)
GRAFANA_ADMIN_PASSWORD=test-$RANDOM$RANDOM
SAM_IMAGE_TAG=${SAM_IMAGE_TAG:-latest}
EOF
# The sam-ui image of this checkout, without replacing a local copy of the published one. Its ports
# on 127.0.0.1 only: GitHub's runners sometimes run a proxy of their own on 127.0.0.2:443, and
# then port 443 can't be bound on all addresses.
cat >"$work/compose.yml" <<EOF
services:
  sam-ui:
    image: $ui_image
    ports: !override
      - "127.0.0.1:80:80"
      - "127.0.0.1:443:443"
      - "127.0.0.1:443:443/udp"
EOF

failures=0
pass() { echo "ok    $1"; }
fail() {
  echo "FAIL  $1"
  failures=$((failures + 1))
  if [ -s "$log" ]; then tail -n 25 "$log" | sed 's/^/      /'; fi
}
expect() { # <description> <ok|fail> <command...>: the command's outcome
  local description="$1" want="$2" got=ok
  shift 2
  "$@" >"$log" 2>&1 || got=fail
  if [ "$got" = "$want" ]; then pass "$description"; else fail "$description"; fi
}
is() { # <description> <actual> <expected>
  : >"$log"
  if [ "$2" = "$3" ]; then pass "$1"; else fail "$1 (got '$2', expected '$3')"; fi
}
edge() { # <host> <path>: a request through Caddy, as from outside (Caddy's local CA for .localhost)
  curl -fsSk --max-time 10 --resolve "$1:443:127.0.0.1" "https://$1$2"
}
returns() { # <text> <command...>: the command's output contains the text
  local text="$1"
  shift
  "$@" | grep -qF -- "$text"
}
clamav_answers() { # <service> <text to scan> <answer>: scanned from that service's container
  # clamd's INSTREAM: the length in four bytes, the content, a length of 0
  local answer
  answer="$("${COMPOSE[@]}" exec -T "$1" bash -c '
    exec 3<>/dev/tcp/clamav/3310 &&
    printf "zINSTREAM\\0\\0\\0\\0\\x$(printf %02x "${#1}")%s\\0\\0\\0\\0" "$1" >&3 &&
    timeout 30 tr -d "\\0" <&3' _ "$2")"
  echo "$answer"
  [ "$answer" = "$3" ]
}
targets_up() { # Prometheus has scraped every target, and each one is up
  local targets
  targets="$("${COMPOSE[@]}" exec -T prometheus wget -qO- http://127.0.0.1:9090/api/v1/targets)"
  grep -q '"health":"up"' <<<"$targets" && ! grep -qE '"health":"(down|unknown)"' <<<"$targets"
}

echo "Building sam-ui"
"${COMPOSE[@]}" build sam-ui >"$log" 2>&1 || { cat "$log"; exit 1; }

echo "Starting the test stack"
if ! "${COMPOSE[@]}" up -d --wait --wait-timeout 300 >"$log" 2>&1; then
  cat "$log"
  "${COMPOSE[@]}" ps -a
  "${COMPOSE[@]}" logs --tail 40
  exit 1
fi

# With user namespaces (dockerd's userns-remap), docker top shows host uids: a container's root is
# the first uid of dockremap's range in /etc/subuid, and its uid u is that plus u. Only the
# "default" mapping (user dockremap) is supported here.
root_uid=0
if docker info --format '{{json .SecurityOptions}}' | grep -q 'name=userns'; then
  root_uid="$(awk -F: '$1 == "dockremap" { print $2; exit }' /etc/subuid)"
  [[ "$root_uid" =~ ^[1-9][0-9]*$ ]] || {
    echo "User namespaces are on, but /etc/subuid has no range for dockremap (userns-remap \"default\")" >&2
    exit 2
  }
  echo "User namespaces: a container's root is uid $root_uid on the host"
fi
if [ "${EXPECT_USERNS:-no}" = yes ]; then
  is "Docker runs with user namespaces" "$([ "$root_uid" -gt 0 ] && echo yes || echo no)" yes
fi

echo "Every service"
running="$("${COMPOSE[@]}" ps --status running --services | sort | tr '\n' ' ')"
is "all run" "$running" "clamav database grafana node-exporter pocket-id prometheus sam-server sam-ui "
init="$("${COMPOSE[@]}" ps -aq volume-init)"
is "volume-init finished" "$(docker inspect -f '{{.State.Status}} {{.State.ExitCode}}' "$init")" "exited 0"
for s in $running; do
  id="$("${COMPOSE[@]}" ps -q "$s")"
  is "$s: read-only root filesystem" "$(docker inspect -f '{{.HostConfig.ReadonlyRootfs}}' "$id")" true
  is "$s: all capabilities dropped, none added" \
    "$(docker inspect -f '{{json .HostConfig.CapDrop}} {{len .HostConfig.CapAdd}}' "$id")" '["ALL"] 0'
  is "$s: no process runs as root" \
    "$(docker top "$id" -eo pid,uid | awk -v root="$root_uid" 'NR > 1 && ($2 == root || $2 == 0)' | wc -l)" 0
  if [ "$root_uid" -gt 0 ]; then
    is "$s: every process in the user namespace's range" \
      "$(docker top "$id" -eo pid,uid | awk -v root="$root_uid" 'NR > 1 && $2 < root' | wc -l)" 0
  fi
done

echo "Writes go to volumes and tmpfs only"
expect "sam-server can't write to its root filesystem" fail \
  "${COMPOSE[@]}" exec -T sam-server sh -c 'touch /home/jboss/x'
expect "sam-server writes temporary files" ok \
  "${COMPOSE[@]}" exec -T sam-server sh -c 'f=$(mktemp) && rm "$f"'

echo "The stack works"
expect "the SPA through Caddy" ok returns "<app-root" edge sam.localhost /
expect "the API through Caddy" ok returns '"clientId":"sam-ui"' edge sam.localhost /oidc-config.json
expect "the login host (Pocket ID)" ok returns '"issuer":"https://login.localhost"' \
  edge login.localhost /.well-known/openid-configuration
expect "Caddy logs these requests" ok "${COMPOSE[@]}" exec -T sam-ui test -s /var/log/caddy/access.log
# ClamAV knows the EICAR test file, a harmless text every scanner reports; in two parts, so no
# scanner reports this script
eicar='X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-'
eicar+='ANTIVIRUS-TEST-FILE!$H+H*'
expect "ClamAV finds a test virus sent by sam-server" ok \
  clamav_answers sam-server "$eicar" "stream: Eicar-Test-Signature FOUND"
expect "ClamAV passes a clean file" ok clamav_answers sam-server "a march" "stream: OK"
expect "ClamAV has signatures to update" ok "${COMPOSE[@]}" exec -T clamav \
  sh -c 'touch /var/lib/clamav/x && rm /var/lib/clamav/x && ls /var/lib/clamav/main.c?d'
expect "Caddy can't reach ClamAV" fail "${COMPOSE[@]}" exec -T sam-ui nc -z -w 3 clamav 3310
expect "Grafana" ok returns '"database": "ok"' curl -fsS --max-time 10 http://127.0.0.1:3000/api/health
is "sam-server runs on German time" "$("${COMPOSE[@]}" exec -T sam-server date +%z)" "$(TZ=Europe/Berlin date +%z)"
# Prometheus scrapes every 15 seconds; its first round may still be running
for _ in $(seq 1 12); do targets_up && break; sleep 5; done
expect "Prometheus scrapes sam-server, Caddy and the host" ok targets_up

echo "Volumes written by root"
docker run --rm --network none -v "${project}_caddy-data:/d" alpine:3 \
  sh -c 'mkdir -p /d/old && touch /d/old/file' >"$log" 2>&1 || fail "a root-owned file in Caddy's volume"
expect "volume-init runs again, through Caddy's own directories" ok \
  "${COMPOSE[@]}" run --rm -T --no-deps volume-init
is "and hands the file to Caddy" "$("${COMPOSE[@]}" exec -T sam-ui stat -c %u:%g /data/old/file)" "1001:1001"

echo
if [ "$failures" -gt 0 ]; then
  echo "$failures check(s) failed"
  exit 1
fi
echo "All checks passed"
