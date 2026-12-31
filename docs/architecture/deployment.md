# Deployment

## Container Images

SAM ships as two Docker images:

```mermaid
flowchart LR
    browser(["Browser"]) -->|":443"| caddy
    subgraph ui ["sam-ui image"]
        caddy["Caddy<br/>TLS edge proxy"]
        spa["Angular SPA<br/>static, /srv"]
    end
    caddy -->|"/*"| spa
    caddy -->|"/api/*, /oidc-config.json"| server["sam-server:8080"]
    caddy -->|"login hostname<br/>(/admin → 404)"| oidc["oidc:8080<br/>Pocket ID or Keycloak"]
    caddy -. "/q/* → 404" .-x server
    prometheus["Prometheus<br/>(optional)"] -->|":9000 /q/metrics"| server
```

| Image | Built by | Contents |
|-------|----------|----------|
| `ghcr.io/fhm84/sam` | Jib (`./mvnw package -Dquarkus.container-image.build=true -pl server -am`) | Quarkus server JAR — REST API, Flyway, Hibernate, LangChain4j |
| `ghcr.io/fhm84/sam-ui` | `docker build .` (multi-stage Dockerfile) | Built Angular SPA served by Caddy, which is also the TLS edge proxy |

CI publishes both images publicly to the GitHub Container Registry, for `linux/amd64` and
`linux/arm64` ([ADR-0012](decisions/adr-0012-public-images-on-ghcr.md)): every push to
`main` that passes the tests gets `latest` and `sha-<short>`, and a `v*` tag gets the version
(e.g. `1.2.0`) and `sha-<short>`. Every Monday (or by hand: *Run workflow* on CI) `main` is
rebuilt on the current base images and gets `latest` and `sha-<short>-<yyyymmdd>`: base-image
fixes arrive without a commit, and a rebuild never changes an existing `sha-<short>` or version
tag, so a pinned deployment keeps its image until you pin the dated tag. The `sam-ui` image runs
`apk upgrade` on each build and compiles Caddy itself (`docker/caddy`, standard modules only), so
fixes in Alpine, Go and Caddy's libraries don't wait for a new `caddy` image; the server
image (Jib) takes the Red Hat base as it is. Local builds use the same names, so
`docker-compose.prod.yml` runs either; it takes the tag from `SAM_IMAGE_TAG` (default `latest`).

Caddy is the single public entry point and lives in the `sam-ui` image (`Dockerfile`, `docker/Caddyfile`, [ADR-0010](decisions/adr-0010-caddy-edge-proxy.md)). It terminates TLS (automatic Let's Encrypt certificates), serves the SPA, proxies `/api/*` and `/oidc-config.json` to `sam-server`, and proxies the login hostname to the active OIDC provider (Pocket ID or Keycloak, both reachable as `oidc:8080`; `/admin` answers 404) — the only published service (ports 80/443). All Angular API calls use relative `/api/*` paths, which Caddy forwards to the backend — no CORS configuration required.

Caddy also sets the security headers. The app gets a Content-Security-Policy (only the app's own scripts; inline styles; `data:`/`blob:` images and `blob:` frames for document previews; network calls to the app and the login host), HSTS for a year without `includeSubDomains` (other hosts of the domain may not serve HTTPS), `nosniff`, `X-Frame-Options: DENY` and `frame-ancestors 'none'`, `Referrer-Policy: same-origin` (share links carry their token in the path), a restrictive `Permissions-Policy` and `Cross-Origin-Opener-Policy: same-origin`. The login host gets HSTS and `nosniff` and keeps the provider's own CSP and referrer policy (a stricter referrer policy turns form posts' `Origin` into `null`). Caddy's `Server` header is dropped. The headers are set once the response is ready, so they replace `sam-server`'s own instead of doubling them; the CSP only where the response has none, so a stricter one from `sam-server` stays (the band logo, an SVG, is sandboxed; see [Band Branding](../features/branding.md)).

Caddy writes an access log for both sites to the `caddy-logs` volume (`/var/log/caddy/access.log`, JSON, rolled at midnight, no line older than 14 days), with client IPs and with the secrets that travel in URLs (share tokens, login and sign-up links, the OIDC `code` and `state`) masked in the URI, the Referer and redirects ([ADR-0017](decisions/adr-0017-edge-access-log.md)). Reading it: [production setup](production-setup.md#6-logs-and-alerts).

`sam-server` also listens on a separate, unpublished management port (`9000`, [ADR-0007](decisions/adr-0007-management-interface.md)) for `/q/*` ops endpoints (`/q/info` for version/build-id, `/q/metrics` for Prometheus, `/q/health` for health checks) — kept off the main port so they don't fall under the public API's `@Authenticated` default. The edge proxy does not forward `/q/*` (404 from outside, [ADR-0010](decisions/adr-0010-caddy-edge-proxy.md)); Prometheus scrapes it over the internal network.

The optional `monitoring` profile (`COMPOSE_PROFILES=<provider>,monitoring`) adds Prometheus, Grafana and node-exporter: Prometheus scrapes `sam-server:9000`, Caddy's metrics site (`:9180`, not published) and the host metrics; Grafana listens on the server's loopback only and is opened through an SSH tunnel. Details: [Monitoring](../../monitoring/CLAUDE.md). Alerts don't come from these metrics: a health check on the host (every 5 minutes) and the nightly backup report to an outside dead man's switch, which notifies when a run fails or the reports stop ([ADR-0018](decisions/adr-0018-alerts-dead-mans-switch.md), [setup](production-setup.md#6-logs-and-alerts)).

`sam-server`'s compose healthcheck calls `/q/health/ready` (database reachable, storage writable), and `sam-ui` starts only once it passes, so `docker compose up -d` waits for the server and fails if it stays unhealthy ([ADR-0013](decisions/adr-0013-readiness-gates-startup.md)). `docker compose -f docker-compose.prod.yml exec sam-server curl -s localhost:9000/q/health/ready` shows which check is down ([Troubleshooting](../troubleshooting.md)).

### Networks and container hardening

The production compose file splits the stack into networks, so a compromised edge proxy reaches little else:

| Network | Members | Notes |
|---|---|---|
| `edge` | sam-ui, sam-server, the OIDC provider, Prometheus | Has internet access (the AI provider, the provider's mail); `sam-server:9000` (health, metrics) stays reachable here |
| `backend` | sam-server, database | Internal: no internet |
| `keycloak-db` | Keycloak, its database | Internal; `keycloak` profile only |
| `antivirus` | sam-server, ClamAV | Internal; `antivirus` profile only |
| `antivirus-updates` | ClamAV | Its way to the internet, for new signatures; `antivirus` profile only |
| `monitoring` | Prometheus, Grafana, node-exporter | Grafana's loopback port is published from here |

Who talks to whom (default provider, with the `antivirus` and `monitoring` profiles):

```mermaid
flowchart LR
    client(["Browser"]) -->|":443"| caddy
    tunnel(["SSH tunnel"]) -->|"127.0.0.1:3000"| grafana
    subgraph edge ["edge"]
        caddy["sam-ui (Caddy)"]
        server["sam-server"]
        oidc["OIDC provider<br/>(Pocket ID)"]
    end
    subgraph backend ["backend (no internet)"]
        db[("database")]
    end
    subgraph antivirus ["antivirus (no internet)"]
        clamav["ClamAV<br/>(also on antivirus-updates)"]
    end
    subgraph monitoring ["monitoring"]
        prom["Prometheus<br/>(also on edge)"]
        grafana["Grafana"]
        nodeexp["node-exporter"]
    end
    caddy --> server
    caddy --> oidc
    server --> db
    server -->|"uploads"| clamav
    server -->|"user search"| oidc
    grafana --> prom
    prom -->|"scrapes"| server
    prom -->|"scrapes"| caddy
    prom -->|"scrapes"| nodeexp
    server -->|"AI provider"| internet(["Internet"])
    caddy -->|"Let's Encrypt"| internet
    clamav -->|"signatures"| internet
```

The one-shot helpers (`volume-init`, the backup's `backup-files` and `restore-files`) run without a network. Every long-running service runs with `no-new-privileges`, without any Linux capability, on a read-only root filesystem, as a user other than root, with a PID limit (a JVM's threads count) and rotated logs (`json-file`, 3 × 10 MB):

| Service | User | Writes to |
|---|---|---|
| `sam-ui` (Caddy) | 1001, set in the `Dockerfile` | volumes `caddy-data`, `caddy-config`, `caddy-logs` |
| `sam-server` | 185, the base image's | volumes `sam-data` and `sam-tmp` (`/tmp`: uploads, PDF downloads and merges, classification; on disk, as a tmpfs would count towards the memory limit) |
| `pocket-id` | 1000 (`user:`; the v3 image's own is 65532, the data is from v2) | volumes `pocket-id-data` and `pocket-id-cache` (downloads, and the one-time upgrade tool of a major update, which a noexec tmpfs couldn't run), tmpfs `/tmp` (the restore's import buffers its ZIP there) |
| `database`, `keycloak-db` | 999 (`user:`) | their data volume, tmpfs for the socket and `/tmp` |
| `clamav` | 1000 (`user:`, the image's `clamav`) | volume `clamav-data` (signatures), tmpfs `/tmp` (the files while it scans them) |
| `prometheus`, `grafana`, `node-exporter` | the images' (nobody, 472, nobody) | their data volume; Grafana a tmpfs `/tmp` |
| `keycloak` | 1000, the image's | its root filesystem, which stays writable: `start` rebuilds the server into `/opt/keycloak/lib` unless the image was built with `kc.sh build` |

Caddy binds ports 80 and 443 without `NET_BIND_SERVICE`: the sysctl `net.ipv4.ip_unprivileged_port_start=0` applies in its own network namespace only. Postgres, started as root, would switch to its user in the entrypoint (which needs CHOWN, SETUID and the like); started as that user it skips it. Pocket ID (since v3) never switches users and doesn't hand its data over: `volume-init` does. The one-shot `volume-init` (root, only `CHOWN` and `DAC_READ_SEARCH`) hands the volumes to these users on every `up`, before the services start: new volumes belong to root when the image has no such directory, and Caddy's volumes were written by root before Caddy ran as 1001. The backup helpers run as root with Docker's default capabilities, as tar reads and restores files of other users with their owners. `scripts/stack/test.sh` (CI workflow *Scripts*) starts the whole stack and checks all of this: no process as root, no capability, read-only root filesystems, and a working app.

**User namespaces** (recommended on a server): with `"userns-remap": "default"` in `/etc/docker/daemon.json`, root in a container (`volume-init`, the backup helpers) is an unprivileged uid on the host, the start of the range dockerd gives its user `dockremap` in `/etc/subuid` and `/etc/subgid` (e.g. 100000–165535), and the services' users map into that range too. **Check that range afterwards:** dockerd can pick one that another user already holds (on Debian, the first login user gets 100000–165535 too). Processes that user starts in its own user namespace (with `newuidmap`, from the `uidmap` package) would then share uids with the containers. Delete the other user's lines if they are unused, or give `dockremap` a range of its own before any data is moved. The stack needs nothing else for it: the backup helpers pass their archive through stdin and stdout instead of mounting the host's backup directory, and the bind-mounted files (`monitoring/`, `branding/`, `keycloak/prod/`) only need to be readable by everyone, their directories open to everyone. CI runs the backup test (including a restore onto new volumes) and the stack test a second time with user namespaces. Switching an existing server: Docker keeps images and volumes per mapping (`/var/lib/docker/<start>.<start>/`), so after the restart it starts empty, while the old state stays untouched under `/var/lib/docker/` until removed. Move the data with a backup and `restore.sh` ([Production Setup](production-setup.md#5-backups-a-second-machine-pulls-from-the-server)); what the backup doesn't hold (Caddy's certificates and local CA, the metrics history) starts over unless copied with every owner shifted into the new range.

## OIDC Config Endpoint

`GET /oidc-config.json` is handled by `OidcConfigResource` (a `@PermitAll` JAX-RS endpoint in the `server` module). It returns `{issuerUrl, clientId, scope, roleClaimPath, roleGroups}`; issuer and client ID are sourced from `quarkus.oidc.auth-server-url` / `quarkus.oidc.client-id` — which are supplied via `OIDC_SERVER_URL` / `OIDC_CLIENT_ID` env vars. The edge proxy rewrites this path to the resource's real location (`/api/oidc-config.json`, since the JAX-RS root is `/api`), so the Angular app always gets the deployment-correct provider URL without requiring an image rebuild.

## Environment Variables

Copy `.env.example` → `.env` and fill in before running `docker compose -f docker-compose.prod.yml up`.

| Variable | Used by | Default | Description |
|----------|---------|---------|-------------|
| `SAM_DOMAIN`, `LOGIN_DOMAIN`, `ACME_EMAIL` | sam-ui | — | Public hostnames of the app and the login provider; Let's Encrypt contact |
| `DB_PASS` | sam-server | — | PostgreSQL password |
| `SAM_OIDC_PROVIDER` | sam-server | `pocket-id` | `pocket-id` or `keycloak` |
| `COMPOSE_PROFILES` | compose | — | `${SAM_OIDC_PROVIDER}`: starts only the active provider's containers |
| `OIDC_SERVER_URL` | sam-server | `https://<LOGIN_DOMAIN>` | Issuer URL; Keycloak: `https://<LOGIN_DOMAIN>/realms/sam` |
| `OIDC_CLIENT_ID` | sam-server | `sam-ui` | OIDC client ID |
| `POCKET_ID_ENCRYPTION_KEY` | pocket-id | — | Pocket ID only, required: encrypts its stored keys; change it only with Pocket ID's `encryption-key-rotate` ([rotation](production-setup.md#7-rotating-keys-and-secrets)) |
| `SAM_OIDC_POCKET_ID_API_KEY` | sam-server | — | Pocket ID only, optional: API key for user search when linking musicians. Needs only the `users:read` scope — see [security](concepts/security.md) for creating and rotating it; without it, musicians are linked by user ID |
| `POCKET_ID_APP_NAME` | pocket-id | `SAM` | Pocket ID only: name on the login pages and in its mails |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_TLS`, `SMTP_FROM`, `SMTP_USER`, `SMTP_PASSWORD` | pocket-id | —, `587`, `starttls` | Pocket ID only, optional: mail server for login codes; see [Production Setup](production-setup.md#mail-and-lost-devices) |
| `POCKET_ID_EMAIL_LOGIN_CODES` | pocket-id | `false` | Pocket ID only: its mail switch (`SMTP_ENABLED`), and with it admins emailing login codes; see [production setup](production-setup.md#mail-and-lost-devices) |
| `SAM_OIDC_POCKET_ID_URL` | sam-server | `OIDC_SERVER_URL` | Pocket ID only: base URL for its API; the prod compose sets the internal `http://pocket-id:8080` |
| `KEYCLOAK_ADMIN_URL` | sam-server | `http://keycloak:8080` | Keycloak only: base URL for the admin REST client |
| `KEYCLOAK_BACKEND_CLIENT_SECRET` | sam-server, keycloak | — | Keycloak only: service account secret for user search |
| `KEYCLOAK_CLI_CLIENT_SECRET`, `KEYCLOAK_ADMIN_PASSWORD`, `KEYCLOAK_DB_PASS` | keycloak | — | Keycloak only: `cli` secret, bootstrap admin, Keycloak's database |
| `KEYCLOAK_ADMIN_USER` | keycloak | `admin` | Keycloak only: name of the bootstrap admin |
| `OPENAI_API_KEY` | sam-server | — | Required: OpenAI key for classification, metadata enrichment and the setlist assistant |
| `SAM_CLASSIFICATION_AGENTIC` | sam-server | `false` | `true`: a second LLM pass resolves sheet, persons and instrument with tool calls (more tokens, [classification](concepts/classification.md)) |
| `DB_USER` | sam-server, database | `sam` | PostgreSQL user |
| `KEYCLOAK_REALM` | sam-server | `sam` | Keycloak only: realm name |
| `KEYCLOAK_BACKEND_CLIENT_ID` | sam-server | `sam-backend` | Keycloak only: service account client ID |
| `SAM_FILESYSTEM_BASE_PATH` | sam-server | `/data/sam` | Storage root: a path or `s3://bucket/prefix`. The prod compose file sets it to its volume's mount point, so `.env` doesn't change it: edit the compose file |
| `SAM_MEMBERS_RETENTION_MONTHS` | sam-server | `12` | Months after leaving until a former member's data is erased, and the age at which superseded audit rows of member profiles are deleted (nightly, 03:30); `0` turns it off ([members](../features/members.md#retention)) |
| `SAM_ACCESS_RELEASED_ONLY` | sam-server | `false` | `true`: members read only the collections released to their ensembles; admin, music librarian and conductors read the whole archive ([ADR-0021](decisions/adr-0021-access-model.md)). Switch it on once the repertoire is released in collections |
| `SAM_EVENT_LOG_RETENTION_MONTHS` | sam-server | `12` | Months after which event-log entries are deleted (nightly, 03:15); `0` turns it off, a negative value stops startup. The prod compose file doesn't pass it on, so there it is always 12: to change it, add it to `sam-server`'s `environment` ([event log](../features/event-log.md#retention)) |
| `SAM_BRANDING_NAME`, `SAM_BRANDING_LOGO`, `SAM_BRANDING_PRINT_LOGO`, `SAM_BRANDING_PRIVACY_URL`, `SAM_BRANDING_IMPRINT_URL` | sam-server | — | Optional: the band's name, logo files and links to its privacy policy and imprint ([Band Branding](../features/branding.md)) |
| `SAM_ANTIVIRUS_ENABLED` | sam-server | `false` | `true`: every upload is scanned by ClamAV and refused when that isn't possible; needs the `antivirus` profile ([virus scan](production-setup.md#virus-scan-optional)). The prod compose file sets `SAM_ANTIVIRUS_HOST` to its `clamav` service |
| `SAM_ANTIVIRUS_STORED_FILES_CRON` | sam-server | `0 30 1 1 * ?` | When the stored files are scanned again, while the virus scan is on: the 1st of each month at 01:30 (Quartz cron with seconds); `off` for never |
| `GRAFANA_ADMIN_PASSWORD` | grafana | — | `monitoring` profile only, required there: Grafana's admin password (first start only) |
| `SAM_TIME_ZONE` | sam-server | `Europe/Berlin` | When a day starts and the nightly jobs run (the container's `TZ`); a name such as `Europe/Vienna` ([time zone](runtime/background-jobs.md#time-zone)) |
| `SAM_IMAGE_TAG` | compose | `latest` | Image tag, e.g. a pinned `sha-<short>` or a version; pin it, or you can't tell what ran before ([updating](updates-and-rollback.md)) |
| `BACKUP_AGE_RECIPIENT` | `scripts/backup/` on the host | — | Optional, recommended: age public key(s) the nightly backup is encrypted to ([backups](production-setup.md#5-backups-a-second-machine-pulls-from-the-server)) |
| `SAM_ALERT_CHECK_URL`, `SAM_ALERT_BACKUP_URL`, `SAM_ALERT_CERT_DAYS`, `SAM_ALERT_DISK_PERCENT` | `scripts/alerts/` on the host | —, —, `14`, `85` | Optional: ping URLs of the health check and the backup report, and the check's limits ([alerts](production-setup.md#6-logs-and-alerts)) |

## Storage Volume

Sheet music files are stored in a named Docker volume (`sam-data`) mounted at `/data/sam` inside the container. For another path or S3, change `SAM_FILESYSTEM_BASE_PATH` (and the mount) in the compose file. The server runs as uid 185, but a new volume belongs to root: the one-shot `volume-init` service hands the volume's root to uid 185 on every `up`, before the server starts. The production compose file runs Pocket ID (data in the `pocket-id-data` volume) or, with the `keycloak` profile, Keycloak with its own Postgres, which imports `keycloak/prod/sam-realm.json` on first boot — a realm without dev users or dev secrets. See [Production Setup](production-setup.md).

## Related

- [Production Setup](production-setup.md) — server, DNS, backups and go-live checklist
- [Updating and Rolling Back](updates-and-rollback.md)
- [Troubleshooting](../troubleshooting.md) — symptoms, causes and what to do
- [Security](concepts/security.md) — OIDC providers, user search, API key rotation
- [Storage & Deduplication](concepts/storage-and-deduplication.md) — local vs S3 backend selection
