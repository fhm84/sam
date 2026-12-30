# Constraints and Solution Strategy

What was fixed from the start, and the main choices that followed. The reasons in detail are in the
[decision records](decisions/README.md).

## Constraints

| Constraint | Consequence |
|---|---|
| Built and run by volunteers in their spare time | Few moving parts, much checked automatically |
| One small server | Everything fits on one machine with 4–8 GB of memory; no cluster, and no paid service needed except for the AI features |
| Members of all ages who open SAM now and then, often on a phone | No password to remember, a start page with one's own parts, German and English |
| The music is under copyright | No open archive: a login or a share link, released collections, [the operator's duties](../operator-responsibilities.md) |
| German and EU data protection law | Self-hosted login, [retention periods](../privacy.md), no IP addresses in the event log |
| Public source code under the EUPL-1.2 | No band's data, secrets or addresses in the repository, only compatible libraries |
| An existing archive on paper and in an older system | A physical location for each part, bulk import by the [CLI](../../cli/README.md) and [migration](../../migration/README.md) |

## Solution strategy

| Choice | Why | Decision |
|---|---|---|
| One server application (Quarkus) with clear inner boundaries instead of several services | One thing to run and update; tests keep the [boundaries](building-blocks.md#inside-the-server) | — |
| PostgreSQL also for searching | No second system to run and keep in step | — |
| The REST interfaces come first and are shared by server and CLI | Both always speak the same language | [API Design](concepts/api-design.md) |
| Login by a separate, self-hosted provider with passkeys | No passwords in SAM, none to forget | [ADR-0016](decisions/adr-0016-pocket-id-default-provider.md) |
| Rights follow ensemble and release, not only the role | Members see what is meant for them | [ADR-0021](decisions/adr-0021-access-model.md) |
| AI suggests, people decide | Wrong guesses never reach the archive unseen; SAM works without AI | [Classification](concepts/classification.md) |
| Ready-made public images behind one proxy | Updating is a `pull` | [ADR-0010](decisions/adr-0010-caddy-edge-proxy.md), [ADR-0012](decisions/adr-0012-public-images-on-ghcr.md) |
| The backup machine pulls | A compromised server can't destroy the backups | [Production Setup](production-setup.md#5-backups-a-second-machine-pulls-from-the-server) |

## Related

- [Quality Goals](quality-goals.md) — what the choices are measured by
- [Technology Stack](tech-stack.md)
- [Risks & Technical Debt](risks.md) — the price of some of these choices
