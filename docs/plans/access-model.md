# Plan: Access Model

Roadmap: [Full role-based access control (RBAC)](../roadmap.md#full-role-based-access-control-rbac--in-progress)
· Decision: [ADR-0021](../architecture/decisions/adr-0021-access-model.md)
· Tracking issue: [#341](https://github.com/fhm84/sam/issues/341) (milestone [Go-live](https://github.com/fhm84/sam/milestone/1))

**Why:** today every login reads the whole archive. Members should see only what has been
released to them, and access should end when someone leaves the band, not when an admin
remembers to remove them from a login group.

## Target model

| Tier | Defined by | Reads | Writes |
|---|---|---|---|
| Admin | provider group `sam-admin` | everything, incl. accounts, event log, others' drafts | everything |
| Librarian | provider group `sam-music-librarian` | full archive, personal data, upload inbox | archive, collections, members, ensembles, shares |
| Conductor | `CONDUCTOR` seat in ensemble X | full archive, coverage | X's collections, their share links, AI assistant, X's coverage |
| Member with full archive access | flag on the member profile + active seat | full archive (music only) | personal favourites, own data |
| Member | active `MEMBER` seat in X | collections released to X, their sheets with all parts; own instruments highlighted | personal favourites, own data |
| Substitute with a login | only `SUBSTITUTE` / `GUEST` seats (each with an instrument), with an end date | released collections, own instruments' parts only; of the sheets' documents only recordings, lyrics, covers, programme notes, annotations and links | — |
| Login without an active seat | `sam-member` only | own data; an empty page pointing to the librarian | — |
| Guest | share link | the one shared resource | download |

**Readable sheet:** the caller is admin, librarian, conductor or has full archive access,
or the sheet is in a collection visible to them. Members see all parts of a readable sheet:
musicians cover for each other, switch instruments between pieces or read a related part, and
each of those would otherwise need the librarian first.

**Own instruments** are every instrument of the member's seats (doubling included), as in
[My Parts](../features/my-parts.md): a trumpet player's 1st, 2nd and 3rd trumpet parts all
count as theirs.

## Decisions

- Regular members see released collections only (2026-11-29).
- "Extended" access means reading the whole archive, nothing more; it is a flag on the member
  profile, since the archive isn't per ensemble.
- Substitutes get an instrument-limited collection share link by default; a login with an
  expiring seat only for long-term substitutes.
- Trying out new sheets: a standing collection per ensemble ("Zum Anspielen"), not a
  per-sheet flag. Removing a sheet from it ends the access, unless another released
  collection contains it.
- The trial collection ("Zum Anspielen") is a setting on the ensemble: the librarian picks one of
  its own collections; a "neu" badge marks pieces added to any collection within 14 days
  (2026-11-30).
- The shared favourite flag becomes a "Repertoire" collection that the migration does **not**
  release; the librarian releases it like any collection (2026-11-30).
- Only `ACTIVE` members' seats count: paused and former members read nothing; setting a
  member active again restores access (2026-11-29).
- Releasing is an explicit decision (2026-11-29): a new collection starts unreleased, and
  releasing it to the ensemble is its own, confirmed action that says how many sheets the
  ensemble's members will see. Visibility stays the one place that records it (no separate
  "released" flag that could disagree with it).
- "Not released" (`ADMINS_ONLY`) is visible to librarians, the admin and the conductors of
  the collection's ensemble, so a conductor sees and edits their ensemble's setlists before
  they are released (2026-11-29).
- Collection visibility keeps its values; `WHOLE_ENSEMBLE` now means what its name says:
  active seats in the collection's ensemble, so it requires the collection to have an
  ensemble set.
- Collections get an optional visibility window (`visibleFrom` / `visibleUntil`), e.g. a
  setlist from four weeks before the concert until shortly after. Outside it, members and
  substitutes don't see the collection; librarian, conductor and full-archive members do.
  Share links keep their own expiry.
- Parts that can stand in for the member's own get a weaker highlight: the alternate and
  fallback instrument options of the voices of their seats (e.g. the baritone part for a
  tenor horn player); a primary option played by someone else doesn't count (2026-12-03).
  A member seat without an instrument plays its voice's primary options: those count as
  their own parts (2026-12-04).
- On the roadmap's Now list (2026-11-29): without it, every login reads the whole archive
  at go-live.
- Substitutes and guests with a login (only `SUBSTITUTE` / `GUEST` seats) read their seats'
  instruments' parts only, not the stand-in parts their voice allows: the librarian adds an
  instrument to the seat when they need one. Of a sheet's own documents they read only an
  allow-list (recording, lyrics, cover, programme note, annotations, external link; 2026-12-03,
  replacing "all but the full score" of 2026-12-02): a full score, a combined part PDF or an
  untyped upload would show every other part; nor a full score filed under their own part.
  Coverage details and `partCount` filters count only their parts. A member who also stands in
  elsewhere reads every part (2026-12-02). Such a seat needs an instrument (400 otherwise). The
  instruments apply per login, not per ensemble: a trumpet substitute in A who is a tuba guest
  in B reads both parts on a sheet released only to A (rare; decided 2026-12-03).
- Released-only reading is behind a switch, `sam.access.released-only`
  (`SAM_ACCESS_RELEASED_ONLY`, off by default): the code can ship task by task, and the
  switch goes on once the repertoire and trial collections are set up.

## Groundwork (no change in behaviour)

| # | Task | Status |
|---|------|--------|
| 1 | Request-scoped `AccessContext`: system roles, active seats (ensemble, role, instruments, end date), full archive flag; resolved once per request from `CurrentUserService` and the linked member. | [#342](https://github.com/fhm84/sam/issues/342) |
| 2 | `SheetAccessPolicy`: one JPQL condition "sheet readable by caller", like `CollectionReader`'s; returns "everything" for today's roles so nothing changes yet. | [#343](https://github.com/fhm84/sam/issues/343) |
| 3 | `ReadAccessTest`: every read endpoint, found by reflection, with the expected result per tier, so a new endpoint without an entry fails the test. | [#344](https://github.com/fhm84/sam/issues/344) |

## Seats and sign-in

| # | Task | Status |
|---|------|--------|
| 4 | Optional end date on `EnsembleMembershipEntity` + migration; a seat past its end date counts as inactive. Full archive flag on the member profile + migration; both editable by the librarian. | [#345](https://github.com/fhm84/sam/issues/345) |
| 5 | Logins without an active seat (and without a provider role) see their own data only: empty states in the UI with a hint to the librarian. | [#346](https://github.com/fhm84/sam/issues/346) |

## Releasing music

| # | Task | Status |
|---|------|--------|
| 6 | `WHOLE_ENSEMBLE` collections visible to active seats of the collection's ensemble only (`CollectionReader`); full-archive members see all except `PRIVATE` / `ADMINS_ONLY`; `ADMINS_ONLY` ("not released") also for conductors of the collection's ensemble. The form requires an ensemble for that visibility; a migration gives existing ones without an ensemble the only ensemble if there is exactly one, else makes them `ADMINS_ONLY` for the librarian to sort out. Also make `visibility` required: today an unset one counts as released. New collections default to not released, in the form and on the server when `visibility` is omitted; releasing is a separate, confirmed action ("Release to <ensemble>: N sheets") with a released / not released badge on the collection. | [#347](https://github.com/fhm84/sam/issues/347) |
| 7 | Optional visibility window on collections (`visibleFrom` / `visibleUntil`) + migration, applied to members and substitutes. | [#348](https://github.com/fhm84/sam/issues/348) |
| 8 | Plain members' sheet reads through `SheetAccessPolicy`: list, search, explore and surprise, detail, instrumentations, documents (also `/documents/batch`), exports, coverage, a sheet's `/collections`, My Parts; hidden answers 404. First, queries only in repositories: move the query strings that services hold (e.g. `PersonService`, `DownloadNames`, `InstrumentationService`, `VoiceOptionService`, `EnsembleVoiceService`, the member retention and audit purge) into named repository methods, and add an `ArchitectureTest` rule against EntityManager queries and Panache query strings outside `boundary`; a query outside a repository is where the access rule gets forgotten. Also `/persons/{id}/credits`, which lists the sheets a person is credited on. Notes from the groundwork review: search, its count and the random pick are native SQL, so `SheetReader` needs an SQL form of the same rule, with a test that both forms return the same sheets; a document is checked against its own sheet, not the one in the path, and before the ETag answers 304; data-level tests per endpoint (`ReadAccessTest` only checks the role gate); an index on `collection_items.sheet_id` (measured: 0.5 ms → 0.2 ms per check at 10,000 items, lists 9 ms without it). | [#349](https://github.com/fhm84/sam/issues/349) |
| 9 | Member list limited to the caller's own ensembles for plain members and substitutes. | [#350](https://github.com/fhm84/sam/issues/350) |
| 10 | Trial collection: "add to Zum Anspielen" on the sheet page for librarian and conductor, a "new" badge for members. | [#351](https://github.com/fhm84/sam/issues/351) |
| 11 | Personal favourites (`user_favorites`); migration moves today's favourite flags into a "Repertoire" collection and drops the column. | [#352](https://github.com/fhm84/sam/issues/352) |

## Conductors

| # | Task | Status |
|---|------|--------|
| 12 | Derived `conductor` role in `RoleGroupsAugmentor` for users with an active `CONDUCTOR` seat; `@RolesAllowed` on collection, collection item, share and coverage-compute writes accepts it. | [#353](https://github.com/fhm84/sam/issues/353) |
| 13 | Services check the ensemble: conductors write, share and use the AI assistant only for their ensembles' collections (ensemble taken from the collection, ADR-0008). | [#354](https://github.com/fhm84/sam/issues/354) |

## Substitutes

| # | Task | Status |
|---|------|--------|
| 14 | [Instrument-limited setlist sharing](../roadmap.md#instrument-limited-setlist-sharing--done): a collection share link limited to one instrument. | [#355](https://github.com/fhm84/sam/issues/355) |
| 15 | `SUBSTITUTE` / `GUEST` seats: parts of released sheets limited to the seat's instruments. | [#356](https://github.com/fhm84/sam/issues/356) |

## UI

| # | Task | Status |
|---|------|--------|
| 16 | Own instruments highlighted wherever parts are listed (sheet detail, collection view), stand-in parts more weakly; an "only mine" toggle, and "download my parts" for a collection. | [#357](https://github.com/fhm84/sam/issues/357) |
| 17 | Member home: my collections, My Parts, Zum Anspielen; the archive browser and Shares hidden for members who can't use them. | [#358](https://github.com/fhm84/sam/issues/358) |
| 18 | Docs: [stakeholders §6](../stakeholders.md#6-access-control-model) "today" tables, [API surface](../features/api-surface.md#read-access-by-role), [collections](../features/collections.md), [My Parts](../features/my-parts.md), [shares](../features/shares.md). | [#359](https://github.com/fhm84/sam/issues/359) |

Tasks 6, 8 and 9 change what members see; they ship behind `sam.access.released-only`,
which goes on after the librarian has set up the repertoire and trial collections (until
then members would see almost nothing).

## Key files

- `server/.../security/CurrentUserService.java`, `RoleGroupsAugmentor.java`, `PersonalDataAccess.java`
- `server/.../business/collections/boundary/CollectionReader.java`
- `server/.../business/sheets/boundary/SheetRepository.java`, `business/myparts/MyPartsService.java`
- `server/.../business/ensembles/entity/EnsembleMembershipEntity.java`
- `ui/.../core/auth/` (role guard, `AuthService.canWrite()`)
