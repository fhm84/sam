# Production Setup

Checklist for running SAM on a single Linux server (a small VPS or a home server).
Examples use `sam.example.org` for the app and `login.example.org` for the login provider
(Pocket ID by default, or Keycloak) — replace them with your own hostnames. Container details:
[Deployment](deployment.md); edge proxy: [ADR-0010](decisions/adr-0010-caddy-edge-proxy.md).

## What you need

| Item | Notes |
|------|-------|
| Server | Linux (Debian/Ubuntu LTS), root access, Docker + Compose plugin. **4 GB RAM is the practical minimum, 8 GB is comfortable**; 2+ vCPU; disk for the scans (a few hundred pieces is roughly 1–4 GB) |
| Domain | Two DNS names pointing at the server: one for the app, one for the login provider |
| Public IPv4 | With a home server, check you have a real public IPv4 (not carrier-grade NAT / DS-Lite), or publish through a tunnel instead of forwarding ports |
| LLM key | `OPENAI_API_KEY` for document classification (set a spending limit in the provider's dashboard) |
| Backup target | A second machine (for example a NAS) that can pull over SSH; see step 5 |

If the server is rented, sign the provider's data processing agreement (AVV/DPA) and
prefer an EU region — SAM stores musicians' contact data.

## 1. DNS

Add two **A records** (TTL 300–3600) to the server's IPv4 address:

- `sam.example.org` (app)
- `login.example.org` (login: Pocket ID or Keycloak)

Create them as plain DNS records. If the domain also has a website on shared web hosting,
do **not** create the names as hosting/control-panel subdomains — that would create a
website there instead of pointing at your server. Existing records (website, MX, SPF)
stay untouched. If the zone has CAA records, they must allow `letsencrypt.org`.

## 2. Harden the server

- Firewall: allow only 22, 80, 443.
- SSH by key only, no root password login.
- Enable automatic security updates.
- Add a 2 GB swapfile as an OOM safety net.
- Install Docker from Docker's own apt repository (includes the Compose plugin).
- Before the stack's first start, turn on user namespaces: `"userns-remap": "default"` in `/etc/docker/daemon.json`, then restart Docker, and check that `dockremap`'s range in `/etc/subuid` and `/etc/subgid` overlaps no other user's. Root in a container is then no root on the host ([Deployment](deployment.md#networks-and-container-hardening)); switching later means moving the data.
- Optional: disk encryption, decided before installing (below).

### Disk encryption (optional)

The Docker volumes hold the sheet music, the databases and Pocket ID's data in plain form; `.env` holds every secret. The [backups](#5-backups-a-second-machine-pulls-from-the-server) are encrypted on their own, the server's disk isn't. Encrypting it is an extra layer, not a replacement for anything else here:

| It protects against | It doesn't protect against |
|---|---|
| A disk that leaves your hands: a repair, a returned or sold disk, a disposal | Anyone on the running server: the disk is unlocked while it runs |
| A stolen machine, **if** it can't unlock itself (see the options below) | Copies the app hands out: downloads, share links |
| Provider-side copies of a rented server's disk, if you hold the key | The backups: they have their own [age key](#5-backups-a-second-machine-pulls-from-the-server) |

**Rented server:** turn on the provider's volume or disk encryption if it offers one (often an option when the volume is created). The provider then usually holds the key, so it protects against lost or discarded disks in the data centre, not against the provider. Full-disk encryption with your own key needs a custom install and someone to unlock it after every reboot, as below.

**Own hardware:** LUKS for the whole disk, chosen in the installer (Debian: *Guided – use entire disk and set up encrypted LVM*; the swapfile then sits on the encrypted disk as well). Adding it afterwards means reinstalling, so decide first. The question is who unlocks the disk after a reboot or a power cut:

| Unlock | After a power cut | A thief who takes the whole machine |
|---|---|---|
| Passphrase over SSH during boot (`dropbear-initramfs`) | Waits until you log in and type it: the app stays down until then | Gets nothing |
| A key server on your network ([Clevis](https://github.com/latchset/clevis) with Tang, for example on the NAS) | Unlocks by itself while the key server answers | Gets nothing, unless the key server goes too |
| The machine's TPM (`systemd-cryptenroll --tpm2-device=auto`; check that your distribution's initramfs supports it) | Unlocks by itself | Boots it, so only the login and the firewall stand in the way |

Keep the LUKS passphrase in the password manager as well: TPM and key server can fail (a firmware update, a new board, a lost NAS), and without the passphrase the data is gone; the backups are then the only copy. [In-app encryption](../plans/storage-encryption.md) (planned, [ADR-0011](decisions/adr-0011-stored-document-encryption.md)) would protect the sheet music on any disk and in any bucket, but not the databases.

## 3. Deploy the stack

1. Copy the repo (or at least `docker-compose.prod.yml`, `docker/`, for Keycloak `keycloak/prod/`, and for the monitoring profile `monitoring/`) and a filled-in `.env` (from `.env.example`) to the server. Generate every `changeme` with `openssl rand -hex 24` (`POCKET_ID_ENCRYPTION_KEY`: `openssl rand -base64 32`; later it changes only as described under [Other secrets](#other-secrets)).
2. Set `SAM_DOMAIN`, `LOGIN_DOMAIN` and `ACME_EMAIL`. Choose the login provider with `SAM_OIDC_PROVIDER` (`pocket-id`, the default, or `keycloak`) and fill in only that provider's section of `.env`. `COMPOSE_PROFILES=${SAM_OIDC_PROVIDER}` (already in `.env.example`) makes compose start only that provider. With Keycloak, `OIDC_SERVER_URL` must be `https://<LOGIN_DOMAIN>/realms/sam`; Pocket ID's issuer is the login host itself, which is the default.
3. `docker compose -f docker-compose.prod.yml pull` fetches the published images (no registry login needed; optionally pin `SAM_IMAGE_TAG`, see [Deployment](deployment.md)). Then `docker compose -f docker-compose.prod.yml up -d`. To update later, and to go back: [Updating and Rolling Back](updates-and-rollback.md). The `sam-ui` service (Caddy, `docker/Caddyfile`) is the only published service; it fetches the certificates once DNS resolves and ports 80/443 are open. It proxies the login host to the active provider (both answer as `oidc:8080` on the internal network) and answers `/admin` there with 404, so Keycloak's admin console and admin API are reachable only through an SSH tunnel to the server.
4. On the very first start `sam-server` may fail to reach the provider's issuer before Caddy has its certificate; the restart policy retries automatically, so give it a minute or two before investigating.
5. Set up the provider (below).
6. Optional: the band's logo and name. Put the files into `branding/` next to the compose file (readable by everyone, `chmod a+r`), set `SAM_BRANDING_NAME` / `SAM_BRANDING_LOGO=/branding/<file>` (and `SAM_BRANDING_PRINT_LOGO` for an SVG logo) in `.env`, and run `up -d`. See [Band Branding](../features/branding.md).

**Pocket ID first setup.** Do step 1 right after the first start: until an admin exists, whoever opens the setup page first becomes admin.

1. Open `https://<LOGIN_DOMAIN>/setup` and create your admin account with a passkey.
2. *Settings → Administration → User Groups*: create `sam-admin`, `sam-music-librarian` and `sam-member` (exactly these names: the first two grant SAM's roles, `sam-member` lets everyone else sign in, because `sam-ui` admits only these three groups).
3. *OIDC Clients → Add*: name `SAM`, **public** client, custom client ID `sam-ui` (or set `OIDC_CLIENT_ID` to the generated one), callback URL and logout callback URL `https://<SAM_DOMAIN>`; then allow only the three groups above.
4. For the bulk import with the `cli`: an OIDC client with custom ID `sam-cli` (confidential; note its secret), and under *APIs* an API with resource `urn:sam:api`, a permission `music_librarian`, and client access for `sam-cli` with that permission.
5. Optional: an API key for the musician–user search (*My account → Developers → API keys → Manage → Create API key*, permissions *Custom* with only *Users: Read*, a long expiry), set as `SAM_OIDC_POCKET_ID_API_KEY` (see [security](concepts/security.md) for what it can do and how to rotate it).
6. Create the users, put them into the groups, and send each a login code (*Users*, then the user's menu) to register their passkey.

Pocket ID takes its application settings from the compose file and `.env` (`UI_CONFIG_DISABLED`), so its admin UI shows them read-only; change them in `.env` and run `up -d`. Logos and images stay editable in the UI. Settings changed in the admin UI before this was introduced are no longer used: carry them over to `.env` first.

**Keycloak** imports `keycloak/prod/sam-realm.json` on first boot only: roles, the `sam-ui` / `sam-backend` / `sam-cli` clients (secrets and redirect URI filled from `.env`), and the two service accounts. It deliberately has **no dev users, no dev passwords, no localhost redirect URIs** (unlike `keycloak/sam-realm.json`, which is dev-only).

**Memory limits** (`mem_limit` in the compose file, sized for an 8 GB host; idle usage measured locally):

| Service | Limit | Measured idle |
|---|---|---|
| sam-server (JVM heap 128 MB–1 GB) | 1.5 GB | about 250–300 MB |
| SAM Postgres | 768 MB | about 50 MB |
| sam-ui (Caddy edge + SPA) | 256 MB | under 30 MB |
| Pocket ID (default provider) | 256 MB | about 20 MB |
| Keycloak (heap up to 768 MB; `keycloak` profile only) | 1.25 GB | about 600 MB |
| Keycloak Postgres (`keycloak` profile only) | 384 MB | about 50 MB |
| ClamAV (`antivirus` profile only) | 2 GB | about 1.1 GB |
| Prometheus, Grafana, node-exporter (`monitoring` profile only) | 384 + 512 + 64 MB | about 30 + 220 + 10 MB |

With Pocket ID the limits add up to about 2.8 GB (with Keycloak: about 4.2 GB), leaving the rest of an 8 GB host for the OS, page cache and the optional monitoring stack (another 0.7 GB; `monitoring` profile, see [Monitoring](../../monitoring/CLAUDE.md)) and the [virus scan](#virus-scan-optional) (another 2 GB). On a 4 GB host, lower the `sam-server` heap (`JAVA_TOOL_OPTIONS`) and skip both. `sam-server` exits on out-of-memory (`ExitOnOutOfMemoryError`) so the restart policy brings it back. Not yet load-tested: heavy PDF classification during a bulk import is the likeliest memory peak, so watch `docker stats` during the first imports.

**Known gaps:**

- Keycloak has no SMTP configured: its "forgot password" mails don't work, so admins set passwords in the console. (Pocket ID: see [Mail and lost devices](#mail-and-lost-devices).)
- Keycloak's admin console: reach it through an SSH tunnel, for example a temporary `ports: ["127.0.0.1:8180:8080"]` on the `keycloak` service plus `ssh -L 8180:localhost:8180 <server>`, then `http://localhost:8180/admin`.
- Verified locally: the Caddyfile validates; with internal certificates (`*.localhost`), Caddy's login host reaches Pocket ID and Keycloak (healthy; issuer `https://<LOGIN_DOMAIN>` and `…/realms/sam`) and answers `/admin` with 404; `sam-server` in production mode accepts Pocket ID user tokens (roles from userinfo) and the `cli` token, and searches users with the API key; backup and restore run with Pocket ID. Not verified: Caddy's certificate issuance and the full stack against real DNS.

### Virus scan (optional)

ClamAV can check every uploaded file, so SAM doesn't hand an infected one to the musicians
([ADR-0024](decisions/adr-0024-virus-scan.md)). It needs about 1.1 GB of memory all the time, so an
8 GB server. In `.env`:

```bash
COMPOSE_PROFILES=${SAM_OIDC_PROVIDER},antivirus   # starts ClamAV
SAM_ANTIVIRUS_ENABLED=true                        # makes SAM use it
```

Then `docker compose -f docker-compose.prod.yml up -d`. The compose file mounts ClamAV's settings
from `docker/clamav/`, so that directory has to be next to it. *Admin → Configuration* in SAM shows
whether uploads are scanned, whether ClamAV answers, and how old its signatures are.

- **Set both or neither.** With the switch but without ClamAV, every upload is refused; with ClamAV
  but without the switch, nothing is scanned.
- **Afterwards, scan what is already stored:** *Admin → Configuration → Stored files → Check files*.
  It runs in the background and needs about half a second for a file of 2 MB, so an archive of
  thousands takes a while; after a restart of SAM, start it again. From then on it runs by itself on
  the 1st of each month at 01:30 (`SAM_ANTIVIRUS_STORED_FILES_CRON`), as new signatures find malware
  in old files.
- **An infected stored file** is only reported: on the Configuration page, with the pieces it is
  used in, in the log, and as an [alert](#6-logs-and-alerts) until it is gone, for a week at most.
  Don't open it; delete it in SAM and get it from its source again. Backups still hold it until they
  expire. A file you keep as a false alarm is reported again after the next scan.
- **An infected upload** is refused with the name of what was found, and isn't stored. Check the
  computer it came from. If you are sure it is a false alarm, get the file from its source again or
  print it to a new PDF.
- **"The virus scanner isn't answering":** all uploads are refused. Look at `docker
  compose … ps clamav` and its logs; after a start it needs up to a minute to load its signatures.
  Reading and downloading go on meanwhile.
- **Signatures** update themselves once a day and need an outgoing HTTPS connection
  (`database.clamav.net`). Uploads wait about 10 seconds while they load. The Configuration
  page and the [alerts](#6-logs-and-alerts) say so when they are older than a week. They live on
  the volume `clamav-data`, which needs no backup.
- **Larger uploads:** when you raise `QUARKUS_HTTP_LIMITS_MAX_BODY_SIZE`, raise the limits in
  `docker/clamav/clamd.conf` with it.
- **Not covered:** PDFs that need a password to open. ClamAV can't look inside, so they are accepted.

### Mail and lost devices

**Mail setup** (optional, but saves handing out links). Use a dedicated mailbox, for example `sam@<your domain>` at your mail provider, and check that the domain's SPF and DKIM records cover the provider's mail servers, or login codes land in spam.

1. Fill in the `SMTP_*` settings in `.env` (port 587 with `starttls`, or 465 with `tls`), set `POCKET_ID_EMAIL_LOGIN_CODES=true` (Pocket ID's mail switch: without it, it sends no mail at all, not even the test mail) and run `docker compose -f docker-compose.prod.yml up -d`.
2. In Pocket ID: *Settings → Application Configuration → Email → Send test email*. It goes to your own address and reports SMTP errors directly.
3. Email login codes only once it arrives: Pocket ID reports a login code as sent even when the mail fails (only its log shows the error). If it doesn't arrive and you can't fix it right away, set the switch back to `false`.

Pocket ID's mails are in English only, whatever language its pages show ([pocket-id#1792](https://github.com/pocket-id/pocket-id/issues/1792)). The login code mail comes from the app name ("SAM") with the subject "Your SAM login code"; its link opens a page with the code filled in, where the member taps *Sign in*. The [user guide](../user-guide/README.md) walks through it.

**Sign-in notifications**: with mail on, Pocket ID mails a member who signs in from a browser it doesn't recognize, with location, IP, device and time. Each member chooses under *My account → Preferences* (also never, or on every sign-in); the default is the unrecognized browser. Unlike Pocket ID v2, a new IP address alone (phones on mobile data, home lines) doesn't trigger it.

**New member, lost or new phone.** Members sign in with a passkey; without one, an admin issues a login code (*Settings → Administration → Users*, the user's menu, *Login code*):

- **By mail** (with `POCKET_ID_EMAIL_LOGIN_CODES=true`): the member gets a code and a sign-in link, valid for 15 minutes. Send it when they can act on it.
- **As a link**: choose a validity, copy the link and send it by any channel (messenger, in person).

The member opens it, is signed in, and is asked to set up a passkey (if they skip that, they can add one later under *My account*). After a lost or stolen phone, they also delete that phone's passkey there. Members can't request a code themselves ([#222](https://github.com/fhm84/sam/issues/222)): whoever controls a mailbox would otherwise control the account.

**Taking access away.** SAM checks a login's groups with Pocket ID at least every 1–1.5 minutes, so:

| In Pocket ID | Effect in SAM |
|---|---|
| Remove a group (`sam-admin`, `sam-music-librarian`) | The role is gone within about 1.5 minutes |
| **Delete the user** | No access within about 1.5 minutes |
| **Disable the user** | No access within about 1.5 minutes (since Pocket ID v3) |
| *Sign out everywhere* (admin, on the user's page) | Signed out of SAM on every device within about 1.5 minutes; they can sign in again |
| End a single session (*My account → Activity → Devices*) | None: SAM stays signed in there until its tab is closed ([Security](concepts/security.md), *Login lifetime*) |

Someone who leaves: delete or disable their user. A lost or stolen phone: *Sign out everywhere*, and delete that phone's passkey. If it can't wait 1.5 minutes, also restart `sam-server`, which empties the cache. Setting a member to *former* in SAM ends their link to the login, not the login itself.

## 4. Go-live check

- `https://<SAM_DOMAIN>` loads and redirects to the provider's login for sign-in.
- Pocket ID: put your admin account into `sam-admin` (and `sam-music-librarian`) and sign in to SAM with it.
- Keycloak: open the admin console through the SSH tunnel (see above) as the bootstrap admin, switch to the `sam` realm, create your own user and assign the `admin` (and `music_librarian`) role. Then use that user, not the bootstrap account.
- For the bulk import, configure the `cli` with the `sam-cli` secret from `.env` (see `migration/README.md`, "Authentication") and import the scanned archive from your own machine (see `cli/README.md`).
- Entering an archive from scratch: [First Steps](../first-steps.md).
- After the import, and once after updating an archive that already held files, run *Configuration → Storage integrity → Run check* as admin while nobody uploads. Damaged files (uploaded before the temp-file fix) need to be uploaded again; files without a document and old `.tmp` leftovers can be deleted on the server after a look ([storage](concepts/storage-and-deduplication.md#document-storage)).

### Privacy policy note

SAM stores personal data, so the ensemble's privacy policy should say so before real members log in. [Privacy](../privacy.md) has a template, lists what SAM stores and sends to the AI provider, and what to settle before (data processing agreements, how long backups are kept). Link the policy from SAM with `SAM_BRANDING_PRIVACY_URL` (and the imprint with `SAM_BRANDING_IMPRINT_URL`) in `.env`.

## 5. Backups (a second machine pulls from the server)

```mermaid
flowchart LR
    subgraph server ["Server"]
        data["SAM database<br/>login provider's data<br/>sheet music files<br/>.env"]
        script["backup.sh<br/>nightly at 03:00"]
        dir[("/var/backups/sam<br/>newest 7 backups")]
        data --> script
        script -->|"encrypted with the<br/>age public key"| dir
    end
    subgraph second ["Backup machine"]
        copy[("its own, longer history")]
    end
    key(["age private key<br/>kept away from the server"])
    restore["restore.sh<br/>on the server or a new one"]
    dir -->|"pulled over SSH<br/>(read-only key)"| copy
    dir --> restore
    copy --> restore
    key -. "opens the backup" .-> restore
```

The backup machine **pulls**; the server never has credentials for it. A compromised server therefore cannot delete or encrypt the backup history, and no VPN or open port on the backup machine's network is needed (it only makes outbound SSH connections).

**On the server** — `scripts/backup/backup.sh`, run nightly at 03:00 by a systemd timer:

- Dumps the Postgres databases (`sam_music`, and `keycloak` with the Keycloak profile), exports Pocket ID's data with its own `pocket-id export` (`pocket-id.zip`: users, passkeys, groups, clients; consistent while it runs), archives the sheet music files (`sam-data` volume) and copies `.env`, into `/var/backups/sam/<timestamp>/` with a `SHA256SUMS` file. The directory is renamed into place only when complete, so a puller never sees a half-written backup, and only once its files are flushed to the disk, so a power cut right after a run doesn't damage it. A run cut off by a power failure leaves a `.tmp-…` directory, which the next run removes; that night's backup is missing.
- Keeps the newest 7 backups locally; the backup machine keeps its own longer history.
- `.env` contains secrets, so the backup directory is readable only by root and the `sam-backup` group.
- **Encryption (recommended; required for any copy outside your own machines):** with `BACKUP_AGE_RECIPIENT` set, every file of the backup is encrypted with [age](https://age-encryption.org/) to that public key and stored as `<name>.age`. `SHA256SUMS` covers the encrypted files, so a copy can be checked without the key. Without the setting the backup holds the databases, the files and `.env` in plain form, and the script says so on every run.
- **Use a post-quantum key** (`age-keygen -pq`, public key `age1pq1…`): a backup encrypted to a classic `age1…` key could be decrypted by a future quantum computer, by anyone who keeps a copy until then ("harvest now, decrypt later"; see age's [post-quantum notes](https://age-encryption.org/pq-warning)). Post-quantum keys need **age 1.3 or later** wherever a backup is encrypted or opened. Debian 13 and Ubuntu 24.04 package older versions, so install the release. age refuses to mix post-quantum and classic keys in one file: several recipients must all be post-quantum.

```bash
# On your own computer, not on the server: create the key pair (age 1.3 or later)
age-keygen -pq -o sam-backup-key.txt      # prints the public key (age1pq1…)
# Keep sam-backup-key.txt in a password manager and nowhere near the server.

# On the server (amd64): age from its release, the version and checksum the CI workflow
# .github/workflows/scripts.yml tests with
cd /tmp
curl -fsSLO https://github.com/FiloSottile/age/releases/download/v1.4.0/age-v1.4.0-linux-amd64.tar.gz
echo "63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd  age-v1.4.0-linux-amd64.tar.gz" | sha256sum -c -
tar xzf age-v1.4.0-linux-amd64.tar.gz
sudo install -m 755 age/age age/age-keygen /usr/local/bin/   # found before /usr/bin, also by systemd
sudo apt remove age 2>/dev/null; hash -r; age --version     # drop an older packaged age

echo 'BACKUP_AGE_RECIPIENT=age1pq1…' >> /opt/sam/.env   # the public key; several: comma-separated
sudo systemctl start sam-backup.service                 # the new backup holds only *.age files
```

The server can then write backups but not read them: whoever copies them, or takes over the server later, gets nothing out of them. **Without the private key the backups are worthless**, so keep it in two places (a second recipient, for example a second person's post-quantum key, is a simple way) and prove it with a restore test. Backups made before the setting stay unencrypted until they are pruned. To change the key, or if it may have leaked, see [Rotating the backup key](#rotating-the-backup-key).

```bash
# one-time setup on the server (repo checked out at /opt/sam, see step 3)
sudo useradd --system --create-home --shell /bin/bash sam-backup
sudo install -d -m 750 -g sam-backup /var/backups/sam
sudo cp /opt/sam/scripts/backup/systemd/sam-backup.* /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now sam-backup.timer
sudo systemctl start sam-backup.service   # run once now, then check /var/backups/sam
```

**On the backup machine** (for a NAS: its task scheduler or cron) — a nightly task at about 04:00, running as a user with its own SSH key:

```bash
rsync -a --exclude='.tmp-*' -e "ssh -i ~/.ssh/sam_backup -o IdentitiesOnly=yes" \
  sam-backup@sam.example.org:/var/backups/sam/ /path/to/backups/sam/
```

- No `--delete`: the backup machine keeps backups after the server has pruned them. Prune its copy yourself (for example keep 30 dailies and a few monthlies).
- Put the backup user's **public** key in `/home/sam-backup/.ssh/authorized_keys` on the server, restricted to read-only rsync: `restrict,command="rrsync -ro /var/backups/sam" ssh-ed25519 AAAA… backup`. (`rrsync` ships with the `rsync` package; on Debian/Ubuntu it may need to be enabled or copied from the package docs.) In that case use `sam-backup@…:/` as the source path.

**Restore** — `scripts/backup/restore.sh <backup-dir> --yes` (for an encrypted backup with `BACKUP_AGE_IDENTITY=/path/to/sam-backup-key.txt` in front and `age` installed, 1.3 or later for a post-quantum key; it first checks that the key opens every file) verifies the checksums, stops the app, replaces the databases in the backup, Pocket ID's data (`pocket-id import`, if the backup has it) and the files, and starts the stack again. On a fresh server, first do steps 2 and 3 (up to a running stack), copy a backup directory over from the backup machine, then run it. The server's `.env` is in the backup too (`env`, or `age -d -i sam-backup-key.txt <backup-dir>/env.age > .env`). Delete the key file from the server afterwards. **Restore test:** do it once before go-live on a scratch machine, and again now and then.

#### After a restore

A restore brings back the state of that night, and with it things that were removed since. Go through what happened after the backup was made:

- **Erased members** are back, and so are deleted users at Pocket ID, who can sign in again: delete both again. (Keep a note of deletions with their dates, but no more than needed, for example the user ID.) Members whose retention period is over are erased by the next nightly run.
- **Revoked share links** work again: revoke them again.
- **Lost phones**: passkeys deleted since are valid again.
- **Rotated secrets**: Pocket ID's client secrets and API keys are the old ones again, and `POCKET_ID_ENCRYPTION_KEY` has to be the one from that backup ([Other secrets](#other-secrets)).
- What was entered or uploaded since is missing.

**Opening a backup by hand** — to look into an encrypted backup without restoring it, or to check that the private key works, on any computer that has the key file and `age` 1.3 or later (Debian/Ubuntu: the release as above, their packages are older; macOS: `brew install age`; Windows: `winget install FiloSottile.age`):

```bash
age -d -i sam-backup-key.txt -o sam_music.dump sam_music.dump.age   # one file
for f in *.age; do age -d -i sam-backup-key.txt -o "${f%.age}" "$f"; done   # all of them

pg_restore --list sam_music.dump     # what the database dump holds (needs PostgreSQL's client tools)
tar tzf sam-data.tar.gz              # the sheet music files
unzip -l pocket-id.zip               # Pocket ID's export
```

`age` refuses a wrong key and a damaged file, so a file that decrypts is intact. The decrypted files hold everything in plain form, `env` with all secrets: work in a directory that isn't synced or backed up anywhere, and delete them afterwards.

**Major PostgreSQL upgrade** — a new major version can't read the old data files, and the `postgres` image refuses to start on them, so the data moves through a backup. With the old version still running: run `scripts/backup/backup.sh` and keep the backup directory. Then `docker compose -f docker-compose.prod.yml down`, delete the database volume (`docker volume rm <project>_postgres-data`, with Keycloak also `<project>_keycloak-db-data`), update the checkout, pull the images and run `restore.sh` as above. Don't start the stack first: `restore.sh` starts the database and restores it before the app runs, whereas an app started on the empty database would run its migrations and leave tables behind that the backup doesn't know. Check the result before deleting the backup.

**Pocket ID updates** can't be undone: an older version refuses a database that a newer one has migrated, and can't import a newer version's `pocket-id export` (seen going back from v2.19 to v2.17). Before updating, stop the container, copy the `pocket-id-data` volume, and keep the copy until a login has worked. A major update goes further: v3 imports only exports of v3, so a backup taken under v2 restores only with the v2 image (set it in the compose file for the restore). After the update, run `backup.sh` once, so that the newest backup is one v3 can restore.

A provider's snapshots are not a backup — they live in the same account.

**Verified locally** (Docker Desktop, test databases and volume): backup, pruning to the newest N, wiping the data, and restoring database rows, files and Pocket ID users from the backup. **Tested on every change** by `scripts/backup/test.sh` (CI workflow *Scripts*; run it yourself on Linux with Docker and `age`): on a throwaway database, Pocket ID and file volume it checks the encrypted backup with a post-quantum key (only `*.age` files, checksums, group permissions), that a classic key still works and that mixing both kinds fails before any dump, a restore that refuses a missing key, a wrong key or a damaged file before it stops anything, the restore with the right key, the unencrypted backup and restore, and pruning. The test doesn't cover starting the whole stack after a restore, or what Pocket ID holds after its import. The systemd timer and the backup run on a Debian 13 server. **Not verified:** the `rrsync`-restricted key and the pull task, which need a backup machine.

## 6. Logs and alerts

**Access log** — Caddy logs every request to both hosts in `/var/log/caddy/access.log` inside `sam-ui` (volume `caddy-logs`): one JSON line per request with time, client IP, host, URI, status and browser. Share tokens, login and sign-up links and the OIDC `code`/`state` are masked before a line is written ([ADR-0017](decisions/adr-0017-edge-access-log.md)). The file rolls at midnight (UTC); rolled files are gzipped (`access-<time>.log.gz`) and deleted once older than 12 days, so no line is older than 14 days. It is not backed up.

```bash
docker compose -f docker-compose.prod.yml exec sam-ui tail -f /var/log/caddy/access.log
# Older days, e.g. on a machine with jq: the requests that failed
docker compose -f docker-compose.prod.yml exec -T sam-ui sh -c 'zcat /var/log/caddy/*.gz 2>/dev/null; cat /var/log/caddy/access.log' \
  | jq -c 'select(.status >= 400) | {t: (.ts | todate), ip: .request.client_ip, host: .request.host, uri: .request.uri, status}'
```

`client_ip` is the real client's address only where Docker forwards the connection with it: over IPv4 it does; over IPv6 into an IPv4-only container network, Docker's proxy connects in its place and the log shows the network's gateway. Check after the first deployment that requests from another device show that device's address.

**Container logs** — `docker compose -f docker-compose.prod.yml logs <service>`; Docker keeps up to 3 × 10 MB per container (`x-hardening` in the compose file) and drops them when a container is recreated, e.g. on an update.

**Alerts** — a server can't report its own outage, so alerts go through an outside service that expects regular reports and notifies you when one says *failed* or when they stop coming: a dead man's switch ([ADR-0018](decisions/adr-0018-alerts-dead-mans-switch.md)). The scripts in `scripts/alerts/` use the ping API of [Healthchecks](https://healthchecks.io) (the hosted free plan is enough; it can also be self-hosted elsewhere).

- `sam-check.timer` runs `scripts/alerts/check.sh` every 5 minutes: every service of the active profiles runs and isn't unhealthy; with the virus scan on, ClamAV answers its signatures aren't older than a week, and the last scan of the stored files found nothing that is still there; the app (`/oidc-config.json`, through Caddy to `sam-server`) and the login host answer over HTTPS on the server; both certificates are trusted and valid for 14 more days (`SAM_ALERT_CERT_DAYS`); no filesystem is fuller than 85 % (`SAM_ALERT_DISK_PERCENT`); the clock is synchronised; Docker runs (the check never starts it, so stop `sam-check.timer` for maintenance without Docker). It reports a failure while at least 2 of the last 4 runs (20 minutes) found a problem: a single bad run, such as a restart, doesn't page you, a service that keeps failing and coming back does, and the alert clears after three good runs in a row. Every step has a time limit, and a setting that isn't a whole number is reported rather than switching a check off. The settings are read from the environment or `.env` as plain values (no `${...}`). It reports to `SAM_ALERT_CHECK_URL`.
- The nightly backup reports each run to `SAM_ALERT_BACKUP_URL`.
- `scripts/alerts/report.sh` sends the run's log with each report, so a notification comes with the reason. Reports hold service and host names, disk usage and backup file sizes, no personal data.

Setup:

1. At Healthchecks, create two checks: `sam-check` with a period of 5 minutes and a grace time of 10 minutes; `sam-backup` with the cron schedule `0 3 * * *` in the server's time zone and a grace time of 1 hour (the timer starts up to 10 minutes late, and a backup takes a few minutes). Choose how you want to be notified (e-mail, or an app such as ntfy, Signal or Telegram) and send a test notification.
2. Put the two ping URLs into `.env` as `SAM_ALERT_CHECK_URL` and `SAM_ALERT_BACKUP_URL`. While Caddy issues certificates from its local CA (no public DNS yet), also set `SAM_ALERT_CERT_DAYS=0`.
3. On the server:

```bash
STATE_FILE= bash /opt/sam/scripts/alerts/check.sh   # by hand: reports at once, writes nothing
sudo systemctl link /opt/sam/scripts/alerts/systemd/sam-check.service \
  /opt/sam/scripts/alerts/systemd/sam-check.timer
sudo systemctl enable --now sam-check.timer
sudo systemctl daemon-reload                         # sam-backup.service reports from now on
# A failure end to end: the check turns red and notifies you; its next run turns it green again.
# It says so when it can't read .env or the URL isn't set.
SERVICE_RESULT=test bash /opt/sam/scripts/alerts/report.sh SAM_ALERT_CHECK_URL
```

Not covered: how the internet sees the server (DNS, port forwarding, the certificate it gets served); for that, add an outside uptime check of `https://<SAM_DOMAIN>/oidc-config.json` at go-live, from any uptime monitoring service. Nothing alerts on metrics either (memory, error rates): Grafana shows them.

## 7. Rotating keys and secrets

Rotate a secret routinely when it expires or when someone who knew it leaves, and **at once** when it may have leaked: the server or its `.env` was exposed, or a backup together with the backup key. `.env` is part of every backup, so a leaked backup key means that every secret below has leaked as well.

Most secrets follow the same steps: create the new one, put it into `/opt/sam/.env`, run `docker compose -f docker-compose.prod.yml up -d` (it recreates the containers whose settings changed), check that the feature works, then revoke the old one. A secret typed on the command line ends up in the shell history: start the command with a space (Debian's and Ubuntu's default `HISTCONTROL` then skips it) or delete the line afterwards.

### Rotating the backup key

**Routine:**

```bash
# On your own computer: a new post-quantum key pair (prints the new public key)
age-keygen -pq -o sam-backup-key-new.txt
# On the server: replace BACKUP_AGE_RECIPIENT in /opt/sam/.env with the new public key, then
sudo systemctl start sam-backup.service
```

Check that the new backup opens with the new key ([Opening a backup by hand](#5-backups-a-second-machine-pulls-from-the-server)). Keep the old private key until the backup machine has pruned the last backup encrypted to it: restoring one of those still needs the old key.

**From a classic key to a post-quantum one** (an `age1…` key without `pq`; age 1.4 and later warn on every use of one): rotate as above, with age 1.3 or later on the server. The new backups are quantum-safe, but the older ones stay open to a future quantum computer, wherever a copy lies. Re-encrypt them as in step 2 below, or let them be pruned if that is soon enough for you.

**If the private key may have leaked**, the new key only protects new backups. Every backup made before opens with the old key, wherever a copy of it lies (server, backup machine, further copies):

1. Rotate as above and check the new backup.
2. Delete the old backups, or re-encrypt them on a trusted computer (not the server). The plain data only passes through the pipe and is never written to disk:

   ```bash
   set -o pipefail
   cd /path/to/backups/sam/<timestamp>
   for f in *.age; do
     age -d -i old-key.txt "$f" | age -r age1pq1NEW… -o "$f.new" && mv "$f.new" "$f" \
       || { echo "FAILED: $f" >&2; rm -f "$f.new"; }
   done
   sha256sum $(awk '{print $2}' SHA256SUMS) > SHA256SUMS.new && mv SHA256SUMS.new SHA256SUMS
   ```

3. Treat everything in the old backups as leaked. Rotate every secret in the table below, since `env` holds them all. The database dumps hold the active share links: revoke and recreate the ones still needed ([Shares](../features/shares.md)). The dumps also hold the musicians' personal data: check whether the breach must be reported to the supervisory authority (GDPR Art. 33, within 72 hours).

### Other secrets

| Secret | How to rotate | Note |
|---|---|---|
| `DB_PASS` | `docker compose -f docker-compose.prod.yml exec database psql -U sam -d sam_music` (your `DB_USER`), type `\password sam` and the new password, `\q`. Then set `DB_PASS` in `.env` and run `up -d`. | Postgres reads `POSTGRES_PASSWORD` only when it creates the database: changing `.env` alone locks `sam-server` out. |
| `KEYCLOAK_DB_PASS` | As `DB_PASS`, on `keycloak-db` with user and database `keycloak`. | Keycloak only. |
| `POCKET_ID_ENCRYPTION_KEY` | New key with `openssl rand -base64 32`. First, with the old key still in `.env`: `docker compose -f docker-compose.prod.yml stop pocket-id`, then `docker compose -f docker-compose.prod.yml run --rm --no-deps pocket-id /app/pocket-id encryption-key-rotate --new-key <new key> -y` (Pocket ID refuses while it runs), **then** set it in `.env` and run `up -d`. | Order matters: Pocket ID re-encrypts its stored keys with the new key, and with only `.env` changed it can no longer read them. To restore a backup made before the rotation, take the key from that backup's `env`. |
| Pocket ID's token signing key | `docker compose -f docker-compose.prod.yml stop pocket-id`, `docker compose -f docker-compose.prod.yml run --rm --no-deps pocket-id /app/pocket-id key-rotate -y` (Pocket ID refuses while it runs), then `docker compose -f docker-compose.prod.yml up -d` and `docker compose -f docker-compose.prod.yml restart sam-server`. | Needed when Pocket ID's data and its encryption key may both have leaked (a backup with its key, for example). All issued tokens become invalid: everyone logs in again (passkeys stay), and the `cli` fetches a new token on its next run. |
| `SAM_OIDC_POCKET_ID_API_KEY` | See [Security](concepts/security.md#memberuser-linking-admin-ui). | With only `users:read` it reads every user's details; a v2 or *Full access* key has full admin rights on Pocket ID: narrow it to *Users: Read* (see there), then rotate. |
| `sam-cli` client secret | Pocket ID: create a new client secret on the `sam-cli` OIDC client's page. Keycloak: *Clients → sam-cli → Credentials → Regenerate*, and update `KEYCLOAK_CLI_CLIENT_SECRET` in `.env` (read only on the first realm import, kept there as the record). Then update `SAM_CLI_CLIENT_SECRET` wherever the `cli` runs. | Acts as `music_librarian`. |
| `KEYCLOAK_BACKEND_CLIENT_SECRET` | *Clients → sam-backend → Credentials → Regenerate*, set it in `.env`, `up -d`, check the member form's user search. | Keycloak only. |
| `KEYCLOAK_ADMIN_PASSWORD` | Read only on the first start: change the admin's password in the admin console (SSH tunnel, see step 3), then update `.env`. | Keycloak only. |
| `SMTP_PASSWORD` | Change it at the mail provider, set it in `.env`, `up -d`, send Pocket ID's test mail. | Whoever has it can send mail as that address. |
| `OPENAI_API_KEY` | Create a new key in the OpenAI dashboard, set it in `.env`, `up -d`, classify one document, delete the old key. | Costs money when misused: set a spending limit. |
| `GRAFANA_ADMIN_PASSWORD` | Read only on the first start: `docker compose -f docker-compose.prod.yml exec grafana grafana cli admin reset-admin-password <new>`, then update `.env`. | `monitoring` profile only. |
| `SAM_ALERT_CHECK_URL`, `SAM_ALERT_BACKUP_URL` | Create new checks in Healthchecks, set their URLs in `.env`, delete the old checks. | Whoever has a URL can report "all fine" and hide a failure. |
| Document encryption keyset | Planned with the encryption of stored documents ([plan, B5](../plans/storage-encryption.md)). | |

## Related

- [Deployment](deployment.md) — images, Caddy edge proxy, environment variables
- [Updating and Rolling Back](updates-and-rollback.md) — new versions, and the way back
- [Troubleshooting](../troubleshooting.md) — symptoms, causes and what to do
- [First Steps in an Empty Archive](../first-steps.md) — what to set up in SAM itself, in which order
- [Security](concepts/security.md) — OIDC providers, user search, API key rotation
- [Storage encryption plan](../plans/storage-encryption.md) — the document keyset and its rotation (B5)
