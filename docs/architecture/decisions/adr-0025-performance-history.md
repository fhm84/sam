# ADR-0025: Past setlists are the performance history

**Status:** accepted

## Context

Conductors ask when a piece was last played, and whoever reports to GEMA asks what was played in a
year. SAM knows the programme of every concert that has a setlist, with its date, venue and
ensemble, but nothing said that this programme was played.

The alternative is a record of its own: an entry per concert with its pieces, made by confirming
the setlist afterwards.

## Decision

- **A setlist counts as a performance of its pieces once its day is over.** Archived setlists
  count, whether released or not. Drafts (`PRIVATE`), folders and setlists without a date don't.
- **Nothing is stored for it.** The history is a query over the setlists. A correction is made on the
  setlist: take out what was skipped, add the encore. A piece that is in it twice was played twice.
- **The history obeys the setlists' visibility.** Each caller gets the performances from the
  setlists they may open (`CollectionReader`, [ADR-0021](adr-0021-access-model.md)).
- **The API returns performances, not setlists** (`Performance`), from one repository method. A
  record of its own could be added behind it later without changing the API or the pages.

## Consequences

- No work after a concert, and no second list that can differ from the programme.
- Deleting a past setlist takes its performances along; archiving keeps them, and the app says so
  before it deletes one.
- What suggests pieces goes by the same rule: Explore's shelves and the AI setlist assistant. So do the GEMA lists for a period.
- The same programme on two days needs two setlists, so a setlist can be copied.
- A concert that was cancelled has to lose its date, or it counts.
- Two people can see different answers to "when was it last played", depending on what is released
  to them.

Feature: [Collections](../../features/collections.md#performance-history).
