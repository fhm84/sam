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

## Details decided during implementation

- **Released-only reading is a switch**, `sam.access.released-only` (`SAM_ACCESS_RELEASED_ONLY`,
  off by default), so the code could ship task by task; it goes on once the librarian has
  released the repertoire and the collections for trying out pieces (until then members would
  see almost nothing).
- **Only `ACTIVE` members' seats count**, and a seat past its optional end date doesn't: paused
  and former members read nothing; setting a member active again restores access (2026-11-29).
- **Releasing is an explicit, confirmed step** (2026-11-29): a new collection starts not
  released (`ADMINS_ONLY`), and releasing it to its ensemble (`WHOLE_ENSEMBLE`, which needs an
  ensemble) says how many pieces the members will see. Visibility stays the one place that
  records it. "Not released" is visible to librarians, the admin and the conductors of the
  collection's ensemble, so a conductor prepares a setlist before it is released.
- **Visibility window** (`visibleFrom` / `visibleUntil`): outside it, members and substitutes
  don't see a released collection; librarian, conductors and full-archive members do. Share
  links keep their own expiry.
- **Trying out pieces**: the ensemble names one of its collections as its trial collection
  ("Zum Anspielen"); a "neu" badge marks pieces added to any collection within 14 days
  (2026-11-30). The shared favourite flag became a "Repertoire" collection, not released by
  the migration; favourites are personal (2026-11-30).
- **Own and stand-in parts**: own instruments are those of the member's active seats; a
  member seat without an instrument plays its voice's `PRIMARY` options (2026-12-04). The
  `ALTERNATE` and `FALLBACK` options of their voices are stand-in parts, highlighted more
  weakly (2026-12-03).
- **Member home** (2026-12-04): every login with an active seat gets its released
  collections, the trial collection and My Parts on the home page; the archive browser is left
  out of menu and home for those who don't read the whole archive, "Meine Freigaben" for those
  who can't create share links. The routes stay.

Where it shows: [Stakeholders §6](../../stakeholders.md#6-access-control-model),
[API surface](../../features/api-surface.md#read-access-by-role),
[Collections](../../features/collections.md#releasing), [My Parts](../../features/my-parts.md),
[Shares](../../features/shares.md), [Security](../concepts/security.md).
