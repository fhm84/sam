# Updating and Rolling Back

How to bring a running SAM to a newer version, and how to get back when something is wrong. The
server itself: [Production Setup](production-setup.md); the image tags: [Deployment](deployment.md#container-images).

**The one thing to know:** an update can change the database, and there is no way back for that
except a backup. An older server refuses to start on a database that a newer one has changed.

## Before the update

1. **Pick the version and pin it.** `latest` moves with every change on `main`, so you couldn't say
   later what ran before. Set a `sha-<short>` tag as `SAM_IMAGE_TAG` in `.env` (both images carry
   the same tags) and note the old one. If you ran `latest` until now, the commit is in the image:

   ```bash
   docker inspect ghcr.io/fhm84/sam:latest \
     --format '{{index .Config.Labels "org.opencontainers.image.revision"}}'   # its first 7 characters are the tag
   ```

2. **See what changes.** New files in `server/src/main/resources/db/migration/` between the two
   commits mean that the database changes. `.env.example` shows new settings.
3. **Back up**, and check that it worked: `sudo systemctl start sam-backup.service`, then look for
   the new directory in `/var/backups/sam`. Copy it away before the update: the server keeps only
   the newest 7.

## Update

```bash
cd /opt/sam
git pull                                                # the compose file belongs to the version
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d         # waits until sam-server is healthy
```

SAM is down while the server starts. This also updates the other containers whose image changed in the
compose file. **Pocket ID and PostgreSQL have rules of their own**: read
[Pocket ID updates and the major PostgreSQL upgrade](production-setup.md#5-backups-a-second-machine-pulls-from-the-server)
first when their version changes.

## Check

- `docker compose -f docker-compose.prod.yml ps`: every service is up, none unhealthy.
- `docker compose -f docker-compose.prod.yml logs sam-server | grep Migrating` lists the database
  changes of this start. Note them: they decide how you could go back.
- Sign in, search for a piece, open a PDF.

## Going back

| Since the old version | Way back | Lost |
|---|---|---|
| No database change | Set `SAM_IMAGE_TAG` to the old tag, `up -d` | Nothing |
| The database changed | Wait for a fix and update to it, if you can live with the problem until then | Nothing |
| The database changed, and it can't wait | Old tag **and** the backup from before the update (below) | Everything entered since that backup |

How to tell: with only the old tag set, `sam-server` doesn't start, and its log says *Detected
applied migration not resolved locally*. Nothing is damaged then; set the newer tag again and it
runs as before.

**With the backup.** The database volume has to go first: otherwise tables of the newer version
stay behind, and the next update can fail on them. Check that the backup is complete and, if it is
encrypted, that you have the key.

```bash
cd /opt/sam
docker compose -f docker-compose.prod.yml down
docker volume rm <project>_postgres-data                # `docker volume ls` shows the name
git checkout <old commit>                               # the compose file of the old version
# set SAM_IMAGE_TAG to the old tag in .env, then
scripts/backup/restore.sh <backup-dir> --yes            # starts the stack at the end
```

This also puts Pocket ID's data and the files back to that day. `git switch main` before the next
update. Then see
[After a restore](production-setup.md#after-a-restore).

**A last resort without a backup:** if the newer version only *added* tables or columns, the old
server runs with `QUARKUS_FLYWAY_IGNORE_MIGRATION_PATTERNS: "*:future"` in the `environment` of
`sam-server`. If something it needs was removed, it still refuses to start. Remove the setting
with the next update.

*Tested 2026-12 with the published images on a nearly empty database:* the old image after an update
without a database change (starts); after an added column (refuses; starts with the setting); after a
removed column (refuses, also with the setting); on a new database restored from the backup made before
the update (starts with its data, and updates again later). Not tested: the whole way back with
`restore.sh`, Pocket ID and the files.

## Related

- [Production Setup](production-setup.md) — backups, restore, alerts
- [Troubleshooting](../troubleshooting.md) — when something doesn't work
- [Background Jobs and Time Zone](runtime/background-jobs.md) — what a start sets off
- [ADR-0012](decisions/adr-0012-public-images-on-ghcr.md) — how the images are published
