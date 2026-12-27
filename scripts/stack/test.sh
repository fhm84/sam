#!/usr/bin/env bash
# Tests the hardening of docker-compose.prod.yml on a throwaway stack with the profiles pocket-id
# and monitoring, under its own project name and with its own volumes: every service starts, none
# runs a process as root or keeps a capability, every root filesystem is read-only, and the stack
# still works (the SPA and the API through Caddy, the login host, Grafana, Prometheus' targets).
# Also checks that volume-init hands volumes written by root to their service. With user
# namespaces (dockerd's userns-remap; EXPECT_USERNS=yes requires them), "root" is the namespace's
# root. Everything is removed afterwards. Run by CI (.github/workflows/scripts.yml).
#
#   scripts/stack/test.sh
#
# Needs Linux (or WSL) with bash, Docker with the compose plugin, and curl. Ports 80, 443 and
# 127.0.0.1:3000 must be free. Builds the sam-ui image from this checkout under a tag of its own
# and pulls sam-server's published image (SAM_IMAGE_TAG, default latest).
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
COMPOSE_PROFILES=pocket-id,monitoring
POCKET_ID_ENCRYPTION_KEY=$(head -c 32 /dev/urandom | base64)
GRAFANA_ADMIN_PASSWORD=test-$RANDOM$RANDOM
SAM_IMAGE_TAG=${SAM_IMAGE_TAG:-latest}
EOF
# The sam-ui image of this checkout, without replacing a local copy of the published one
cat >"$work/compose.yml" <<EOF
services:
  sam-ui:
    image: $ui_image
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
targets_up() { # Prometheus has scraped every target, and each one is up
  local targets
  targets="$("${COMPOSE[@]}" exec -T prometheus wget -qO- http://127.0.0.1:9090/api/v1/targets)"
  grep -q '"health":"up"' <<<"$targets" && ! grep -qE '"health":"(down|unknown)"' <<<"$targets"
}

echo "Building sam-ui"
"${COMPOSE[@]}" build sam-ui >"$log" 2>&1 || { cat "$log"; exit 1; }

up() { "${COMPOSE[@]}" up -d --wait --wait-timeout 300 >"$log" 2>&1; }
# On GitHub's runners port 443 is now and then already in use, by what is unknown: name the
# holder and try once more. Every other failure counts at once.
start_stack() {
  up && return 0
  grep -q 'address already in use' "$log" || return 1
  echo "A port is in use:"
  grep 'address already in use' "$log"
  echo "Sockets on the stack's ports (every state, not only listening):"
  # With sudo where it needs no password: only root sees other users' processes
  "${as_root[@]}" ss -Hatunp '( sport = :80 or sport = :443 or sport = :3000 )' || true
  echo "Containers with published ports:"
  docker ps -a --format '{{.Names}}  {{.Status}}  {{.Ports}}' || true
  echo "Trying once more"
  sleep 5
  up
}
as_root=()
if sudo -n true 2>/dev/null; then as_root=(sudo -n); fi

echo "Starting the test stack"
if ! start_stack; then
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
is "all run" "$running" "database grafana node-exporter pocket-id prometheus sam-server sam-ui "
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
expect "Grafana" ok returns '"database": "ok"' curl -fsS --max-time 10 http://127.0.0.1:3000/api/health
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
