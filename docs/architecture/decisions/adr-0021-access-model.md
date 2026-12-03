# ADR-0021: Login roles for administration, band access from the database, collections as the release unit

**Status:** accepted

## Context

SAM has two roles from the login provider, `admin` and `music_librarian`. Every other login
reads the whole archive: all sheets, all parts and their files, every collection open to the
ensemble. Ensemble seats (`EnsembleMembership`, with `EnsembleRole` `MEMBER` / `GUEST` /
`SUBSTITUTE` / `CONDUCTOR`) are stored but decide nothing. That leaves a login without a
seat, or someone who has left the band, with full read access, and licensed parts open to
every login. A conductor needs `music_librarian` to build or share a setlist.

The band wants members to see only what has been released to them, a few members to read
the whole archive, conductors to plan concerts, and substitutes to get their parts without
seeing the rest.

## Decision

- **The login provider decides who administers SAM:** only `admin` and `music_librarian`.
  No further provider roles or groups; any other login (Pocket ID group `sam-member`) is just
  a person who may sign in.
- **SAM's database decides access to the music**, through the member profile linked to the
  login ([ADR-0001](adr-0001-musician-user-linking.md)) and its ensemble seats:
  - an active `MEMBER` seat in ensemble X: the collections released to X and the sheets in
    them, all parts of those sheets; their own instruments' parts highlighted, the stand-in
    parts (alternate and fallback options of their seats' voices) more weakly;
  - a "full archive" flag on the member profile: reads the whole archive (music only);
  - a `CONDUCTOR` seat in X: reads the whole archive; writes and shares X's collections, uses
    the AI assistant for them, recomputes X's coverage;
  - only `SUBSTITUTE` / `GUEST` seats, each with an instrument and an end date: released
    collections, own instruments' parts only (no stand-in parts; decided 2026-12-02), and of
    the sheets' own documents an allow-list — recording, lyrics, cover, programme note,
    annotations, external link — so neither a score nor an untyped or combined upload shows
    the other parts (decided 2026-12-03). The instruments count per login, not per ensemble:
    a trumpet substitute in A who is a tuba guest in B reads both parts of a sheet released
    to A only (rare, accepted 2026-12-03);
  - no active seat: their own data only.
- **Collections are the only way to release music.** A sheet is readable for a member when
  it is in a collection released to one of their ensembles. Trying out new sheets uses a
  standing collection per ensemble ("Zum Anspielen"); the band's repertoire is a collection
  too. There is no per-sheet release flag, and favourites are personal bookmarks with no
  effect on access.
- **One policy, one SQL condition.** Every read of sheets, parts, files, exports, search,
  explore, My Parts and coverage goes through the same access policy; what it hides answers
  404, as hidden collections do today.
- **Guests without a login keep using share links** ([ADR-0002](adr-0002-resource-scoped-share-tokens.md));
  for substitutes, a link limited to one instrument across a setlist is the default, a login
  only for long-term substitutes.

## Consequences

- The librarian controls band access in SAM, where seats are managed; removing a seat ends
  the access. Pocket ID and Keycloak stay equal: nothing new to configure in either.
- Releasing music becomes a step: a sheet nobody put into a released collection is invisible
  to plain members.
- Conductor and seat-based rights can't be checked with `@RolesAllowed` alone: a derived
  `conductor` role (identity augmentor) does the coarse check, the service checks the
  ensemble, taken from the collection, never from client or LLM input
  ([ADR-0008](adr-0008-assistant-ensemble-scoping.md)).
- Every new read endpoint has to use the policy; the role enforcement test lists them all.

Plan: [Access model](../../plans/access-model.md).
