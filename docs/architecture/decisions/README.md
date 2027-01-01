# Architecture Decision Records

One small file per decision. Format: Context → Decision → Consequences.
Status values: `accepted` · `superseded` · `deferred`.

The initial set below was retro-documented on 2026-07-09 from decisions
previously recorded in the roadmap's open-questions table and plan notes.

| ADR | Decision | Status |
|-----|----------|--------|
| [0001](adr-0001-musician-user-linking.md) | Link user accounts via `Musician.userId` — no separate User entity | accepted |
| [0002](adr-0002-resource-scoped-share-tokens.md) | Guest access via resource-scoped share tokens, not visibility flags | accepted |
| [0003](adr-0003-self-hosted-keycloak.md) | Self-hosted Keycloak 26 as OIDC provider | superseded by 0016 |
| [0004](adr-0004-no-ip-logging.md) | No IP addresses in the event log | accepted |
| [0005](adr-0005-single-name-field.md) | Keep single `name` field on Musician (no first/last split) | accepted |
| [0006](adr-0006-collection-type-enum.md) | Keep `FOLDER`/`SETLIST` collection type enum; UI maps richer labels onto it | accepted |
| [0007](adr-0007-management-interface.md) | Separate management interface (`:9000`) for `/q/*` ops endpoints | accepted |
| [0008](adr-0008-assistant-ensemble-scoping.md) | AI assistant tools never receive authorization-relevant arguments | accepted |
| [0009](adr-0009-version-controlled-prompts.md) | Prompts are version-controlled resources, not runtime config | accepted |
| [0010](adr-0010-caddy-edge-proxy.md) | Caddy replaces nginx as the single edge proxy in the UI image; `/q/*` not exposed publicly | accepted |
| [0011](adr-0011-stored-document-encryption.md) | Opt-in application-level encryption of stored documents; key kept outside database and backups | accepted |
| [0012](adr-0012-public-images-on-ghcr.md) | CI publishes multi-arch (amd64 + arm64) images publicly to ghcr.io | accepted |
| [0013](adr-0013-readiness-gates-startup.md) | Readiness check (database + storage) gates the edge's start; no liveness-driven restarts | accepted |
| [0014](adr-0014-mermaid-diagrams.md) | Diagrams in the docs are inline Mermaid blocks; ASCII art and PlantUML files are replaced | accepted |
| [0015](adr-0015-person-catalogue-and-member-profile.md) | Person catalogue for credits plus an optional member profile for band members (shared id) | accepted |
| [0016](adr-0016-pocket-id-default-provider.md) | Pocket ID as the default OIDC provider; Keycloak stays supported | accepted |
| [0017](adr-0017-edge-access-log.md) | Caddy logs requests with client IPs for 14 days, with secrets in URLs masked | accepted |
| [0018](adr-0018-alerts-dead-mans-switch.md) | Alerts via an outside dead man's switch (Healthchecks): host health check every 5 minutes, backup reports | accepted |
| [0019](adr-0019-cli-import-additive-sync.md) | `cli` import compares with the target: adds missing records and child records, reports differing fields (`--update` writes them), never deletes; dry run reads the target | accepted |
| [0020](adr-0020-eupl-license.md) | SAM is licensed under the EUPL-1.2 (network copyleft, official in all EU languages) | accepted |
| [0021](adr-0021-access-model.md) | Login provider roles only for administration; access to the music from ensemble seats in the database; collections are the only release unit | accepted |
| [0022](adr-0022-parts-export-formats.md) | Export formats for "my parts" are classes behind one interface, given already filtered plain values; added at build time, no runtime plugins | accepted |
| [0023](adr-0023-automatic-coverage.md) | Coverage is recomputed after every change: one sheet at once, a whole ensemble in the background, everything at start | accepted |
| [0024](adr-0024-virus-scan.md) | Uploads are scanned by ClamAV when switched on, after the write, and refused when they can't be scanned; stored files are never deleted automatically | accepted |
| [0025](adr-0025-performance-history.md) | A past setlist is the record of what was played; the history is a query over the setlists the reader may open, nothing is stored for it | accepted |

New decisions: add the next number, keep it short (context, decision,
consequences — a screen or less), and link it from this table.
