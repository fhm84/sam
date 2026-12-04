# Code Structure Review — 2026-12-04 (access model)

Structure review of the access model code (ADR-0021, tasks 1–18, `32162289..main`, 169 files):
duplicated code, simplifications, reuse of what already exists. No behaviour changes intended.
Tick ⬜ → ✅ when done. All 14 done on branch `refactor/access-structure`. Effort: S (< 1 h), M (a few hours), L (a day).

## Server

- ✅ **S1 One step for "sheets as this caller sees them"** (S) — `favoriteService.mark(x)` followed
  by `sheetAccessPolicy.limitParts(x)` appears at 6 call sites in 4 classes:
  `SheetsResourceImpl:85`, `SheetExportService:60`, `SheetService:158/215/235`,
  `MyPartsService:87`. Make it one method, e.g. `SheetService.forCaller(sheets)`. Then a new read
  path can't mark favourites but forget to strip parts, which would leak parts to substitutes.
- ✅ **S2 The document rule lives in five places** (M) — "a substitute reads these parts, no full
  score under them, and only the allow-listed sheet documents" is implemented in each of these:
  - `SheetReader.limit(SheetMusic)`, on DTOs
  - `SheetService.readableAttachmentsOf`, on entities
  - `SheetService.mayReadSheetAttachment`, by attachment ID
  - the two predicates in `MyCollectionPartsService`
  - `SheetCollectionService.partsFor`, which strips part documents by hand

  Move it into `SheetReader` as two methods: `readsDocument(part, type)` for entities and
  `limit(Instrumentation)` for one part DTO. `partsFor` and `limit(SheetMusic)` then reuse the
  DTO one.

  Found on the way: My Parts (`GET /me/parts`) listed a full score filed under a substitute's
  part in `myInstrumentations` (name only; downloading it answered 404). It now goes through
  `limit(Instrumentation)` too.
- ✅ **S3 The "released, inside its window" condition is written five times** (S) — as JPQL in
  `CollectionReader.condition`, `SheetReader.condition` and
  `SheetCollectionRepository.findReleasedToWithin` (task 17), as native SQL in
  `SheetReader.sqlCondition`, and in Java in `CollectionReader.withinWindow`. Add one JPQL helper
  (e.g. `CollectionReader.releasedWithin(path, ensemblesParam, dayParam)`) for the three JPQL
  copies. The SQL form stays separate, since `SheetReaderTest` pins that it matches.
- ✅ **S4 `(readable == null ? "" : " and " + readable)`** (S) — about 15 times in `SheetRepository`,
  plus `SheetCollectionRepository` and `MemberRepository`. Use a small `and(condition)` helper, or
  let the readers return an empty fragment instead of `null`.
- ✅ **S5 "Keep only the readable ones" twice** (S) — `SheetService.readable(list, reader)` and
  `FavoriteService.own` both do the same three steps: shortcut for the whole archive, then
  `sheetRepository.readableIds`, then filter. Make it one method with an ID extractor.
- ✅ **S6 Null-safe instrument ID** (S) — `part.getInstrument() != null ? part.getInstrument().getId()
  : null`, or `getInstrument() != null && ids.contains(getInstrument().getId())`, appears in
  `SheetReader` (2×), `ShareService.covers`, `MyCollectionPartsService`,
  `SheetCollectionService.partsFor` and `MyPartsService`. Add `InstrumentationEntity.instrumentId()`.
- ✅ **S7 `AccessContext` and the policies** (S):
  - `isConductor()` is `!conductorOf().isEmpty()`.
  - `LocalDate.now()` is called 4× per request. Seats and stand-in instruments could be resolved
    for different days across midnight. Keep one `today` per request.
  - The `userId == null` checks are redundant, since `seats()` is already empty without a user.
  - `MemberAccessPolicy:36` repeats `isAdmin() || isLibrarian()` instead of `writesEverything()`.
    So do `PersonalDataAccess:23` and `PageSizeLimitFilter:47`, through `hasRole`.
  - The "no request context" guard is copied into `SheetAccessPolicy`, `MemberAccessPolicy`,
    `PersonalDataAccess` and `FavoriteService`. *Left as is:* it is one line each, and each
    answers differently (fail, nothing, everything), so a shared helper would hide the decision.

  Done: `AccessContext.today()` (one per request, used by the policies and services),
  `CurrentUserService.isLibrarianOrAdmin()`.
- ✅ **S8 The 14-day "new" rule exists twice** (S) — `MyCollectionsService.NEW_PIECE_AGE` on the
  server, and `collection-sheets.ts` `isNew()` in the UI with its own UTC parsing of `addedAt`.
  Send `isNew` on `CollectionItem` from the server (mapper) and drop the UI copy and its date
  parsing.
- ✅ **S9 `/me/collections` sends every collection's full item list** (S) — `MyCollection.collection`
  is the full `SheetCollection`, items included, but the home page uses only ID, name and date;
  the counts are computed separately. Map it without items, or use a slim DTO. Also,
  `MyCollectionsService` loads the ensembles one by one (`findByIdOptional` per ID); one query
  would do.

## UI

- ✅ **U1 "Can manage collections" in four places** (S) — `auth.canWrite() || myAccess.isConductor()`
  in `collections.ts:62` (`canCreate`), `home.ts:40` (`canShare`), `sheet-detail.ts:221` and
  `app-menu.ts:70`. Make it one computed, e.g. `MyAccessService.managesCollections`.
- ✅ **U2 `access()?.wholeArchive ?? true`** (S) — in `home.ts` and `app-menu.ts`. Make it one
  computed (`showsArchive`) next to `noMusic` in `MyAccessService`.
- ✅ **U3 Formatting a `LocalDate`** (S) — `fromLocalDateString(d)?.toLocaleDateString()` is copied
  in `home.ts` and `collection-detail-page.ts`. `collections.ts:129` uses `new Date(date)`
  instead, which is UTC midnight, so the list shows the previous day west of UTC: a latent bug.
  `ensemble-memberships.ts:357` formats with its own locale. Use one `formatLocalDate()` in
  `date.utils.ts`.
- ✅ **U4 Two copies of the parts table in the sheet detail** (M) — the tab layout (~line 405) and
  the full-page layout (~line 865) each have the table. Task 16 added the "Nur meine" button, the
  row highlighting and the part tags to both. Extract the table, with its toolbar, into a child
  component or an `ng-template`.
- ✅ **U5 Needless `as unknown as string` casts** (S) — the generated model already types the UUID
  fields as `string` (`conductorOf`, `ensembleId`, `trialCollectionId`, `id`), so the casts in
  `my-access.service.ts:27`, `collection-access.ts:16`, `collection-form.ts:55`,
  `ensemble-form.ts:46` and `sheet-detail.ts:92/231` can go. `collection-sheets.ts:88` goes with
  S8; `sheet-form.ts:109` (`duration`) is a different case.

## Follow-up: rules

So the findings don't come back, the patterns are now rules (separate PR): four ArchUnit rules in
`ArchitectureTest` (`sheetsGoOutThroughForCaller`, `onlyThePoliciesReadEverything`,
`roleChecksOnlyInSecurity`, `requestContextChecksOnlyInSecurity`), an ESLint rule against `as
unknown as` (U5), and the read path documented in
[Access Control](../architecture/concepts/access-control.md) with a checklist for new read
endpoints.
