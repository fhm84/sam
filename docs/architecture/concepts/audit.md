# Audit Trail & Event Log

## Envers audit trail (writes)

Every domain entity is annotated with `@Audited` (Hibernate Envers). Each of their tables has a corresponding `_AUD` table using `ValidityAuditStrategy` (tracks both revision start and end). This provides a complete history of all data mutations.

Each revision also records who made it: `REVINFO.user_id` holds the caller's user ID (`SamRevisionListener`).

Not audited, on purpose: `shares` (never edited, only revoked) and `event_log` (a log itself), `coverage_snapshots` (computed) and `user_favorites` (personal bookmarks), see [Data Model](../data-model.md#entity-details).

## Event log (reads)

Read events (document downloads but not previews, exports, AI classification, share-link access) are tracked separately in the `event_log` table via `EventLogService` — Envers only covers writes. Members joining and leaving an ensemble are there too, since the audit trail only knows single seats.

Share-link access is logged with `shareTokenId` set and `userId`/`username` as `null`. IP addresses are deliberately not stored here (see [ADR-0004](../decisions/adr-0004-no-ip-logging.md); the edge proxy's access log keeps them for at most 14 days, [ADR-0017](../decisions/adr-0017-edge-access-log.md)).

Entries are personal data: a nightly job deletes them after the retention period (12 months by default), and each user can read their own on *My activity* ([Event Log feature](../../features/event-log.md#retention)).

## Related

- [Event Log feature](../../features/event-log.md) — recorded event types, the admin UI, My activity and retention
- [Data Model](../data-model.md) — `event_log` table fields
