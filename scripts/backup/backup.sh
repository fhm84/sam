#!/usr/bin/env bash
# Nightly SAM backup: the SAM database, the active OIDC provider's data (Pocket ID's own export, or
# Keycloak's database), the sheet music files and .env.
# Writes a timestamped directory under $BACKUP_DIR and prunes old ones; a second machine (e.g. a NAS) pulls
# the result (see docs/architecture/production-setup.md). Run as root via the systemd timer.
#
#   BACKUP_DIR            target directory        (default /var/backups/sam)
#   BACKUP_KEEP           local backups to keep   (default 7)
#   BACKUP_GROUP          optional group that may read the backups (e.g. sam-backup)
#   ENV_FILE              env file for compose    (default <repo>/.env)
#   BACKUP_AGE_RECIPIENT  age public key(s), separated by commas or spaces; here or in the env
#                         file. Every file of the backup is then encrypted to them (<name>.age)
#                         and only the matching private key, which is not on this machine,
#                         opens it. Needs the `age` command; post-quantum keys (age1pq1…, from
#                         `age-keygen -pq`, recommended) need age 1.3 or later.
set -euo pipefail

# ROOT, ENV_FILE and setting()
. "$(dirname "${BASH_SOURCE[0]}")/../alerts/lib.sh"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/sam}"
KEEP="${BACKUP_KEEP:-7}"
COMPOSE=(docker compose -f "$ROOT/docker-compose.prod.yml" --env-file "$ENV_FILE")

stamp="$(date +%Y-%m-%d_%H%M%S)"
tmp="$BACKUP_DIR/.tmp-$stamp"
final="$BACKUP_DIR/$stamp"
# Two runs in the same second: the rename below would otherwise move this one into the other
if [ -e "$final" ] || [ -e "$tmp" ]; then
  echo "ERROR: a backup named $stamp exists already; run again" >&2
  exit 1
fi

# Before any work: a wrong key or a missing `age` must not show up after the dumps are taken
age_args=()
recipients="$(setting BACKUP_AGE_RECIPIENT)"
for r in ${recipients//,/ }; do age_args+=(-r "$r"); done
if [ ${#age_args[@]} -gt 0 ]; then
  command -v age >/dev/null || { echo "ERROR: BACKUP_AGE_RECIPIENT is set, but the age command is missing" >&2; exit 1; }
  # age's own reason: an invalid key, a post-quantum key (age1pq1…) for an age older than 1.3,
  # or post-quantum and classic keys mixed (age refuses: the file would not be quantum-safe)
  if ! reason="$(age "${age_args[@]}" 2>&1 </dev/null >/dev/null)"; then
    echo "ERROR: age $(age --version) rejects BACKUP_AGE_RECIPIENT: $(sed -n 's/^age: error: //p' <<<"$reason" | head -n 1)" >&2
    # age before 1.3 takes age1pq1… for a plugin's key and asks for a plugin instead
    echo "       Post-quantum keys (age1pq1…) need age 1.3 or later, and can't be mixed with classic ones." >&2
    exit 1
  fi
else
  echo "NOTE: BACKUP_AGE_RECIPIENT is not set, the backup stays unencrypted" >&2
fi

mkdir -p "$BACKUP_DIR"
# One run at a time, so that a temporary directory found here belongs to no running backup. The
# kernel drops the lock with the process, also after a crash.
exec 9<"$BACKUP_DIR"
flock -n 9 || { echo "ERROR: another backup is running" >&2; exit 1; }
# Left by a run that a power cut or a kill ended before its trap: may hold unencrypted dumps
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '.tmp-*' -exec rm -rf {} +

mkdir "$tmp"
trap 'rm -rf "$tmp"' EXIT # no-op after the final rename; cleans up a failed run
umask 077

dump() { # <service> <output file>
  "${COMPOSE[@]}" exec -T "$1" sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' >"$2"
}

# Services of the active provider (COMPOSE_PROFILES in .env). Decided by configuration, not by what
# runs: a stopped keycloak-db must fail the backup, not drop out of it.
services="$("${COMPOSE[@]}" config --services)"
files=(sam_music.dump)

echo "Dumping databases"
dump database "$tmp/sam_music.dump"
if grep -qx keycloak-db <<<"$services"; then
  dump keycloak-db "$tmp/keycloak.dump"
  files+=(keycloak.dump)
fi
if grep -qx pocket-id <<<"$services"; then
  # Pocket ID's own export: a consistent ZIP of its database and uploads, taken while it runs
  echo "Exporting Pocket ID"
  # As the container's user, which owns the data Pocket ID keeps owner-only: since v3 Pocket ID
  # never switches users, and its image has no shell to ask the volume with
  "${COMPOSE[@]}" exec -T pocket-id /app/pocket-id export -p - >"$tmp/pocket-id.zip"
  [ "$(head -c 2 "$tmp/pocket-id.zip")" = PK ] || { echo "ERROR: pocket-id.zip is not a ZIP file" >&2; exit 1; }
  files+=(pocket-id.zip)
fi

echo "Archiving sheet music files"
"${COMPOSE[@]}" run --rm -T --no-deps backup-files czf - -C /data . >"$tmp/sam-data.tar.gz"

# .env holds the secrets needed to bring the stack back up
install -m 600 "$ENV_FILE" "$tmp/env"

echo "Verifying"
files+=(sam-data.tar.gz)
for f in "${files[@]}"; do
  [ -s "$tmp/$f" ] || { echo "ERROR: $f is missing or empty" >&2; exit 1; }
done
gzip -t "$tmp/sam-data.tar.gz"
files+=(env)

if [ ${#age_args[@]} -gt 0 ]; then
  # After the checks above, which need the plain files. They only ever exist in the temporary
  # directory, on the disk that holds the live data anyway.
  echo "Encrypting"
  for f in "${files[@]}"; do
    age "${age_args[@]}" -o "$tmp/$f.age" "$tmp/$f"
    rm "$tmp/$f"
  done
  files=("${files[@]/%/.age}")
fi
# Over the files as stored: a copy can be checked without the private key
(cd "$tmp" && sha256sum "${files[@]}" >SHA256SUMS)

if [ -n "${BACKUP_GROUP:-}" ]; then
  chgrp -R "$BACKUP_GROUP" "$tmp"
  chmod 750 "$tmp"
  chmod 640 "$tmp"/*
fi

# Onto the disk before the rename: otherwise a power cut soon after can leave a backup that looks
# complete but has empty files
sync "$tmp"/* "$tmp"
# Atomic: a puller never sees a half-written backup. -T: fail rather than move into an
# existing directory of the same name
mv -T "$tmp" "$final"
sync "$BACKUP_DIR"
echo "Backup written to $final"

# Prune: keep the newest $KEEP (timestamped names sort chronologically)
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20*' | sort | head -n -"$KEEP" | xargs -r rm -rf
