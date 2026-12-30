# SAM Documentation

**S**heet music **A**rchiving & **M**anagement — documentation map.

The docs are organised as small, single-topic pages linked to each other
(arc42-inspired structure, browsable in Obsidian or on GitHub — plain relative
Markdown links only, no wikilinks). Diagrams are inline Mermaid blocks
([ADR-0014](architecture/decisions/adr-0014-mermaid-diagrams.md)).

## Architecture

Technical structure, loosely following [arc42](https://arc42.org/) chapters —
used as a menu, not a form.

- [Context & Scope](architecture/context.md) — what SAM is, system context
- [Quality Goals](architecture/quality-goals.md) — what SAM should be good at, with examples
- [Constraints and Solution Strategy](architecture/constraints-and-strategy.md) — what was fixed, and the main choices
- [Building Blocks](architecture/building-blocks.md) — Maven modules and their dependencies
- [Data Model](architecture/data-model.md) — entities, relationships, key fields
- [Deployment](architecture/deployment.md) — container images, Caddy edge proxy, environment variables
- [Production Setup](architecture/production-setup.md) — server, DNS, backups and go-live checklist
- [Updating and Rolling Back](architecture/updates-and-rollback.md) — new versions, and the way back
- [Technology Stack](architecture/tech-stack.md) — major technology lines, supported browsers
- [Risks & Technical Debt](architecture/risks.md) — what could go wrong, what we put off, and the plan for it
- [UI Module Architecture](../ui/src/main/webui/ARCHITECTURE.md) — the Angular frontend: layers, conventions, theming, i18n
- [Monitoring](../monitoring/CLAUDE.md) — the optional Prometheus and Grafana stack, management port

### Cross-Cutting Concepts

- [API Design](architecture/concepts/api-design.md) — API-first shared interfaces, sub-resource pattern
- [Storage & Deduplication](architecture/concepts/storage-and-deduplication.md) — content-addressed documents, sheet fingerprinting
- [Search](architecture/concepts/search.md) — full-text, trigram, and phonetic search infrastructure
- [Coverage Evaluation](architecture/concepts/coverage.md) — ensembles, voices, playability scoring
- [AI Classification](architecture/concepts/classification.md) — document classification workflow
- [Security](architecture/concepts/security.md) — OIDC, roles, identity resolution
- [Access Control](architecture/concepts/access-control.md) — the read path: who reads which sheets, collections and members
- [Audit & Event Log](architecture/concepts/audit.md) — Envers audit trail, read-event logging
- [Add Your Sheet Music App](architecture/concepts/sheet-music-app-formats.md) — for contributors: a new export format for "Download my parts", and how to confirm one on a device
- [Quality & Security Checks](architecture/concepts/quality-checks.md) — CI gates, scans, Dependabot

### Runtime Views

- [Key flows](architecture/runtime/README.md) — sequence diagrams for the four core workflows
- [Background Jobs and Time Zone](architecture/runtime/background-jobs.md) — what runs on its own, and by which clock

### Decisions

- [Architecture Decision Records](architecture/decisions/README.md) — recorded design decisions (ADRs)

## Features

Living reference of the current feature set — one page per domain area.

- [Feature index](features/README.md)

## Operators

For whoever runs a SAM instance; setting it up is under [Deployment](architecture/deployment.md)
and [Production Setup](architecture/production-setup.md), new versions under
[Updating and Rolling Back](architecture/updates-and-rollback.md).

- [First Steps in an Empty Archive](first-steps.md) — what to set up in which order, from instruments to inviting members
- [Troubleshooting](troubleshooting.md) — symptoms, their causes and what to do, from a page that doesn't open to a missing part
- [Privacy](privacy.md) — the personal data in SAM, what goes to the AI provider, and a template for the privacy policy
- [Copyright and Operator Responsibilities](operator-responsibilities.md) — SAM grants no rights to the sheet music it manages: what the operator has to check

## User Guide

For the people using SAM, not for developers.

- [Erste Schritte](user-guide/de/erste-schritte.md) — getting started for musicians (German): login with a passkey, the start page, downloading one's own parts
- [Getting started](user-guide/en/getting-started.md) — the same in English
- [Noten verwalten mit SAM](user-guide/de/notenwart.md) — for music librarians (German): pieces, parts and scans, setlists, releasing, members, share links ([English](user-guide/en/music-librarian.md))
- [Programme planen mit SAM](user-guide/de/dirigent.md) — for conductors (German): coverage, finding pieces, planning and releasing a programme ([English](user-guide/en/conductor.md))
- [User guide overview](user-guide/README.md) — languages, and how the screenshots are made (`npm run guide:screenshots`)

## People & Planning

- [Stakeholders, Use Cases & Flows](stakeholders.md) — who uses SAM and how; access-control model
- [Glossary](glossary.md) — the terms in German and English, as the app and the guides use them, with their names in the code
- [Roadmap & Ideas](roadmap.md) — Now/Next/Later priorities, backlog of ideas, open questions
- [Implementation Plans](plans/README.md) — task breakdowns for planned / in-progress roadmap items

## Reviews

Point-in-time review backlogs; tick items off as they're resolved.

- [Architecture review 2026-07](reviews/architecture-review-findings.md)
- [Code structure review 2026-12: access model](reviews/code-structure-review-2026-12-access-model.md)
- [Code structure review 2026-12: the whole Java code base](reviews/code-structure-review-2026-12-java.md)
- [Code structure review 2026-12: the Angular frontend](reviews/code-structure-review-2026-12-frontend.md)
- [UX review 2026-12: maintaining the archive](reviews/ux-review-2026-12-archive-maintenance.md)
- Code review 2026-06 (`reviews/code-review-findings.md` — local-only, gitignored)
- Code review 2026-10 (`reviews/code-review-findings-2026-10.md` — local-only, gitignored)
- Security review 2026-06 (`reviews/security-review-findings.md` — local-only, gitignored)
