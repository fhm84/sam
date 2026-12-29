# ADR-0023: Coverage is recomputed after every change

**Status:** accepted

## Context

Coverage is stored per ensemble and sheet, so lists and filters can use it without evaluating
hundreds of sheets. Until now somebody had to press "Recompute" after a change; until then the
lists, the Explore shelves and the setlist assistant showed old results without saying so.

Two kinds of changes differ in cost. A changed part concerns one sheet and a handful of
ensembles. A changed voice concerns every sheet of the archive.

## Decision

- **A changed sheet is evaluated at once,** for all ensembles, after the commit and before the
  request is answered. Whoever saves sees the new result.
- **A changed ensemble is evaluated in the background,** one ensemble at a time. Changes that
  come in while an ensemble waits are covered by the same run.
- **Services announce what changed, they don't update coverage.** Events inside the server carry
  the change; one class (`CoverageUpdates`) observes them.
- **Coverage never blocks a change.** An update that fails is logged; the change stays saved.
  Everything is evaluated again at each start, which repairs what was missed.
- **No "stale" mark.** Results are replaced, not marked, so readers don't have to handle a
  third state.

## Consequences

- Saving a part costs one more evaluation, and a bulk change of one sheet costs one, not one per
  part.
- After a changed voice, lists show the old result until the background run is through.
- A new write path for parts or voices has to fire the event. `AutomaticCoverageTest` covers the
  ones there are.
- The updates take turns through a lock in the server's memory. That fits the one server
  process SAM runs as; several at once would need a lock in the database.

Details: [Coverage evaluation](../concepts/coverage.md).
