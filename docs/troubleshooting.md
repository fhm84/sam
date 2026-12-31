# Troubleshooting

For whoever runs a SAM instance: find the symptom, then the cause and the way out. Setting up,
updating and restoring have their own pages, linked where they matter. All commands run in the
directory with the compose file (`/opt/sam` in these docs), with this shortcut:

```bash
alias dc='docker compose -f docker-compose.prod.yml'
```

- [Look here first](#look-here-first)
- [SAM doesn't open](#sam-doesnt-open)
- [A container doesn't stay up](#a-container-doesnt-stay-up)
- [Signing in](#signing-in)
- [Someone doesn't see their music](#someone-doesnt-see-their-music)
- [Uploads, scans and AI](#uploads-scans-and-ai)
- [Dates and times are off](#dates-and-times-are-off)
- [Disk and memory](#disk-and-memory)
- [Backups and alerts](#backups-and-alerts)
- [Asking for help](#asking-for-help)

## Look here first

```bash
dc ps -a                              # what runs, what is unhealthy, what exited
dc logs --since 15m sam-server        # also: sam-ui, pocket-id (or keycloak), database
dc exec sam-server curl -s localhost:9000/q/health/ready   # which part is down: storage or database
df -h                                 # a full disk explains many other symptoms
```

With the [alert scripts](architecture/production-setup.md#6-logs-and-alerts) on the server, one
command checks containers, both hosts, certificates, disks and the clock:

```bash
sudo env STATE_FILE= bash scripts/alerts/check.sh
```

- `volume-init` with *Exited (0)* is normal: it runs once at every start.
- When the app only says *Request failed*, the reason is in the log of `sam-server` at that time.
- An update or a change in `.env` just before? Start with
  [Updating and Rolling Back](architecture/updates-and-rollback.md).
- **Don't delete volumes to "start fresh"** (`down -v`, `docker volume rm`): they hold the sheet
  music, the database and the logins. Restarting a container is safe.

## SAM doesn't open

| What the browser shows | Cause | What to do |
|---|---|---|
| Address not found | DNS | Check the records of both hosts ([DNS](architecture/production-setup.md#1-dns)) |
| Timeout, or connection refused | Ports 80/443 closed on the way, or `sam-ui` isn't running. On `up` it starts only once `sam-server` is healthy | `dc ps -a`. If `sam-server` is the problem: [next section](#a-container-doesnt-stay-up). If everything runs: firewall, port forwarding, or a home line without a public IPv4 address ([DNS](architecture/production-setup.md#1-dns)) |
| Certificate warning | Caddy has no certificate yet | `dc logs sam-ui` names the reason. It needs DNS on this server and ports 80 and 443 open from the internet; it tries again by itself |
| ***SAM can't be reached right now*** (before 2027: an empty white page) | The app can't load its login settings: `sam-server` is down, or the browser can't reach the login host | Open `https://<SAM_DOMAIN>/oidc-config.json`. **502:** look at `sam-server`. **An answer:** its `issuerUrl` has to be your login host; open `https://<LOGIN_DOMAIN>` as well |
| *Not Found* under `/q/…`, or under `/admin` on the login host | Intended: neither is open to the internet | [Deployment](architecture/deployment.md#networks-and-container-hardening) |

## A container doesn't stay up

`dc logs --tail 100 <service>` shows the last start. The last *Caused by* usually says most.

| Service | In the log | What to do |
|---|---|---|
| any (`dc up` stops at once) | *required variable … is missing a value* | Fill it in in `.env` ([variables](architecture/deployment.md#environment-variables)) |
| `sam-server` | *password authentication failed for user "sam"* | `DB_PASS` was changed in `.env` only; the database keeps the password from its first start. Set the old one again, or [change both](architecture/production-setup.md#other-secrets) |
| `sam-server` | *Detected applied migration not resolved locally* | An older server on a newer database: [Going back](architecture/updates-and-rollback.md#going-back) |
| `sam-server` | *OIDC Server is not available* | Not why it stopped: it runs without the login host, and nobody can sign in until that answers. Then it recovers without a restart. Normal for a minute or two at the very first start |
| `sam-server` is *unhealthy* | Health answer: `storage` *DOWN*, *AccessDeniedException* | The files belong to the wrong user, for example after copying them by hand. `dc up -d` runs `volume-init`, which hands over the top directory; for the files below it: `docker run --rm -v <project>_sam-data:/data alpine chown -R 185:0 /data` (`docker volume ls` shows the name; [Storage volume](architecture/deployment.md#storage-volume)) |
| `sam-server` is *unhealthy* | Health answer: `storage` *DOWN*, *No space left on device* | [Disk and memory](#disk-and-memory) |
| `pocket-id` | *ENCRYPTION_KEY must be at least 16 bytes long* | `POCKET_ID_ENCRYPTION_KEY` is missing in `.env` |
| `pocket-id` | *failed to decrypt key* | `POCKET_ID_ENCRYPTION_KEY` isn't the one its data was written with. Put the old one back; after a restore it is in that backup's `env` ([Other secrets](architecture/production-setup.md#other-secrets)) |
| `database` | Complains about data of another major version | Go back to the old image, then follow *Major PostgreSQL upgrade* in [Backups](architecture/production-setup.md#5-backups-a-second-machine-pulls-from-the-server) |
| any | *exec format error*, or files missing in the image | An interrupted download, or an image for another processor. Remove the image and `dc pull` again, without interrupting it |

**All data gone after changing Docker's settings?** Switching user namespaces on or off
(`userns-remap`) gives Docker a different data directory, so everything starts empty. The old data
is still there: stop the stack and see
[Deployment](architecture/deployment.md#networks-and-container-hardening).

## Signing in

The login page belongs to the login provider (Pocket ID by default), not to SAM: its messages are in
its log, `dc logs pocket-id`.

| Symptom | Cause | What to do |
|---|---|---|
| *You're not allowed to access this service* | The user is in none of the groups that may use SAM | Add them to `sam-member` in Pocket ID |
| *The redirect_uri … is not registered for this client* | The callback URL in Pocket ID isn't SAM's address | Set it to exactly `https://<SAM_DOMAIN>` ([Pocket ID first setup](architecture/production-setup.md#3-deploy-the-stack)) |
| Signed in, but the menus for librarians or admins are missing | The group is missing or spelt differently | Exactly `sam-music-librarian` and `sam-admin`; then sign out and in again |
| *Login expired* again and again | The server refuses the login: wrong `OIDC_SERVER_URL` or `OIDC_CLIENT_ID`, or a wrong clock | `dc logs sam-server`; `timedatectl` on the server |
| No passkey: new or lost phone | | An admin issues a [login code](architecture/production-setup.md#mail-and-lost-devices) |
| The mail with the login code doesn't arrive | Pocket ID reports it as sent even when sending failed | Its log, then *Send test email* ([Mail](architecture/production-setup.md#mail-and-lost-devices)). Until then, send the code as a link |
| A setting is read-only in Pocket ID | Intended: settings come from `.env` | Change it there, then `dc up -d` |
| Searching for a user in the member form fails | Pocket ID's API key has expired, or its owner is no longer admin. In the log: *User directory call failed* | [New key](architecture/concepts/security.md#memberuser-linking-admin-ui). Without a key, the form takes the user's ID instead |

## Someone doesn't see their music

Usually a setting, not a fault. Check in this order:

1. **Is the login linked to the member?** *Members*, edit the member (admins only). Without the link,
   *My parts* stays empty and *My data* says *No member profile is linked to your login*.
2. **Is the member's status *Active*?** With any other status, their seats don't count.
3. **Do they have a seat in the right ensemble**, with the right instrument, and is it still valid?
   *My parts* goes by the instrument, not by the voice.
4. **Is the collection released to that ensemble**, and is today within its visible dates? This
   decides with `SAM_ACCESS_RELEASED_ONLY=true` ([Releasing](features/collections.md#releasing)).
5. **Does the piece have a part for that instrument, with a file?** *B♭ clarinet* and *clarinet* are
   two instruments if both are in the list.

The other way round, **everyone sees the whole archive**: `SAM_ACCESS_RELEASED_ONLY` isn't on
([First Steps](first-steps.md), step 7).

**A share link doesn't work:** it has expired (the dialog suggests 30 days) or was revoked. Create a
new one ([Shares](features/shares.md)).

## Uploads, scans and AI

| Symptom | Cause | What to do |
|---|---|---|
| *File is too large* | More than 100 MB | Scan with a lower resolution, or split the file |
| *Files of type '…' can't be uploaded* | The type isn't on the list. The content counts, not the file name | Export as PDF, or extend the list ([Documents](features/documents.md#upload)) |
| *File extension does not match detected PDF type* | A PDF without `.pdf` at the end | Rename it |
| *The virus scanner isn't answering right now* | The virus scan is on, but ClamAV isn't there or still starting | *Admin → Configuration* shows its state. `dc ps -a clamav` and its log; after a start it loads its signatures first ([virus scan](architecture/production-setup.md#virus-scan-optional)) |
| *The virus scanner found "…" in the file* | ClamAV found malware in the file. The event log has who uploaded it, and when | Don't pass the file on; get it from its source again |
| *The virus scanner couldn't check the whole file* | The file reached one of ClamAV's limits | Split the file, or raise the limits in `docker/clamav/clamd.conf` |
| Other uploads fail | Often a full disk | `df -h`, then the log of `sam-server` |
| The AI analysis fails | The key is wrong or revoked, the account has no credit left, or the provider is down | The log of `sam-server`, and the provider's account page. A wrong key shows only here, not at the start. Everything can be entered by hand meanwhile |
| A file doesn't open, or a download is broken | The stored file is missing or damaged | *Configuration → Storage integrity → Run check*, as admin, while nobody uploads ([what it finds](architecture/concepts/storage-and-deduplication.md#document-storage)). Upload damaged files again, or take them from a backup |

## Dates and times are off

If a collection appears or disappears an hour or two late, `sam-server` runs on the wrong time zone. A
misspelt `SAM_TIME_ZONE` means UTC, without an error. Compare `dc exec sam-server date` with your
clock ([Time zone](architecture/runtime/background-jobs.md#time-zone)).

## Disk and memory

**Disk full.** See what uses the space before deleting anything:

```bash
df -h
docker system df                 # images, containers, volumes
sudo du -sh /var/backups/sam     # the local backups, the newest 7
docker image ls                  # old SAM images after updates
```

Old images are the safe place to start: `docker image rm <image>`, but keep the running version and
the one before it. Never use `docker system prune --volumes`: while the stack is down, it can take
volumes with your data along.

**`sam-server` restarts on its own.** `dc logs sam-server` shows *OutOfMemoryError*, or
`sudo journalctl -k | grep -i 'out of memory'` lists a killed *java*: it hit its memory limit, most
likely during many large uploads or analyses at once. It comes back by itself. If it happens often, raise the
heap and the limit together ([Memory limits](architecture/production-setup.md#3-deploy-the-stack)).

## Backups and alerts

| Symptom | What to do |
|---|---|
| No new backup in `/var/backups/sam` | `sudo journalctl -u sam-backup.service -n 50`; its line with *ERROR* says why. Then `sudo systemctl start sam-backup.service` |
| *rejects BACKUP_AGE_RECIPIENT* | Post-quantum keys need `age` 1.3 or later, and distributions often ship an older one ([Backups](architecture/production-setup.md#5-backups-a-second-machine-pulls-from-the-server)) |
| *Cannot decrypt … with this key* during a restore | Another key made this backup. Nothing has been changed yet |
| A backup of Pocket ID can't be imported | It was made by a newer version, or by v2: use the matching image (*Pocket ID updates* in [Backups](architecture/production-setup.md#5-backups-a-second-machine-pulls-from-the-server)) |
| Deleted members or revoked links are back | Expected after a restore: [After a restore](architecture/production-setup.md#after-a-restore) |
| An alert came | Its text names the problem; `sudo journalctl -u sam-check.service -n 50` shows more |
| An alert says that reports are missing | The server, its network or Docker is down, or `sam-check.timer` is stopped: `systemctl list-timers 'sam-*'` |

## Asking for help

Open an [issue](https://github.com/fhm84/sam/issues) with what you did, what happened instead, the
version (`dc images sam-server`) and the log lines from that time.
**Issues are public:** remove names, mail addresses, your domain, share links and everything from
`.env` first. For a security problem, follow [SECURITY.md](../SECURITY.md) instead.

## What was tried

*Tested 2026-12 with the published images:* a wrong database password, the login host away and back,
storage without write access and with a full disk, a missing and a changed Pocket ID key, the two
refused sign-ins, and the page *SAM can't be reached right now*. The rest comes from the code, the configuration and the pages
linked here.

## Related

- [Production Setup](architecture/production-setup.md) — the server, backups, alerts, secrets
- [Updating and Rolling Back](architecture/updates-and-rollback.md) — new versions, and the way back
- [Risks & Technical Debt](architecture/risks.md) — known limits
- [Guide for music librarians](user-guide/en/music-librarian.md) — for questions about using SAM
