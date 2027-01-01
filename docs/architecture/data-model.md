# Data Model

The diagrams show tables and their foreign keys as created by the Flyway migrations; the
columns are listed in [Entity Details](#entity-details). Join tables (`sheets_attachments`,
`instrumentations_attachments`, `sheet_collections_items`) are drawn as the relationship
they implement; value lists (`sheet_music_tags`, `instrument_aliases`), the `_AUD` tables and
Envers' `REVINFO` are left out.

## Core Entities

```mermaid
erDiagram
    persons |o--o{ sheets : "composer, arranger"
    persons ||--o| members : "member profile (same id)"
    sheets ||--o{ instrumentations : "parts"
    instruments ||--o{ instrumentations : "instrument"
    sheets |o--o{ attachments : "sheet files"
    instrumentations |o--o{ attachments : "part files"
    documents ||--o{ attachments : "stored file"
    sheet_collections ||--o{ collection_items : "ordered items"
    sheets |o--o{ collection_items : "SHEET item"
    attachments |o--o{ collection_items : "TEXT item file"
    documents |o--o{ sheet_collections : "cover image"
    sheets ||--o{ user_favorites : "personal favourite"
```

Collections are `FOLDER`s or `SETLIST`s; their items are `SHEET` or `TEXT` rows.

## Ensemble & Coverage Entities

```mermaid
erDiagram
    ensembles ||--o{ ensemble_voices : "voices"
    ensemble_voices ||--o{ voice_options : "options"
    instruments ||--o{ voice_options : "instrument"
    ensembles ||--o{ ensemble_memberships : "members"
    members ||--o{ ensemble_memberships : "seat"
    ensemble_voices |o--o{ ensemble_memberships : "voice played"
    instruments |o--o{ ensemble_memberships : "instrument played"
    members ||--o{ member_instruments : "plays"
    instruments ||--o{ member_instruments : "instrument"
    ensembles ||--o{ coverage_snapshots : "evaluated for"
    sheets ||--o{ coverage_snapshots : "cached coverage"
    ensembles |o--o{ sheet_collections : "AI suggestion scope"
    sheet_collections |o--o{ ensembles : "Zum Anspielen (trial collection)"
```

Voice options are `PRIMARY`, `ALTERNATE`, or `FALLBACK`. `shares` and `event_log` have no
foreign keys: they reference their resource by type and ID, so they also cover deleted
entities. Only `share_instruments` has them, to its share and its instrument.

## Entity Details

| Entity | PK | Key Fields |
|--------|----|------------|
| `sheets` | UUID | title, subtitle, composer (FK → persons), arranger (FK → persons), publisher, publisherIpi, originalBy, genre, style, difficultyLevel, duration, yearOfComposition, edition, copyright, iswc, gemaWorkNumber, rating, additionalNotes, tags (table `sheet_music_tags`), fingerprint (unique), **source**, **rightsStatus**, **gemaReportable**, **tempo**, **tonality**, **arrangementPublisher**, **arrangementRightsUntil** |
| `instrumentations` | UUID | sheet (FK), instrument (FK), partLabel, clef, notationType, notes, **pages**, physicalLocation, physicalCondition |
| `instruments` | String | name, displayName, transposition, **family**, **defaultClef**, **catalogSection**, **catalogPosition** |
| `instrument_aliases` | (instrument_id, alias_order) | alias strings for OCR matching; ordered list per instrument |
| `persons` | UUID | name, birthYear, deathYear, ipi — everyone credited on sheets, band members included ([ADR-0015](decisions/adr-0015-person-catalogue-and-member-profile.md)) |
| `members` | UUID (= the person's id, FK → persons) | **email**, **mobile**, **notes**, **membershipStatus** (ACTIVE/PAUSED/FORMER), **leftAt**, **lastInviteSentAt**, **userId** (OIDC subject, unique), **fullArchiveAccess** (reads the whole archive without a librarian role, [ADR-0021](decisions/adr-0021-access-model.md)) — the personal data of a band member |
| `member_instruments` | UUID | member (FK), instrument (FK), isPrimary — instruments a member can play |
| `documents` | UUID | filename, path, sha256, mimeType, size, refCount |
| `attachments` | UUID | document (FK), type, displayName, uploadedAt, uploadedBy (never filled) |
| `sheet_collections` | UUID | name, description, type (FOLDER/SETLIST), date, **startTime** (time, nullable) and **changeover** (duration, nullable — between two pieces) for the running order, **venue** (nullable), **visibility**, **coverColor**, **coverImageId** (FK → documents), **ensembleId** (FK → ensembles, nullable, ON DELETE SET NULL — scopes coverage-aware AI suggestions), **createdBy** (OIDC `sub` of the creator, nullable for older collections — makes `PRIVATE` a creator's draft), **visibleFrom** / **visibleUntil** (dates, nullable — the window in which a released collection shows to members), **archived** (left out of lists unless asked for; no effect on access) |
| `collection_items` | UUID | item_type discriminator (SHEET/TEXT, single-table inheritance): SHEET rows carry sheet (FK), TEXT rows carry identifier, textContent, duration (nullable — a speech's or interval's minutes), attachment (FK, nullable); ordered per collection via `sheet_collections_items` join table |
| `ensembles` | UUID | name, description, **trialCollectionId** (FK → sheet_collections, nullable, ON DELETE SET NULL — the ensemble's "Zum Anspielen" collection) |
| `ensemble_voices` | UUID | ensemble (FK), label, weight, required, **minCount**, **targetCount** (parts needed to be playable / for a good balance, see [Coverage](concepts/coverage.md)), maxCount (stored, but the evaluation doesn't use it) |
| `voice_options` | UUID | voice (FK), instrument (FK), type, factor |
| `ensemble_memberships` | UUID | member (FK), ensemble (FK), voice (FK, nullable), instrument (FK, nullable), **role** (MEMBER/GUEST/SUBSTITUTE/CONDUCTOR), **activeUntil** (date, nullable — a seat ends after it, e.g. a substitute's), **preferredParts** (integer array: the part numbers the seat plays, best first; empty without a preference) — one row (seat) per member per voice per ensemble; a member's voice seats in one ensemble share the role, driving "My Parts" personalisation |
| `shares` | UUID | creatorUserId, resourceType, resourceId, expiresAt, revokedAt, createdAt; `share_instruments` (shareId, instrumentId FK) limits a collection link to some instruments' parts |
| `event_log` | UUID | occurredAt, userId, username, eventType, entityType, entityId, metadata (JSONB), shareTokenId |
| `user_favorites` | (userId, sheetId) | userId (OIDC subject), sheetId (FK → sheets, ON DELETE CASCADE), created — each login's personal favourites ([ADR-0021](decisions/adr-0021-access-model.md)) |
| `coverage_snapshots` | UUID | ensemble (FK), sheet (FK), score, status (COMPLETE/PLAYABLE/INCOMPLETE), missingRequired, details (JSONB) — one row per ensemble and sheet |

All domain entities carry `version` (it only stops two saves at the very same moment, see [Concurrent edits](concepts/api-design.md#concurrent-edits)), `created`, `lastUpdate` timestamps, and have `_AUD` audit mirror tables via Hibernate Envers. `shares` (never edited, only revoked) and `event_log` (entries are only added, then deleted after the [retention period](../features/event-log.md#retention)) are not audited; `coverage_snapshots` is computed data and not audited either; `user_favorites` holds personal bookmarks only (key and `created`), not audited.

## Related

- [Search](concepts/search.md) — the tsvector/trigram/phonetic search columns on `sheets`
- [Audit & Event Log](concepts/audit.md) — `_AUD` tables and the `event_log`
- [Coverage Evaluation](concepts/coverage.md) — how ensemble/voice entities are used
- Flyway migrations: `server/src/main/resources/db/migration/`
- Flyway is the only source of the schema. Hibernate validates the mapping against it in prod (`validate`) and in `FlywaySchemaValidationTest`; its `update` mode is enabled for the local `%dev` profile only.
