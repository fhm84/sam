# Search & Discovery

Database internals: [Search Infrastructure concept](../architecture/concepts/search.md).

## Full-text search

`GET /sheets?q=<query>` uses a three-tier scoring strategy:

| Strategy | Technique | Weight |
|----------|-----------|--------|
| Full-text | PostgreSQL `tsvector` + `ts_rank` | 0.70 |
| Trigram | `pg_trgm` similarity on title and composer | 0.20 / 0.10 |
| Phonetic | `dmetaphone` on the composer's name | 0.05 |

Results are ranked by combined score. The UI debounces input and paginates results.

## Filter dimensions

| Filter | Description |
|--------|-------------|
| Genre | Dropdown (all distinct genres in the database) |
| Letter | A–Z browser by title first letter (optionally pre-filtered by genre) |
| Difficulty | One or more of the six levels (`difficulty`, repeatable) |
| Duration | From and to, both included, whole minutes in the page and seconds in the API (`durationMin`, `durationMax`); a sheet without a duration is out |
| Tags | One or more, most used first; a sheet needs one of them or, with `tagMatch=ALL`, every one (`tag`, repeatable; `GET /sheets/tags` lists them) |
| Ensemble coverage | One or more statuses for the selected ensemble (`coverageStatus`, repeatable, with `ensemble`; 400 without) |
| Issues | Sheets with a part whose printed copy is damaged or lost or, with an ensemble selected, one it can't play (`hasIssues`) |
| Not played since | A day: only sheets without a [performance](collections.md#performance-history) on it or later, so never played ones, too; with an ensemble selected, only its concerts count (`notPlayedSince=2025-01-31`) |
| Parts per instrument | Rows of `<instrument> <comparison> <number>`, all of which must hold (see below) |

All filters add up, and they narrow the full-text search the same way as the list
(`SheetFilter` writes the conditions for both queries). The filters in effect show as chips above
the list, also with the filter panel closed; a click on one takes it away. Substitutes and guests,
who read only their own parts, get only these parts' issues and counts.

## Order

By title, composer, difficulty, duration, year or when the piece was last played, up or down: from the select beside the letters, or
the column headers of the table. Whatever has no value comes last either way, and equal values are in
title order. A text search has an order of its own, best match first. The composer's order goes by the
name as it is stored ("Karl Komzák" under K for Karl). "Last played" goes by the
[performances](collections.md#performance-history) the caller may see, with an ensemble selected by its
concerts only; never played pieces have no value, so they come last either way.

### Part count filter

A sheet's instrumentation has one row per part, so "4 horns" means four rows for the horn
and there is no count column to filter on. The part count filter counts those rows instead:
each row in the filter panel picks an instrument, a comparison (`=`, `≠`, `<`, `≤`, `>`,
`≥`) and a number, and a sheet matches if all rows hold. That covers "exactly 4 horns"
(`= 4`), "no oboe" (`= 0`) and combinations like "4 horns, 2 clarinets, no oboe". A NOT
isn't needed, because each comparison's opposite is in the list too.

The API takes one repeatable `partCount` query parameter per row:

```
GET /sheets?partCount=HORN_F:EQ:4&partCount=OBOE:EQ:0
```

The value is `<instrumentId>:<comparison>:<parts>`, with comparison `EQ`, `NEQ`, `LT`,
`LTE`, `GT` or `GTE`. The instrument ID is everything before the last two colons, so it may
contain colons itself. The filter also applies to a full-text `q` search and to the
`totalCount`. A request fails with `400` for a malformed value, for more than 20 values, or
for an instrument ID that doesn't exist (it would have 0 parts everywhere, so `= 0` would
match every sheet). Each value becomes a correlated count subquery, which the
`(sheet_id, instrument_id, …)` unique index on `instrumentations` answers.

## Browse

The sheets list supports **table view** and **card view** (user preference). Each row/card shows coverage badges for all ensembles that have a computed snapshot.

The address keeps the search, the filters, the ensemble, the page and the piece open in the side
panel (`/sheets?q=marsch&genre=MARCH&sheet=…`). So a reload, the browser's "back" and returning
from an edit show the same list, and the link can be shared. "Noten" in the menu starts over.
Saving or cancelling an edit leads back to where it was opened: the list with its side panel, the
piece's page or Entdecken; opened by a link, to the piece's page.

## Bulk actions

A box on each row and card chooses pieces; the table's header chooses the page. The pieces stay
chosen on other pages, under other filters and in another search (not after a reload), so a
programme can be put together from several searches. While any are chosen, a bar at the bottom offers:

- **Add to a collection or setlist** (`POST /sheet-collections/{id}/items/bulk`), for librarians, admins
  and conductors: at the end, in the order they were chosen, all or none. A piece already in it is left
  out, and the message says how many were. The dialog lists only collections the user may change
  (`GET /sheet-collections?writable=true`).
- **Export** (`POST /sheets/bulk-export`): a ZIP with a folder per piece, or the metadata as CSV or JSON.
  Offered to those who get a sheet's full export; pieces the caller doesn't read are left out.

Both take up to 200 pieces at a time. Sheets can't be archived: SAM is the archive.

## Explore view

A query-less discovery page of its own, **Entdecken** (`/explore`) in the sidebar right
below the sheets list, for the same users: horizontal shelves of curated groupings, a
frequency-weighted tag cloud, and a random "surprise pick" with a shuffle button. It used
to be a third view mode of the sheets list, but it ignores the list's search and filters,
so it got a page of its own. A tag opens the sheets list filtered by it (`/sheets?tag=…`, a
link that can be shared; "Filter zurücksetzen" drops it from the URL); a piece opens in
the detail drawer (on narrow screens its page). An ensemble picker in the page header adds
the "Needs attention" shelf and coverage badges. Served by `GET /sheets/explore`
(combined shelves response) and `GET /sheets/explore/surprise`; both accept an optional
`ensemble` parameter that attaches coverage badges. With it, only this ensemble's concerts count for
the shelves that go by performances; drafts and concerts still to come never do.

| Shelf | Logic |
|-------|-------|
| Needs attention | Coverage status `INCOMPLETE` for the selected ensemble (only shown when an ensemble is selected), worst score first |
| Crowd pleasers | Most [performances](collections.md#performance-history) within the last 12 months (rolling) |
| Hidden gems | Never played, those longest in the archive first |
| Quick fillers | `duration` < 3:30 |
| Big finishes | `duration` ≥ 5:00 |
| Recently added | Created within the last 30 days |

## Related

- [Ensembles & Coverage](ensembles-coverage.md) — where the coverage badges come from
- [Roadmap](../roadmap.md#7-ux--discovery) — advanced combined search, more filter dimensions, bulk actions
