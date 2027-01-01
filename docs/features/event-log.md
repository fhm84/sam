# Event Log

A write-once access and activity log. Captures read events (downloads, exports) that Hibernate Envers does not track — see [Audit & Event Log concept](../architecture/concepts/audit.md).

## Recorded events

| Event type | Trigger |
|------------|---------|
| `DOCUMENT_DOWNLOAD` | Single document downloaded; not its [preview](documents.md#preview) |
| `DOCUMENT_BATCH_DOWNLOAD` | ZIP or merged-PDF batch download |
| `SHEET_EXPORT` | Sheet exported as JSON, CSV, or ZIP; for several at once without a sheet, with the number asked for |
| `COLLECTION_EXPORT` | Collection exported |
| `COLLECTION_TOC_GENERATED` | Collection table of contents PDF generated |
| `GEMA_SETLIST_GENERATED` | GEMA setlist xlsx generated, or those of a period as a ZIP (without a collection) |
| `DOCUMENT_CLASSIFIED` | AI classification run on a document |
| `DOCUMENT_CLASSIFICATION_APPLIED` | AI classification result applied |
| `SHARE_CREATED` | Share token created by an authenticated user |
| `SHARE_ACCESSED` | A file downloaded via a share link (part, ZIP, programme PDF, sheet attachment); opening the link's page is not logged |
| `SHARE_REVOKED` | Share token revoked by its creator or an admin |
| `SETLIST_AI_SUGGESTION_GENERATED` | AI setlist assistant generated program suggestions |
| `SETLIST_AI_TEXT_DRAFTED` | AI assistant drafted programme text for a TEXT item |
| `MEMBER_JOINED` | A member got their first seat in an ensemble, or is back in the band (no longer `FORMER`) |
| `MEMBER_LEFT` | A member lost their last seat in an ensemble, or left the band (`FORMER`, once per ensemble) |
| `UPLOAD_INFECTED` | An uploaded file was refused because the virus scanner found something in it: who uploaded it, the file name, the signature. An upload refused because the scanner didn't answer isn't logged here |

The two membership events hold the IDs of the member and the ensemble, no names: `entityId` is the
member, `userId` whoever changed the seat. Deleting a member deletes these entries about them.

A preview in the app is no download (`GET /documents/{id}?preview=true`): librarians look at many files
while sorting scans, which would bury the real downloads. So the log doesn't show who only looked at a
document, nor who saved it with the browser's own PDF viewer from the preview.

## Log entry fields

| Field | Notes |
|-------|-------|
| `occurredAt` | Timestamp with timezone |
| `userId` | OIDC subject (null for share-link access) |
| `username` | Snapshotted `preferred_username` (null for share-link access) |
| `eventType` | One of the types above |
| `entityType` / `entityId` | The target entity |
| `metadata` | JSONB payload (filename, count, format, etc.) |
| `shareTokenId` | Set when the event was triggered via a share link; `userId`/`username` are null in that case |

IP addresses are not stored in the event log ([ADR-0004](../architecture/decisions/adr-0004-no-ip-logging.md)); the edge proxy's access log holds them for at most 14 days, for incidents ([ADR-0017](../architecture/decisions/adr-0017-edge-access-log.md)). `userId` + `username` give unambiguous attribution for authenticated access; share-link access is identified by `shareTokenId`.

## Event log UI

`/admin/event-logs` — read-only page with filtering by event type (multi-select), user ID, and entity type. `GET /api/event-logs` is `admin` only.

**My activity** (`/user/my-activity`, user menu next to My data) shows every user their own entries: `GET /api/me/event-logs` (paginated, newest first) returns only the entries whose `userId` is the caller's token subject, never share-link entries or other users' (GDPR Art. 15). A login without a subject gets an empty page, not the whole log.

## Activity on the start page

The librarian's [inbox](ui-personalisation.md#inbox) lists what happened in the last 30 days
(`GET /api/home/activity`, librarian and admin). Of the event log it uses only the applied
classifications and the two membership events, and it never says who did something: downloads,
exports and share links show what single members do, and stay with the admin.

## Retention

A nightly job (`EventLogRetention`, 03:15 [server time](../architecture/runtime/background-jobs.md#time-zone)) deletes entries older than `sam.event-log.retention-months` (default 12, env var `SAM_EVENT_LOG_RETENTION_MONTHS`; `0` turns it off, a negative value stops the server at startup), share-link entries included, in one `DELETE`. The time is `sam.event-log.retention-cron` (`SAM_EVENT_LOG_RETENTION_CRON`). `docker-compose.prod.yml` passes neither on, so production keeps the defaults unless you add them there. Entries of a member who leaves or is erased are anonymised first and then age out the same way.

## Related

- [Shares & Public Access](shares.md) — share-link access logging
- [Members](members.md#retention) — entries of a member who leaves or is erased are anonymised (user ID `erased`)
- [Privacy](../privacy.md) — what to put into the ensemble's privacy policy
- [Roadmap](../roadmap.md#document-access-log--partial) — richer UI still pending
