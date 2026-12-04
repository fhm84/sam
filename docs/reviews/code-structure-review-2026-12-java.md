# Code Structure Review — 2026-12-04 (whole Java code base)

Structure review of all Java modules (`api`, `core`, `storage`, `server`, `cli`, `migration`;
about 24,000 lines) and of the architecture docs against the code: duplicated code,
simplifications, reuse of what already exists. Follows the
[access model review](code-structure-review-2026-12-access-model.md), which covered the
access code. Tick ⬜ → ✅ when done. Effort: S (< 1 h), M (a few hours), L (a day).

## Server

- ✅ **J1 "Find it or answer 404" is written 61 times** (M) —
  `xRepository.findByIdOptional(UUID.fromString(id)).orElseThrow(() -> new
  EntityNotFoundException("SheetMusic", id))`, three lines each, in every service
  (`SheetService` alone 8×, `EnsembleService` 3×). Add one method to the repositories, e.g. a
  shared `UuidRepository<E>` interface with `require(String id)`. A malformed ID still answers
  400 through `IllegalArgumentExceptionMapper`.
- ✅ **J2 Sorting and paging copied into four repositories, with two bugs** (S) — `prepareSort`
  exists in `SheetRepository`, `EnsembleRepository`, `InstrumentRepository` and
  `PersonRepository`; the "page + count" block in five.
  - **Bug:** `InstrumentRepository.findInstrumentEntities` and
    `EnsembleRepository.findEnsembleEntities` drop the sort as soon as a filter is set
    (`find(filter, params)` without `sort`): filtered lists come back in database order.
  - Only `SheetRepository` adds the `id` tiebreaker. Persons (names aren't unique) and members
    without a name search can repeat or skip rows between pages.

  One helper in `business/shared/boundary` (`Paging.sort(request, allowed, defaultField)`
  with the `id` tiebreaker, `Paging.page(query, request)`).
- ✅ **J3 `PaginatedResponse` is assembled by hand 17 times** (S) — four setters each, and
  `size` means four things: the number of items returned, the page size, `0` and `-1`. A
  factory (`PaginatedResponse.of(page, data, total)` or a mapper from `PaginatedEntities`)
  fixes the meaning in one place.
- ✅ **J4 "Load these IDs, keep their order" four times** (S) — `PersonRepository`,
  `MemberRepository`, `SheetRepository.findInOrder` and `findSheetsForInstruments` each
  build the same `byId` map after a native ID query. One generic repository method.
- ✅ **J5 Download responses are built by hand in the resources** (M):
  - About 13 `Content-Disposition` headers in four resources, in two conventions:
    `filename="…"` (exports, TOC) and `filename*=utf-8''…` (documents, shares). The
    stream-copying `StreamingOutput` appears three times.
  - `PublicShareResourceImpl` repeats `DocumentsResourceImpl`'s merged-PDF/ZIP response.
  - These two are the only resources that inject repositories: they load sheets,
    instrumentations and attachments themselves to name the files.

  Add one `Downloads` helper in `api/impl` (from an `ExportResult` or a `DocumentDownload`),
  and move the loading and naming into the documents services. Then add an ArchUnit rule:
  resources don't use repositories.
- ✅ **J6 Two file-name rules on the server** (S) — exports use
  `FilenameUtils.sanitizeFilename` (ASCII: "Frühjahr" → `Fruehjahr`), downloads use
  `DownloadNames.safe` (keeps umlauts). So a collection exports as `Fruehjahr.zip` but its
  parts download as `Frühjahr.zip`. Also, the shared "all parts" ZIP is named after the raw
  sheet title, while the logged-in download uses `DownloadNames.forBundle`. Use
  `DownloadNames` everywhere (needs J5's UTF-8 header). The `cli` and `migration` have their own
  sanitizers for JSON file names; those stay.
- ✅ **J7 The part order is written five times** (S) — "instrument name, then part label" as a
  `Comparator` in `SheetCollectionService.partsFor`, `AttachmentLinkService`, `ShareService`
  and twice in `DocumentBundleService` (which already has `INSTRUMENTATION_ORDER` for one of
  them), plus the `ORDER BY` in `InstrumentationRepository`. Make it
  `InstrumentationEntity.ORDER`.
- ✅ **J8 Null-safe composer name about ten times** (S) — `sheet.getComposer() != null ?
  sheet.getComposer().getName() : …` in shares, exports, PDF metadata, enrichment and the AI
  tools. Add `SheetMusicEntity.composerName()` / `arrangerName()` (like `instrumentId()`).
- ✅ **J9 Collection export: two queries per piece** (S) — `SheetExportService.exportCollection`
  calls `sheetService.mayRead` (a count query) and then `getSheet` (a load) for every item.
  Use `sheetRepository.readableIds` and one batch load instead. This replaces the open finding #5
  in [code-review-findings](code-review-findings.md). Done as
  `SheetService.getReadableSheetsForCaller(ids)`: two queries, however many pieces.
- ✅ **J10 Coverage snapshot logs every sheet at INFO** (S) —
  `CoverageSnapshotService.compute` logs one line per sheet. A recompute writes as many
  lines as the archive has sheets. Lower it to DEBUG and keep one summary line (open finding
  #4 there; loading all sheets is intended, coverage covers the archive).
- ✅ **J11 Members load their person one by one** (S–M) — `MemberEntity.person` is still an
  eager `@OneToOne` that no query fetch-joins (open finding #13 in
  [person-member split](code-review-findings-person-member-split.md)).
  `AccessContext` now calls `findByUserId` on every request. Done: the person is lazy, and
  `PersonEntity` carries `@BatchSize(50)`, so a list loads its persons together without
  changing each query's count.
- ✅ **J12 Dead code** (S):
  - `core`'s `MimeTypeDetector` is unused; `DocumentStore` detects with its own `Tika`.
  - The `AttachmentWrapper` record is unused.
  - Two private one-line wrappers just forward: `DocumentBundleService.instrumentLabel` and
    `SheetExportService.sanitizeFilename`.
- ✅ **J13 Seven exception mappers, one shape** (S) — each builds `ErrorResponse(status,
  reason, message)` and a `Response`. One static `ErrorResponses.of(status, message)` makes
  each a one-liner.

## Architecture docs

- ✅ **D1 `data-model.md` misses the access model's columns** (S):
  - Missing columns: `ensemble_memberships.activeUntil`, `members.fullArchiveAccess`,
    `sheet_collections.visibleFrom` / `visibleUntil` and `ensembles.trialCollectionId`. The last
    is also missing from the ensemble diagram as a foreign key.
  - The `publishers` table is missing too. Done differently: no code ever used it (sheets keep
    the publisher as text), so the entity is gone and `V1.1.17` drops the table while it's empty.
- ✅ **D2 `building-blocks.md` "Inside the Server"** (S):
  - It says every business area has `boundary/`, `controller/` and `entity/`, but `myparts` is
    one service.
  - In `classification`, `enrichment` and `assistant`, `boundary/` holds the AI service
    interfaces, not repositories.
  - `branding`, `metrics` and `storage` are missing.
  - The two public endpoints outside the `api` module (`BrandingResource`, `OidcConfigResource`)
    aren't mentioned.
- ✅ **D3 `CLAUDE.md` is stale in two places** (S):
  - "Entity mapping" points to `business/controller/` (it's `business/<area>/controller/`).
  - The `CurrentUserService` line recommends `hasRole()` for business logic, which
    `roleChecksOnlyInSecurity` now forbids outside `security`.
- ✅ **D4 Older backlogs out of date** (S):
  - In [person-member split](code-review-findings-person-member-split.md), #8 (the audit purge
    is state-based now), #11 (`person-` / `member-` prefixes), #12 (exact-name match) and #14
    (`PersonService.resolveOrCreate`, `EnsembleMembershipRepository.instrumentIdsOf`) are done
    but still marked open.
  - In [code-review-findings](code-review-findings.md), #4 and #5 move here (J10, J9).

## Modules and packages (second pass)

Which module and which business area each class belongs to. `api`, `storage-*`, `cli` and
`migration` were fine: `api` holds contracts only, `cli` and `migration` depend on `api` alone.

- ✅ **M1 `core` served only `server`** (L) — CLAUDE.md called it "shared business logic", but
  no other module used it. It mixed REST exceptions, query helpers, the sheet fingerprint and
  half of the upload policies (the other half lived in `server/storage/upload`). Folded into
  `server`: exceptions and query helpers to `business/shared`, the fingerprint to
  `business/sheets`, upload policies and the virus-scanner hook to `storage`.
- ✅ **M2 `ErrorResponse` belongs to the contract** (S) — the body of every error lived in
  `core`, so the UI typed it by hand and the `cli` couldn't read it: it printed "HTTP 409" without
  the server's reason. Now in `api/entity/shared`; the `cli` prints the message.
- ✅ **M3 `SheetEnrichment` sat at the root of `api/entity`** (S) — moved to `sheets`, along
  with the package description of the sheet model.
- ✅ **S1 Voice options lived in `sheets`** (S) — an option belongs to an ensemble's voice. Entity,
  repository, service and mapper moved to `ensembles`.
- ✅ **S2 `MatchingService` in `shared`** (S) — it matches voices to parts for the coverage;
  moved to `ensembles`. `shared` no longer knows any area (`ArchitectureTest.sharedKnowsNoArea`).
- ✅ **S3 `ExportResult` in `sheets`, `StreamWriter` in `documents`** (S) — used by three areas;
  moved to `business/shared/controller`.
- ✅ **S4 Downloads inside `documents`** (M) — `DocumentBundleService`, `DownloadNames` and
  `MergedPdfEntry` knew sheets and collections, and collections called them back. New area
  `business/downloads` on top (with `MyCollectionPartsService`); the instrument labels they
  shared with collections and shares became `InstrumentEntity.label()` /
  `InstrumentationEntity.label()`. Locked by `ArchitectureTest.downloadsSitOnTop`.
- ✅ **S5 The collection export lived in `SheetExportService`** (S) — now
  `CollectionExportService` in `collections`, next to the TOC and the GEMA list; it reuses the
  sheet export's CSV and ZIP helpers.
- ✅ **S6 Deleting a sheet called into collections** (S) — collections now observe the
  `ResourcesDeleted` event like the share links do.
- ✅ **S7 The `Classification` entity was unused** (S) — like `Publisher`: an AI
  classification is computed and applied on request, nothing is stored. Removed; `V1.1.18` drops
  its table while it's empty.

Left: some two-way dependencies are the model itself (sheets ↔ documents: a sheet has
attachments; members ↔ persons: one shared key; sheets → collections when a sheet is created
straight into a collection).

## Looked at, left as is

- The `cli` importers and exporters already share their flow (`AbstractImporter`,
  `AbstractExportCommand`); nothing to pull together.
- Lenient enum parsing (`Genre` in `SheetService` and `SetlistCandidateTool`, the AI results):
  the failure behaviour differs on purpose (400 for a user filter, ignore for an LLM
  argument).
- `UUID.fromString` on path IDs (about 100×): `IllegalArgumentExceptionMapper` turns a bad ID
  into 400. J1 absorbs most of them.
- `SheetCollectionService` (558 lines) mixes visibility, items and text attachments; it's
  cohesive around one aggregate, so it isn't worth splitting now.
- Event-log resource types are string literals (`"collection"`, `"sheet"`): only five
  call sites.
