#!/usr/bin/env bash
# CI only: restarts the runner's Docker with user namespaces (userns-remap "default": dockerd
# creates the user dockremap and its /etc/subuid range), keeping the rest of its daemon.json.
set -euo pipefail

config=/etc/docker/daemon.json
current="$(sudo cat "$config" 2>/dev/null || true)"
sudo mkdir -p /etc/docker
jq '. + {"userns-remap": "default"}' <<<"${current:-"{}"}" | sudo tee "$config" >/dev/null
sudo systemctl restart docker
for _ in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
docker info --format '{{json .SecurityOptions}}' | grep -q 'name=userns' || {
  echo "Docker did not start with user namespaces" >&2
  exit 1
}
grep '^dockremap:' /etc/subuid
