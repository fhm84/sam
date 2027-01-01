# Plan: Performance History

Roadmap: [Performance history](../roadmap.md#performance-history--in-progress)
· Tracking issue: [#609](https://github.com/fhm84/sam/issues/609) (milestone [Everyday use](https://github.com/fhm84/sam/milestone/2))
· Feature: [Collections](../features/collections.md#performance-history)
· Decision: [ADR-0025](../architecture/decisions/adr-0025-performance-history.md)
· Related: [GEMA reporting export](../roadmap.md#gema-reporting-export--in-progress),
[AI setlist assistant](../features/ai-setlist-assistant.md)

**Why:** a conductor planning a programme asks "when did we last play this?" and "what haven't we
played for years?"; whoever reports to GEMA asks "what did we play this year?". SAM can't answer
either yet.

## Design

**A past setlist is the record.** It already has the date, the venue, the ensemble and the pieces
in order, and [archiving](../features/collections.md#archiving) keeps it for good. So there is
nothing to fill in after a concert: a piece counts as played once its setlist's day is over.

```mermaid
flowchart LR
    S["Setlist with a date,<br/>over, not a draft"] --> H["Performance<br/>date, name, venue, ensemble"]
    H --> P["Piece: when and where played"]
    H --> F["Sheets: last played,<br/>not played since …"]
    H --> A["AI assistant:<br/>last played per piece"]
    H --> G["GEMA lists<br/>for a period"]
```

### What counts

- **Type setlist, a date before today, not a draft** (`PRIVATE`). Archived setlists count, also
  when they were never released.
- **The setlist is corrected to what was played:** take out a piece that was skipped, add the
  encore. A piece that is in it twice was played twice.
- **A cancelled concert** loses its date (or the setlist is deleted); then it doesn't count.
- **The same programme on several days** is one setlist per day. *Copy setlist* makes that quick:
  pieces and texts are copied, the date is asked for, the copy is not released. This also suits a
  band that plays often: every event has its own skipped pieces, encores, venue, release and GEMA
  list. Archiving keeps the list of collections short.
- **Events without a programme** (a Frühschoppen, a serenade), where the band decides on the spot,
  get their setlist afterwards: tick the pieces on the Sheets page and add them to a setlist with
  that date. Concerts from before SAM are entered the same way.
- **Deleting** a past setlist takes its performances out of the history. The confirmation says so
  and offers archiving instead. Deleting a piece takes its history with it, as today.

### Who sees it

Everyone sees the performances from the setlists they may open (`CollectionReader`,
[ADR-0021](../architecture/decisions/adr-0021-access-model.md)), nothing beyond: a date or a name
must not give away a programme that isn't released to the reader. The librarian and the admin see
all of them. The GEMA lists stay with the librarian and the admin.

### Alternative: a record of its own

A `Performance` entity (date, event, venue, its own list of pieces), filled by confirming a setlist
after the concert. It would survive the deletion of a setlist and allow several dates per setlist.
But somebody has to confirm every concert, or the history has gaps, and two lists of the same
pieces can differ. The way there stays open for bands that need it: one repository method answers
"when was this played", and the API returns performances, not setlists. Another source can be added
behind it without changing the API or the pages.

## Tasks

Each is a pull request of its own and useful without the later ones.

| # | Task | Status |
|---|------|--------|
| 1 | **On the piece:** `GET /sheets/{id}/performances` (newest first: date, name, venue, ensemble, collection), query with `CollectionReader`, `ReadAccessTest` entry. The piece's details show "last played" and how often; its *Collections* section tells past concerts from other collections. ADR for "past setlists are the record". Glossary: *zuletzt gespielt* / *last played*, *Aufführung* / *performance*. | [#610](https://github.com/fhm84/sam/issues/610) |
| 2 | **Copy setlist**, and the question when a past setlist is deleted. | [#611](https://github.com/fhm84/sam/issues/611) |
| 3 | **In the archive:** "last played" on the Sheets page, sorting by it, filter "not played since …" (never played included). With an ensemble chosen, only its concerts count. | [#612](https://github.com/fhm84/sam/issues/612) |
| 4 | **Suggestions:** the AI assistant gets the last performance of each candidate, so "nothing from last year's concert" works. Explore's shelves ("most played", "hidden gems") use the same rule; today they also count drafts and concerts still to come. | [#613](https://github.com/fhm84/sam/issues/613) |
| 5 | **GEMA lists for a period:** from, to and ensemble; one workbook per concert, together as a ZIP, because the template is made for one event. Each is the same file as today's GEMA setlist. | [#614](https://github.com/fhm84/sam/issues/614) |

## Decided (2027-01)

- Smaller events are often decided on the spot; adding their pieces to a setlist afterwards is fine.
- Copies instead of several dates per setlist, with the door open as described above.
- The band reports to GEMA itself, with the existing export. Task 5 only collects those files for a
  period and changes nothing in them.

## Key files

- `server/src/main/java/de/halbmann/sam/business/collections/` (`SheetCollectionRepository`,
  `CollectionReader`, `SheetCollectionService`, `GemaSetlistService`)
- `server/src/main/java/de/halbmann/sam/business/sheets/boundary/SheetRepository.java`
  (`findCrowdPleasers`, `findHiddenGems`, list filters)
- `server/src/main/java/de/halbmann/sam/assistant/controller/SetlistCandidateTool.java`
- `ui/src/main/webui/src/app/features/sheets/`, `ui/src/main/webui/src/app/features/collections/`
