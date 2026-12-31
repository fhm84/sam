<img src="ui/src/main/webui/public/logo.svg" width="96" align="right" alt="SAM logo">

# SAM — Sheet music Archiving & Management

[![PMD](https://github.com/fhm84/sam/actions/workflows/pmd.yml/badge.svg)](https://github.com/fhm84/sam/actions/workflows/pmd.yml)
[![Java](https://img.shields.io/badge/dynamic/xml?url=https://raw.githubusercontent.com/fhm84/sam/main/pom.xml&query=//%2A%5Blocal-name%28%29=%27maven.compiler.release%27%5D&label=Java&logo=openjdk&logoColor=white&color=ED8B00)](https://openjdk.org/projects/jdk/25/)
[![Quarkus](https://img.shields.io/badge/dynamic/xml?url=https://raw.githubusercontent.com/fhm84/sam/main/pom.xml&query=//%2A%5Blocal-name%28%29=%27quarkus.platform.version%27%5D&label=Quarkus&logo=quarkus&logoColor=white&color=4695EB)](https://quarkus.io)
[![Angular](https://img.shields.io/github/package-json/dependency-version/fhm84/sam/@angular/core?filename=ui/src/main/webui/package.json&label=Angular&logo=angular&logoColor=white&color=DD0031)](https://angular.dev)
[![PostgreSQL 18](https://img.shields.io/badge/PostgreSQL-18-336791?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![License: EUPL-1.2](https://img.shields.io/badge/License-EUPL--1.2-blue)](LICENSE)

A Quarkus-based application for archiving sheet music, managing instrumentations, musicians, and collections for bands and ensembles.

> [!IMPORTANT]
> **SAM manages sheet music — it grants no rights to it.** Using SAM does not
> permit anyone to scan, reproduce, store, distribute, or share copyrighted
> sheet music. Operators and users of a SAM instance are solely responsible for
> the copyright and licensing status of everything they upload or share, in
> particular scanned PDFs and other digital copies. Only store and share
> material that is in the public domain, appropriately licensed, or covered by
> a specific permission. See [Copyright and Operator Responsibilities](docs/operator-responsibilities.md).

## Quick Start

```bash
# Build all modules
./mvnw package

# Start PostgreSQL and the dev login provider (Pocket ID on :1411, seeded with dev users)
docker compose up -d

# Run server in dev mode (Dev UI at http://localhost:8080/q/dev/)
./mvnw quarkus:dev -pl server

# Log in: open a one-time login link, then http://localhost:4200 (users: admin1, librarian1, musician1)
docker compose run --rm pocket-id-seed login-link admin1

# Run tests
./mvnw test

# Format code
./mvnw spotless:apply
```

**Prerequisites:** Java 25, Node.js (22.22.3+, 24.15+ or 26+ — Angular 22's requirement; CI and the Docker build use 26), Docker, PostgreSQL 18 (with `pg_trgm` and `fuzzystrmatch` extensions), default connection: `localhost:5432/sam_music`, user `sam` (`docker compose up -d` starts one). Keycloak instead of Pocket ID in dev: `docker compose -f docker-compose.keycloak.yml up -d` and `-Dsam.oidc.provider=keycloak`.

## Features

An overview — each area links to its page in the [feature reference](docs/features/README.md).

- **[Sheet music](docs/features/sheets.md)** — title, composer, arranger, publisher, genre, difficulty, ISWC, GEMA work number and more; [search](docs/features/search-discovery.md) with full-text, trigram (fuzzy) and phonetic matching; content fingerprints against duplicates
- **[Instrumentations](docs/features/instrumentations.md)** — the parts of a sheet, each linked to the [instrument catalogue](docs/features/instruments.md) (transposition, clef, notation type), with physical location and condition
- **[Documents](docs/features/documents.md)** — upload with a staging area, content-addressed storage (SHA-256 deduplication) on the local filesystem or S3, attachments typed as full score, part, cover, lyrics, MIDI, audio, …
- **[Members](docs/features/members.md)** — the band's members with contact details, instruments and login
- **[People](docs/features/people.md)** — composers, arrangers and everyone else credited on sheets
- **[Collections & setlists](docs/features/collections.md)** — folders and dated concert programmes, with a table-of-contents PDF and a GEMA setlist export; *booklets are planned*
- **[Ensembles & coverage](docs/features/ensembles-coverage.md)** — weighted voice definitions and a score of how well the line-up can play a sheet (Complete / Playable / Incomplete)
- **AI assistance** — [classification](docs/features/ai-classification.md) of uploads (text extraction first, vision fallback for scans), [metadata enrichment](docs/features/ai-enrichment.md), and a [setlist assistant](docs/features/ai-setlist-assistant.md), via LangChain4j (OpenAI or a local Ollama)
- **Access** — OIDC login ([Pocket ID by default, Keycloak optional](docs/architecture/concepts/security.md)), roles for admins and music librarians, [share links](docs/features/shares.md) for guests, and [My Parts](docs/features/my-parts.md) for musicians
- **Audit** — full change history via Hibernate Envers, plus an admin-only [event log](docs/features/event-log.md) of downloads, exports, and AI classification runs
- **CLI** — import and export of sheets, instruments, musicians, and ensembles over the REST API (see [cli/README.md](cli/README.md))

The endpoints are summarised in the [API surface](docs/features/api-surface.md).

## Roadmap

Planned work lives in the [roadmap](docs/roadmap.md): the **Now / Next / Later**
priorities at the top, followed by the backlog of ideas and the open questions.
Items on the Now and Next lists are tracked as GitHub issues in the
[Go-live](https://github.com/fhm84/sam/milestone/1) and
[Everyday use](https://github.com/fhm84/sam/milestone/2) milestones; their task
breakdowns are in the [implementation plans](docs/plans/README.md).

## Architecture

See the [documentation map](docs/README.md) for the full docs — [module overview](docs/architecture/building-blocks.md), [data model](docs/architecture/data-model.md), [design decisions](docs/architecture/decisions/README.md), and [technology stack](docs/architecture/tech-stack.md).

## Module Structure

```
sam (parent)
 +-- api            Contracts: JAX-RS interfaces, DTOs, enums
 +-- storage        Storage abstraction (SPI + local/S3 impls)
 +-- server         Quarkus runtime: REST impls, JPA entities, services
 +-- ui             Angular frontend (served via Quarkus Quinoa)
 +-- cli            PicoCLI batch import/export tool (REST client, see cli/README.md)
 +-- migration      Legacy-data conversion for the cli import tool (see migration/README.md)
```

## Configuration

### Production Deployment

The production stack (`docker-compose.prod.yml`) and **all its environment
variables** are described in [Deployment](docs/architecture/deployment.md);
server, DNS, backups, and the go-live checklist are in
[Production Setup](docs/architecture/production-setup.md). Then:
[first steps in an empty archive](docs/first-steps.md), [privacy](docs/privacy.md), and
[updating and rolling back](docs/architecture/updates-and-rollback.md).

### Application Config (`application.properties`)

Most SAM-specific config keys are constants in `server/.../EnvConsts.java`; defaults are in
`application.properties`. The band's branding (`sam.branding.*`) is described in
[Band Branding](docs/features/branding.md).

| Key | Default | Description |
|-----|---------|-------------|
| `sam.filesystem.base.path` | `/data/sam` (prod, env `SAM_FILESYSTEM_BASE_PATH`) | Storage root for uploaded files. See [Storage Backends](#storage-backends). |
| `sam.files.types` | *(allow all)* | Optional file-type filter applied on upload. Whitelist: `pdf\|xml`; blacklist (prefix `^`): `^exe\|bat`. |
| `sam.files.allowed-types` | PDF, common images, `audio/*`, MusicXML/XML, text documents (env `SAM_FILES_ALLOWED_TYPES`) | Content types an upload may have, detected from its content's signature (only content without a known signature takes its type from the name): `type/subtype`, `type/*`, or `*/*`. Web pages, SVG, programs and archives are refused; for MuseScore files (`.mscz`), add `application/x-musescore`. The full default list is in `application.properties`. |
| `quarkus.http.limits.max-body-size` | `100M` (env `QUARKUS_HTTP_LIMITS_MAX_BODY_SIZE`) | Largest upload; a larger file is refused with 413. |
| `sam.antivirus.enabled` | `false` (env `SAM_ANTIVIRUS_ENABLED`) | Scan every upload with ClamAV at `sam.antivirus.host` (`localhost`) and `sam.antivirus.port` (`3310`); one that can't be scanned within `sam.antivirus.timeout` (`45s`) is refused ([setup](docs/architecture/production-setup.md#virus-scan-optional)). |
| `sam.antivirus.stored-files-cron` | `0 30 1 1 * ?` (env `SAM_ANTIVIRUS_STORED_FILES_CRON`) | When the stored files are scanned again, while the virus scan is on; `off` for never. |
| `sam.oidc.provider` | `pocket-id` | Login provider, `pocket-id` or `keycloak` (env `SAM_OIDC_PROVIDER`). |
| `sam.coverage.base-score` | `0.7` | Minimum score (0–1) awarded to an ensemble voice with any positive instrumentation match. |
| `sam.classification.agentic` | `false` | Enable agentic LLM entity resolution pass after AI classification. |
| `sam.access.released-only` | `false` (env `SAM_ACCESS_RELEASED_ONLY`) | Members read only the collections released to their ensembles ([ADR-0021](docs/architecture/decisions/adr-0021-access-model.md)). |
| `sam.members.retention-months` | `12` (env `SAM_MEMBERS_RETENTION_MONTHS`) | Months until a former member's data is erased; `0` turns it off ([retention](docs/features/members.md#retention)). |
| `sam.event-log.retention-months` | `12` (env `SAM_EVENT_LOG_RETENTION_MONTHS`) | Months until event-log entries are deleted; `0` turns it off ([retention](docs/features/event-log.md#retention)). |
| `sam.admin.keycloak.realm` | `sam` (env `KEYCLOAK_REALM`) | Keycloak only: realm queried by the admin user-search endpoint. |

### Storage Backends

`sam.filesystem.base.path` selects the backend automatically from its URI scheme:

| Value | Backend | Notes |
|-------|---------|-------|
| `/data/sam-docs` (bare path) | Local filesystem | Equivalent to `file:///data/sam-docs` |
| `s3://my-bucket/sam-docs` | AWS S3 | Configured through the AWS SDK's default chain: `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `AWS_ENDPOINT_URL_S3` for S3-compatible stores (no `quarkus.s3.*` properties) |

### LLM Providers

Set `quarkus.langchain4j.chat-model.provider` and enable exactly one provider:

| Provider value | Required additional config |
|----------------|---------------------------|
| `openai` (default) | `quarkus.langchain4j.openai.api-key=<key>` (prod: env `OPENAI_API_KEY`); model defaults to `gpt-4o` |
| `ollama` | Not built by default: uncomment the `quarkus-langchain4j-ollama` dependency in `server/pom.xml`, then set `quarkus.langchain4j.ollama.base-url=http://localhost:11434`, `quarkus.langchain4j.ollama.chat-model.model-id=llava` (vision model) and `quarkus.langchain4j.ollama.timeout=120s` |
| `vertexai` (Gemini) | Not built by default: uncomment the `quarkus-langchain4j-vertex-ai-gemini` dependency in `server/pom.xml`, then set `quarkus.langchain4j.vertexai.gemini.project-id=<id>` and `.location=<region>` |

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) for the development setup,
pull request checks and commit conventions. Please report security vulnerabilities privately as
described in [SECURITY.md](SECURITY.md).

## License

SAM is licensed under the [European Union Public Licence v. 1.2](LICENSE)
(EUPL-1.2). You may use, modify, and distribute it, including commercially.
If you distribute a modified version or make it available to others over a
network (for example as a hosted service), you must provide its source code
under the EUPL-1.2 or a compatible licence listed in the licence's appendix.

The EUPL has official versions in all EU languages (including German), all
equally valid — see the [official texts](https://interoperable-europe.ec.europa.eu/collection/eupl/eupl-text-eupl-12).

The reasoning behind this choice is recorded in
[ADR-0020](docs/architecture/decisions/adr-0020-eupl-license.md).
