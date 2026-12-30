# Plan: Home Dashboard

Roadmap: [Home dashboard](../roadmap.md#home-dashboard--in-progress)
· Tracking issue: [#193](https://github.com/fhm84/sam/issues/193) (milestone [Everyday use](https://github.com/fhm84/sam/milestone/2))
· Design: prototype boards "Start · Inbox", "Musician's phone · My concert" and "Musician's tablet · My concerts"

**Why:** the start page shows members their collections, the pieces to try out and their
parts, but not what comes next: the coming concert with its programme. For the music librarian
it is only a page of links. The design shows an Inbox tab (KPIs, activity feed) and an Ensemble
dashboard tab (coverage KPIs, gap cards, next concert) for them.

## Decisions

- **One start page, by role** (2026-12-28): the existing start page (`features/home/`) is
  extended, not replaced. Members see the next concert and its programme first, on phone and
  tablet too; the librarian gets the tabs. Tasks 6 and 10 serve both. The concert a member sees
  follows the [read rules](../architecture/concepts/access-control.md), like every collection.
- **Collection venue**: a plain nullable `venue` string on `SheetCollectionEntity`.
- **In three steps**: the next concert for everyone (tasks 1, 6, 13 and the members' part of
  10), then the Ensemble tab (7, 8, 9, 12), then the Inbox (2, 4, 5, 11).
- **The Ensemble tab starts as a section** (2026-12-30): one tab alone makes no sense, so the
  coverage stands below the next concert until the Inbox brings the second. Conductors see it for
  their ensembles.
- **"Near complete" is one missing required voice** (2026-12-30), not a percentage: whether a piece
  is playable depends on its required voices, not on the score. With real data most of these pieces
  lack the same voice, so the list can be limited to one.
- **The reports are under `/ensembles/{id}/coverage/`** beside `compute` and `status`, for those who
  manage the ensemble.
- **The next concert is one endpoint for all roles** (2026-12-30), `GET /me/collections/next-concert`
  beside the member's collections. Those who write every collection get another ensemble's when
  their own have none. How many pieces lack a required voice goes only to those who manage the
  ensemble's collections.

## Open questions

- "3 new sheets from CLI awaiting review" implies a review workflow (sheet review status).
  Scope is undefined; leave it out of the first version.

## Data model

| # | Task | Status |
|---|------|--------|
| 1 | `venue` on `SheetCollectionEntity` / `SheetCollection` + migration. | [#194](https://github.com/fhm84/sam/issues/194) |
| 2 | `MEMBER_JOINED` / `MEMBER_LEFT` in `EventType`, emitted from `EnsembleMembershipService`. | [#195](https://github.com/fhm84/sam/issues/195) |
| 3 | `sam.coverage.stale-threshold-days` (default 7) + staleness flag in the coverage status response. Probably no longer needed: snapshots [follow every change](../architecture/concepts/coverage.md) now. Decide before building. | [#196](https://github.com/fhm84/sam/issues/196) |

## API

| # | Task | Status |
|---|------|--------|
| 4 | `GET /home/inbox-stats`: to-classify count, instrumentations without archive location, stale ensembles, new sheets this week. | [#197](https://github.com/fhm84/sam/issues/197) |
| 5 | `GET /home/activity`: recent event-log entries with display labels (respect the [read access by role](../features/api-surface.md#read-access-by-role): the event log is admin-only). | [#198](https://github.com/fhm84/sam/issues/198) |
| 6 | `GET /me/collections/next-concert`: nearest upcoming `SETLIST` with venue, piece count, total duration, aggregate coverage. | [#199](https://github.com/fhm84/sam/issues/199) |
| 7 | `GET /ensembles/{id}/coverage/counts`: complete / playable / incomplete counts + repertoire size. | [#200](https://github.com/fhm84/sam/issues/200) |
| 8 | `GET /ensembles/{id}/coverage/gaps`: shared with [coverage breakdown](coverage-breakdown.md), task 3. | [#169](https://github.com/fhm84/sam/issues/169) |
| 9 | `GET /ensembles/{id}/coverage/near-complete`: sheets that lack exactly one required voice. | [#201](https://github.com/fhm84/sam/issues/201) |

## Angular

| # | Task | Status |
|---|------|--------|
| 10 | Extend the start page: the next concert with its programme for members, Inbox and Ensemble dashboard tabs for the librarian. | [#202](https://github.com/fhm84/sam/issues/202) |
| 11 | Inbox tab: KPI row, activity feed, right rail (quick upload, gap card, next concert). | [#203](https://github.com/fhm84/sam/issues/203) |
| 12 | Ensemble tab: KPI row, most-missing voices, one-voice-away list. | [#204](https://github.com/fhm84/sam/issues/204) |
| 13 | Venue field in the collection form. | [#205](https://github.com/fhm84/sam/issues/205) |

## Key files

- `api/src/main/java/de/halbmann/sam/api/entity/collections/SheetCollection.java`
- `server/src/main/java/de/halbmann/sam/business/collections/entity/SheetCollectionEntity.java`
- `api/src/main/java/de/halbmann/sam/api/entity/eventlog/EventType.java`
- `server/src/main/java/de/halbmann/sam/business/ensembles/controller/` (`EnsembleMembershipService`, `CoverageSnapshotService`)
- `ui/src/main/webui/src/app/app.routes.ts`, `features/home/`
