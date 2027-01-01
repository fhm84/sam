# SAM – Roadmap & Ideas

**S**heet music **A**rchiving & **M**anagement

This document collects planned features, ideas under consideration, and open questions.
It is intentionally informal — a living list rather than a project plan.

For the **current feature set** see the [feature reference](features/README.md).
For **stakeholder context and use cases** see [stakeholders](stakeholders.md).
For **technical architecture** see the [architecture docs](README.md#architecture).

Status values: `idea` · `planned` · `in progress` · `done`

Task-level breakdowns for `planned` / `in progress` items live in
[implementation plans](plans/README.md). Items on the **Now** and **Next** lists are also
tracked as GitHub issues: one tracking issue per item, with a sub-issue per open plan task,
in the [Go-live](https://github.com/fhm84/sam/milestone/1) (Now) and
[Everyday use](https://github.com/fhm84/sam/milestone/2) (Next) milestones. An issue's
state is the task's status.

---

## Now / Next / Later

The order of work, reviewed 2026-10-03. Everything else in this document is an
unprioritised backlog.

**Now: before go-live** (real musicians will log in, and the event log will hold personal data)

1. ~~Encrypted backups~~ — done (2026-12): phase A of [encryption of stored documents](#encryption-of-stored-documents--planned),
   backups to a post-quantum age key, disk encryption documented as an option
   → [plan](plans/storage-encryption.md) · [#162](https://github.com/fhm84/sam/issues/162)
2. [Pocket ID as default OIDC provider](#pocket-id-as-default-oidc-provider--in-progress):
   lighter login stack with passkeys, Keycloak stays optional
   → [plan](plans/pocket-id-provider.md) · [#210](https://github.com/fhm84/sam/issues/210)
3. ~~Access model~~ — [done](#full-role-based-access-control-rbac--done) (2026-12); switch
   released-only reading on at go-live

**Next: everyday use** (order reviewed 2026-12-28 with the [design prototype](#align-ui-with-the-design-prototype--planned))

1. Small steps for musicians and conductors, one issue each, no plan page:
   - ~~Preview in My Parts and collections~~ — done (2026-12)
   - ~~Where the paper copy is, in My Parts~~ — done (2026-12) · [#547](https://github.com/fhm84/sam/issues/547)
     (first step of the [quick-lookup view](#mobile-first-quick-lookup-view--idea))
   - ~~Contents page and date in "my parts as one PDF"~~ — done (2026-12) · [#548](https://github.com/fhm84/sam/issues/548)
     (first step of the [personal concert folder](#personal-concert-folder--idea))
   - ~~Running order with times~~ — [done](#running-order-with-times--done) (2026-12) · [#549](https://github.com/fhm84/sam/issues/549)
2. ~~Classification form enhancements~~ — [done](#classification-form-enhancements--done) (2026-12) · [#172](https://github.com/fhm84/sam/issues/172)
3. ~~Automatic coverage snapshot invalidation~~ — [done](#automatic-coverage-snapshot-invalidation--done) (2026-12) · [#137](https://github.com/fhm84/sam/issues/137)
4. ~~Home dashboard~~ — [done](#home-dashboard--done) (2026-12) · [#193](https://github.com/fhm84/sam/issues/193).
   Its gap report was the first step of the coverage breakdown enhancements,
   [done](#coverage-breakdown-enhancements--done) as well (2027-01) · [#166](https://github.com/fhm84/sam/issues/166)
5. ~~Sheets overview filter & bulk actions~~ — [done](#sheets-overview-filter--bulk-actions--done) (2026-12) · [#182](https://github.com/fhm84/sam/issues/182).
   Next to it: [archiving past setlists](#archive-past-setlists--done), done as well
6. ~~Smoother document and part entry~~ — [done](#smoother-document-and-part-entry--done) (2026-12)
7. ~~Virus scan of uploaded documents~~ — [done](#virus-scan-of-uploaded-documents--done) (2026-12) · [#475](https://github.com/fhm84/sam/issues/475)
8. ~~Performance history~~ — [done](#performance-history--done) (2027-01), and with it the
   [GEMA reporting export](#gema-reporting-export--done) for a period · [#609](https://github.com/fhm84/sam/issues/609)

**Later**

- [Checkout / lending tracking](#checkout--lending-tracking--idea),
  [QR codes](#qr-codes--idea) +
  [mobile quick-lookup view](#mobile-first-quick-lookup-view--idea),
  [thumbnail preview](#thumbnail-preview--idea)
- Attachment kind and versioning → [plan](plans/attachment-metadata.md)
- [In-app encryption of stored documents](#encryption-of-stored-documents--planned) (opt-in, phase B)
  → [plan](plans/storage-encryption.md)
- [Classification queue](#classification-queue--planned) → [plan](plans/classification-queue.md)
- [Sheet music app export](#sheet-music-app-export--in-progress): setlists for forScore, MobileSheets and others
  → [plan](plans/sheet-music-app-export.md)
- [Tailwind CSS v4 upgrade](#tailwind-css-v4-upgrade--planned) (maintenance, replaces Dependabot PR #120)
  → [plan](plans/tailwind-v4.md)
- [Quarkus 4 migration](#quarkus-4-migration--planned) (maintenance, after go-live, on the 4.2 LTS;
  replaces Dependabot PRs #338, #383, #385) → [plan](plans/quarkus-4.md) · [#434](https://github.com/fhm84/sam/issues/434)
- [UI lint follow-ups](#ui-lint-follow-ups--planned) (maintenance): Prettier reformat

**Favourites from the 2026-10 idea round** (not yet scheduled; the other ten ideas from that
round are in their sections too, as new `idea` entries or as extensions of existing ones)

- [Personal concert folder](#personal-concert-folder--idea): one PDF per musician, in programme order
- [Metadata lookup from external catalogues](#metadata-lookup-from-external-catalogues--idea)
- [Mobile part capture](#mobile-part-capture--idea): phone as scanner, straight into classification
- [Search by mood or description](#search-by-mood-or-description--idea): semantic search and "similar pieces"

---

## Table of Contents

1. [Physical Archive](#1-physical-archive)
2. [Repertoire Planning](#2-repertoire-planning)
3. [Musician-Facing](#3-musician-facing)
4. [Statistics & Reporting](#4-statistics--reporting)
4. [Access Control & Sharing](#5-access-control--sharing)
6. [Operational & Integration](#6-operational--integration)
7. [UX & Discovery](#7-ux--discovery)
8. [Open Questions](#8-open-questions)

---

## 1. Physical Archive

### Physical location & condition on instrumentations — `done`

Archive location (free text) and condition (`GOOD` / `WORN` / `DAMAGED` / `LOST`) fields
on each instrumentation. Allows the music librarian to record where a printed part lives and
whether it is still usable. Visible in the instrumentation table in the sheet detail view.

---

### Checkout / lending tracking — `idea`

Record when a physical part (or a full set) is borrowed and by whom. Cover two scenarios:

- **Internal lending:** A musician takes a part home for the week. Record: who, which
  instrumentation, borrowed on, expected return.
- **External lending:** Parts lent to a partner ensemble. Record: ensemble name (free
  text or a future `PartnerEnsemble` entity), contact, borrowed on, expected return.

When a part is on loan, its status should be visible in the instrumentation table
alongside the physical condition.

**Stakeholders:** S1 (music librarian)
**Effort:** Medium

---

### Condition-based alerts — `idea`

When a configurable number of instrumentations for the same piece are `DAMAGED` or
`LOST`, surface a warning on the sheet detail and optionally in the archive dashboard.
Prevents the Dirigent from scheduling a piece whose physical parts are no longer
usable.

**Stakeholders:** S1 (music librarian), S2 (Dirigent)
**Effort:** Low–Medium

---

### QR codes — `idea`

A QR code is a printed link, so the same few lines of code serve several places.

**On the folder of a part.** Each instrumentation entry gets a dedicated URL. The music
librarian can generate a QR code for that URL and print it as a label for the physical folder.
A musician scans the label → SAM opens the instrumentation detail with archive location, condition, and
attached documents.

No new data model needed — just a QR generation endpoint (e.g.
`GET /api/instrumentations/{id}/qr`) returning a PNG or SVG.

**For collections**, folders as well as setlists, in this order:

1. **Share dialog, on screen:** the [share link](features/shares.md) as a code, so that a
   substitute scans it from the librarian's phone at the rehearsal. No login, limited by the
   link's expiry and instruments. The smallest step, without a data model change.
2. **Contents PDF and labels:** a code on the table of contents PDF of any collection, and as a
   label for its physical folder or binder, opens the collection in SAM. The contents PDF that
   guests get through a share link has no code, as they have no login.
3. **Is this printout still current?** The code on the contents PDF also carries the state it was
   printed from, and the page says what changed since: pieces added, removed or moved. Most
   useful for folders, which are in use for years while pieces come and go. Shares the list of
   changes with [notifications](#notifications--digest--idea).

Rules for all of them:

- **Printed codes open the normal page behind the login**, with the reader's usual access. A
  share link lets in everyone who has it, so its code is for the screen and never put on a
  printout by default.
- **Printed codes last for years:** the addresses must stay stable, and a change of domain needs
  a redirect from the old one.
- **A scan can lead to a collection the reader doesn't see**, e.g. outside its
  [visibility window](features/collections.md#releasing). The page then says "not available to
  you at the moment", in the same words whether or not the collection exists.

**Stakeholders:** S1 (music librarian), S3 (Musiker), S3b (Guest musician)
**Effort:** Low (codes for parts, share links and collections), Medium (what changed since the printout)

---

### Double-sided sheets ("printed together with") — `idea`

Many wind band editions print two pieces on one sheet, one per side (march-book format);
in a legacy catalogue this is often the norm, not the exception. SAM has no way to say so:
the legacy migration keeps the back side only as free text in the notes ("Rückseite: …"),
and a piece a band owns on two different double-sided sheets is merged into one sheet
with the parts of both copies (`DuplicateSheets` in the `migration` module) — which part is
on which copy is lost.

Idea: a symmetric link between two sheets, shown on both sheet details ("Back side: …").
To decide first: whether the link belongs to the sheet or to the physical copy (the same
piece can sit on the back of different pieces, with different part sets — that points to
physical copies as their own concept, next to [physical location & condition](#physical-location--condition-on-instrumentations--done)).
What it would enable:

- **Lending:** borrowing one piece takes the other along ([checkout / lending tracking](#checkout--lending-tracking--idea)).
- **Coverage:** whether a piece is playable from one copy, not only from all copies together.
- **Migration:** most "Rückseite: …" notes name a sheet whose own note points back, so the
  links can be created from the legacy notes, and the merged duplicates split up again.

**Stakeholders:** S1 (music librarian), S3 (Musiker)
**Effort:** Medium (data model decision, migration, sheet detail UI)

---

### Mobile part capture — `idea`

Turn a phone into a scanner at the archive cabinet: a mobile-friendly capture page (PWA,
camera access) photographs a part page by page, detects and straightens the page edges,
improves contrast, combines the pages into one PDF, and hands it straight to the existing
[AI classification](features/ai-classification.md) workflow.

That makes digitising the physical archive something any member can help with in spare
minutes, not only whoever sits at the flatbed scanner. Image clean-up can run in the
browser (e.g. OpenCV.js) or server-side next to the existing PDF rendering in
`DocumentUtils`. Pairs well with [QR codes on physical folders](#qr-codes--idea):
scan the folder's QR code, then capture its parts.

**Stakeholders:** S1 (music librarian), S3 (Musiker helping with digitisation)
**Effort:** Medium

---

### Splitting and cleaning up scans — `idea`

Whoever scans a whole set in one go ends up with one long PDF, which today has to be cut into
parts outside SAM before the upload.

- **Split by part:** upload the combined PDF once; SAM suggests where each part begins (text on
  the page first, AI only where there is none) and which part it is. The librarian corrects the
  cuts and the parts in a page overview, and all parts are saved together.
- **Clean up pages:** straighten, crop, rotate and leave out pages, and cut an A4 scan with two
  A5 pages into two.

The suggestion is never applied without a look: old scans are read wrongly often enough. The
suggested part can reuse the matching that already compares file names with a piece's parts
([Documents](features/documents.md#document-features)). Page clean-up is the same work as in
[mobile part capture](#mobile-part-capture--idea), so build it once for both.

To decide first: whether the uploaded original is kept next to the parts cut from it.

**Stakeholders:** S1 (music librarian)
**Effort:** Medium (splitting by hand), Medium–High (with suggestions and clean-up)

---

## 2. Repertoire Planning

### Performance history — `done`

Know when and where a piece was performed. A past setlist already has the date, the venue and the
pieces, so it is the record; nothing has to be filled in after a concert.
Feature: [Collections](features/collections.md#performance-history), decision:
[ADR-0025](architecture/decisions/adr-0025-performance-history.md).

Unlocks downstream features:
- ~~"When did we last play this?"~~ — done (2027-01): on the [piece](features/collections.md#performance-history)
- ~~Copy a setlist for another day~~ — done (2027-01), and deleting a past one [asks first](features/collections.md#performance-history)
- ~~"What haven't we played for years?"~~ — done (2027-01): [order and filter](features/search-discovery.md#filter-dimensions) of the sheets list
- ~~Suggestions that know what was played~~ — done (2027-01): the [AI setlist assistant](features/ai-setlist-assistant.md) and [Entdecken](features/search-discovery.md#explore-view)
- "What did we play at the summer concert 2023?" — queryable from the collection/setlist
- ~~Input for GEMA reporting~~ — done (2027-01): [GEMA setlists for a period](features/collections.md#gema-setlists-for-a-period)
- Basis for archive statistics (pieces never performed)

**Stakeholders:** S1 (music librarian), S2 (Dirigent)
**Effort:** Medium

---

### Booklets — `planned`

Named, ordered compilations of sheets that exist as a physical binder or printed book (e.g.
"27 Weihnachtslieder", "Gotteslob"), each sheet with its position/number in the booklet.
Distinct from collections: a booklet mirrors a fixed physical object, while a setlist or folder
is a working selection.

The API contract already exists in the `api` module (`BookletsResource` with the
`CollectionSheetsResource` sheets sub-resource, `Booklet` DTO) and the UI has an unused
`BookletsApiService`, but there is no server implementation, entity or migration yet — requests
to `/api/booklets` return 404. Kept deliberately as the starting point (decision 2026-10-04).
Open question before implementing: reuse the collection item model (`CollectionItemsResource`)
instead of the older sheet-only sub-resource?

**Stakeholders:** S1 (music librarian), S3 (Musiker)
**Effort:** Medium (entity + migration + service + UI)

---

### Concert programme export — `done`

**Implementation note:** TOC export via `CollectionTocService` is complete; per-entry programme notes (future enhancement).

Generate a print-ready output (PDF or formatted HTML) from a setlist. Each entry shows:
ordered position, title, composer/arranger, duration, and optional programme notes
(free text per setlist entry).

The Dirigent writes the programme notes; the music librarian or admin triggers the export.
The output is suitable for printing as a concert booklet or sharing as a public PDF.

Depends on: performance history (for date/event context), setlists (already exist).

**Stakeholders:** S2 (Dirigent)
**Effort:** Medium

---

### Acquisition wish list — `idea`

Any authenticated user can submit an acquisition request: piece title, reason, urgency.
The music librarian sees a queue and tracks status:

`requested` → `approved` → `ordered` → `received` → `archived`

When a piece transitions to `archived`, it links to the newly created sheet entry.

**Extension: suggestions for a concert.** A request can name the setlist it is meant for, so that
members suggest pieces while a programme is being planned, both from the archive and to buy. The
conductor sees them next to the setlist, with what the new pieces would cost together (see
[cost tracking](#cost-tracking-per-acquisition--idea)), and takes them over or declines.

**Stakeholders:** S2 (Dirigent), S3 (Musiker), S1 (music librarian)
**Effort:** Low–Medium

---

### Placeholder for a piece not in the archive — `idea`

A setlist entry is either a piece from the archive or a text, so a programme can't contain a piece
the band is still thinking of buying. A placeholder holds title, composer, length and estimated
price:

- It counts in the [running order](features/collections.md#running-order) and in the programme's
  costs, and is marked as "not in the archive yet".
- It can come from an [acquisition request](#acquisition-wish-list--idea) or start one.
- Once the piece is in the archive, one click replaces the placeholder and keeps its position.
- Members see it only as a title, as there are no parts; coverage leaves it out and says so.
- Releasing a setlist with placeholders asks first.

This keeps planning in the setlist, instead of a separate concert planner that would drift apart
from it.

**Stakeholders:** S2 (Dirigent), S1 (music librarian)
**Effort:** Low–Medium (a third item type, running order, exports)

---

### Part ordering pipeline — `idea`

When coverage evaluation shows `INCOMPLETE`, the Dirigent or music librarian can flag a missing
voice as "to order." Track: which part, from which publisher, ordered on, expected
delivery, cost, received on.

Can be implemented as a lightweight status on the voice-level coverage result, or as a
separate procurement entity. Closes the loop between coverage gaps and physical
acquisition.

**Stakeholders:** S1 (music librarian), S2 (Dirigent)
**Effort:** Medium

---

### Minimum viable setlist — `idea`

Given a subset of musicians present at a specific rehearsal, compute which pieces from
the full repertoire are actually playable tonight. This is the inverse of the standard
coverage evaluation: instead of asking "does this piece work for our full ensemble?",
ask "given who is here, what can we play?"

Flow: Dirigent selects which ensemble voices are occupied tonight (or which musicians are
absent) → SAM re-runs coverage against that reduced configuration → returns a filtered
list of `COMPLETE` or `PLAYABLE` pieces.

Requires musician–instrument assignment (Section 3) as a foundation, or alternatively
a simpler "mark voice as absent" toggle per session.

**Extension: availability-aware coverage for a concert date.** The same question,
asked ahead of time: "can we play this setlist on 14 June, when two trumpets and the tuba
are away?" Members record absences (date ranges) themselves, and a setlist with a date
evaluates coverage against the line-up that will actually be there. Pieces that become
unplayable are flagged early enough to swap them out or find a substitute (see
[substitute finder](#substitute-musician-finder--idea)). Needs an absence table on top of
the existing memberships; the coverage engine is reused unchanged.

**Stakeholders:** S2 (Dirigent)
**Effort:** Medium
**Depends on:** Musician–instrument assignment (done); absence model for the concert-date variant

---

### Rehearsal notes per setlist entry — `idea`

A conductor-specific annotation tied not to the piece globally but to a specific
occurrence of it within a setlist: "Focus on bars 32–48, tempo ♩=120, watch the key
change at letter C."

Distinct from the global `notes` field on a sheet, which is permanent archive context.
Rehearsal notes are ephemeral and session-specific — they change from rehearsal to
rehearsal and are only relevant while the setlist is active.

Data model addition: a `notes` field on the `CollectionSheet` join entity (the link
between a collection/setlist and a sheet), which already exists.

**Extension: conductor markings shared to all parts.** Some notes apply to every
player: "cut bars 33–48", "repeat only once", "start at letter C". The conductor enters
them once per setlist entry and they appear as a cover note (or a stamped overlay) on
every part of that piece: in the [personal concert folder](#personal-concert-folder--idea),
in My Parts and on shared links. Today this goes round by word of mouth, and someone
always misses it.

**Stakeholders:** S2 (Dirigent)
**Effort:** Low (the join entity already exists; add a field + UI textarea); the overlay on parts is Medium

---

### Running order with times — `done`

With a start time, minutes for texts and intervals, and a time between two pieces (applause,
changing sheets), each entry of a setlist gets a clock time, and the conductor sees when the
concert ends; the times follow when the order changes, and are in the programme PDF. See
[Collections & Setlists](features/collections.md#running-order);
[#549](https://github.com/fhm84/sam/issues/549). The venue came with the [home dashboard](#home-dashboard--done).

**Stakeholders:** S2 (Dirigent), S1 (music librarian)
**Effort:** Low–Medium (migration for the new fields)

---

### Programme flow analysis — `idea`

Show how a setlist flows across its pieces: tempo curve, key sequence, difficulty,
running time and genre mix, as a small chart on the setlist page. Warn about common
programme mistakes: "three marches in a row", "same key three times in a row", "the two
hardest pieces back to back", "8 minutes over the planned length".

The [AI setlist assistant](#ai-setlist-assistant--done) could use the same rules to
suggest a better running order. Uses the tempo, tonality, duration and difficulty fields
that already exist; no new data needed.

**Stakeholders:** S2 (Dirigent)
**Effort:** Low–Medium

---

### Rehearsal planning & readiness — `idea`

Working back from the concert date, spread the remaining rehearsals across the setlist
by difficulty and how ready each piece is. Musicians mark per piece "comfortable" /
"needs practice" (optionally per passage), and the conductor sees a readiness heatmap per
piece and section to decide what to rehearse next.

**Stakeholders:** S2 (Dirigent), S3 (Musiker)
**Effort:** Medium
**Depends on:** Role-aware access (musicians writing their own readiness)

---

### Archive past setlists — `done`

Past setlists can be put out of the way without deleting them, since they are the record of what
was played: whoever may change a collection can archive it, by hand, so it covers folders and
setlists without a date as well. Archived ones are left out of the list and the search unless the
"Archived only" filter is on. Sheets have no such flag: all of them stay in the archive's list.
See [Archiving](features/collections.md#archiving).

This is not the [visibility window](features/collections.md#releasing): `visibleUntil` ends the
members' access, while the librarian and conductors keep seeing the setlist in the list.

**Stakeholders:** S1 (music librarian), S2 (Dirigent)
**Effort:** Low

---

### AI setlist assistant — `done`

A tool-grounded AI assistant that helps build a setlist and draft the spoken text between
songs. See [AI Setlist Assistant](features/ai-setlist-assistant.md).

**Implementation note:** Backend (ensemble FK, candidate-retrieval tool, `SetlistAssistant` /
`ProgrammeTextDrafter` AI services, both endpoints, event logging with token usage, draft-text
language passed from the UI's active locale) is done and tested (162 server tests pass). Angular
UI (assistant drawer + draft-text action) is implemented and browser-verified end-to-end with
Playwright, including a real round-trip to OpenAI (blocked only by account credits, not a code
issue). Fixed along the way: a stray open-ended `@babel/core` override in
`ui/src/main/webui/package.json` that let Babel 8 leak in and broke `ng serve` for the whole app
(unrelated to this feature, now pinned to exact 7.29.7), and a PrimeNG `p-table` OnPush
stale-binding bug where the draft-text button's loading state needed to be a signal rather than a
plain property to render correctly.

- **Program builder** — the Dirigent gives free-text goals/constraints ("45 min opener,
  upbeat, avoid two marches in a row") for an existing setlist. An AI service with tool
  access searches the real repertoire (filtered by ensemble coverage status, duration,
  genre, difficulty, tags) and returns ranked suggestions with rationale — real sheet IDs
  only, never invented pieces. Reuses the tool-calling pattern already established by
  `ClassificationAgent`.
- **Programme text drafting** — for a text item between two pieces in the setlist, draft a
  short spoken intro from the neighboring piece's metadata, for the Dirigent to review and
  edit before use.

**Explicitly out of scope:** rehearsal-planning hints for the Dirigent (that's the
deterministic gap-report/recommendation-solver work under "Coverage breakdown
enhancements" above, not an LLM task) and free-form new-song-idea suggestions (no
grounding data source yet — would just be hallucination).

**Stakeholders:** S2 (Dirigent)
**Effort:** Medium
**Depends on:** Ensemble FK on `SheetCollection` (see "Sheet metadata enrichment" above)

---

## 3. Musician-Facing

### Musician profile enrichment — `done`

**Done:** all fields shipped (migration `V1.1.2__MusicianFields.sql`, now `V1.1.2__MemberFields.sql`, `MusicianStatus`,
`MusicianRole`, `musician_instruments` junction table) together with the Angular musician
form. See [Members](features/members.md). The contact fields are returned only to the
music librarian and the admin ([read access by role](features/api-surface.md#read-access-by-role)).

Added missing fields to the `Musician` entity surfaced in the Claude Design mockup
(`Create Flows (PrimeNG).html`).

Fields added:
- **email** and **mobile** — contact details for self-service folder access and
  part distribution
- **notes** — free-text textarea, librarian/admin-visible only (vacation patterns,
  instrument quirks; no health data, see [members](features/members.md))
- **status** — enum (`ACTIVE` / `INACTIVE` / `INVITED` / `PENDING`); drives the
  "Active member" toggle in the UI
- **lastInviteSentAt** — timestamp tracking whether an invite email was sent for
  self-service onboarding
- **role** — enum (`MEMBER` / `GUEST` / `SUBSTITUTE` / `CONDUCTOR`); general role
  independent of per-ensemble `conductor` flag on `EnsembleMembership`
- **global instruments** — new `musician_instruments` junction table linking musicians
  to the instruments they *can play*, with an `isPrimary` flag; distinct from the
  per-ensemble `EnsembleMembership.instrumentId`

**Decision:** `name` field stays as a single full-name string — no first/last split.

**Stakeholders:** S1 (music librarian), S3 (Musiker)
**Effort:** Medium

---

### Person catalogue and member profiles — `done`

**Done** (#259): the `musicians` table became a `persons` catalogue (everyone credited on
sheets) and an optional `members` profile with the same id, so a conductor who arranges stays
one record and personal data lives in one place
([ADR-0015](architecture/decisions/adr-0015-person-catalogue-and-member-profile.md)). The
role moved onto each ensemble seat, the status split into membership status and a derived
onboarding state; deleting a member erases the profile and its audit history, former members
are erased after the retention period, own data is on the My data page, duplicates can be
merged. See [Members](features/members.md) and [People](features/people.md).

**Open follow-ups:** member lists load each person separately (eager `@OneToOne` without a
fetch join; Quarkus batches 16 at a time) — fetch-join if lists grow; the `MEMBER` role
default is set in several places; `INVITED` can't occur until an invite flow writes
`lastInviteSentAt`.

**Stakeholders:** S1 (music librarian), S3 (Musiker)
**Effort:** Medium to large (schema, API, `cli`, UI)

---

### Musician–instrument assignment within ensemble — `done`

Link a `Musician` entity to an ensemble, optionally specifying which voice and instrument
they play. Enables:

- Automated part distribution lists ("Hand Trumpet 1 folder to Hans")
- Personal "my parts" view for an authenticated musician
- Minimum-viable setlist (see Section 2)

**Done:** `EnsembleMembership` data model (musician + ensemble + voice + instrument +
conductor flag), REST API (`/ensembles/{id}/members`), management UI in the ensemble
detail page, and the "My Parts" view (`GET /api/me/parts`, Angular route `/my-parts`).
Musicians are linked to system accounts via `userId` (OIDC subject) on the `Musician`
entity — no separate `User` entity.

**Matching strategy:** instrument-based across all memberships. A musician who doubles
(e.g. Bb Trumpet + Flugelhorn) sees all matching instrumentations. Results are grouped
per sheet — one row per sheet with all matching parts shown as chips.

**Update (verified 2026-09-08):** frontend OIDC is fully wired (`angular-auth-oidc-client`);
the "My Parts" view (`/my-parts`) resolves the real logged-in user's `sub` claim end-to-end,
not a stub. The remaining gap is UI role-awareness, not identity plumbing — see "Full RBAC
remaining work" below.

**Stakeholders:** S3 (Musiker), S1 (music librarian)
**Effort:** Medium–High (requires auth foundation)

---

### Preferred part per seat — `idea`

SAM matches parts by instrument only, so every Bb trumpeter gets the 1st, 2nd and 3rd trumpet,
in [My Parts](features/my-parts.md) as well as in "Download my parts". That is on purpose, as
small bands swap parts freely, but somebody who always plays 2nd trumpet has to pick it out of
every piece.

- An optional, ordered list per seat, e.g. "2nd, else 3rd, else 1st", set by the librarian and,
  if wanted, by the members themselves.
- The first part of the list that a piece has is *the* part: shown first and used for "Download
  my parts" and the [next concert](features/ui-personalisation.md#next-concert). The other parts
  of the instrument stay one tap away.
- Without a list, everything stays as it is today.
- It only sorts and preselects. Who may read what doesn't change
  ([ADR-0021](architecture/decisions/adr-0021-access-model.md)).

To decide first: how a preference finds its part, as part labels are free text ("1.", "1st
Trumpet", "Solo") and voices have no part number.

The [personal concert folder](#personal-concert-folder--idea), the
[part distribution list](#part-distribution-list--idea) and the
[print run](#print-run-for-missing-copies--idea) would all use it.

**Stakeholders:** S3 (Musiker), S1 (music librarian)
**Effort:** Medium
**Depends on:** [Musician–instrument assignment](#musicianinstrument-assignment-within-ensemble--done) (done)

---

### Checklist for a new member — `idea`

Several steps in different places make a new member ready to play, and a forgotten one shows up as
an empty "My parts". A checklist on the member's page, for the librarian and the admin, shows what
is done and links to what isn't:

- has a seat with an instrument in an ensemble
- invited, and login linked (the [onboarding state](features/members.md) exists already)
- [preferred part](#preferred-part-per-seat--idea) set, if the instrument has several
- current collections [handed out](#personal-concert-folder--idea), digitally or on paper

Everything is derived from existing data, nothing is ticked by hand; the last two lines appear once
those features exist. Members who play from paper don't need a login, so that line is optional for
them.

**Stakeholders:** S1 (music librarian), S4 (Administrator)
**Effort:** Low

---

### Mobile-first quick-lookup view — `idea`

A stripped-down, mobile-optimised page showing only what a musician needs while standing
at the archive cabinet:

- Piece title
- Instrument / part label
- Archive location
- Condition badge

Accessible via the QR code on the physical folder or via direct search. No metadata
panels, no coverage, no batch actions — just the essentials readable at arm's length.

First step (`done`, 2026-12): the archive location of their own parts in My Parts
([#547](https://github.com/fhm84/sam/issues/547)).

**Stakeholders:** S3 (Musiker)
**Effort:** Low (new route + minimal component, reuses existing API)

---

### Part distribution list — `idea`

Before a rehearsal, the music librarian generates a list: for each instrumentation of a
given piece, which musician should receive which physical folder. Requires
musician–instrument assignment (see above).

Output: a simple printed checklist or PDF.

**Stakeholders:** S1 (music librarian)
**Effort:** Low (once musician–instrument assignment exists)

---

### Print run for missing copies — `idea`

Handing out a piece on paper means counting what is in the folder and printing the rest, part by
part. SAM could do the counting:

- Per part, it suggests how many copies the ensemble needs, from its active seats. The librarian
  enters how many are there and can change both numbers.
- The result is one PDF with only the missing copies, each part as often as it is needed, in
  [score order](features/instruments.md#score-order), ready to send to the printer.
- For duplex printing, a part with an odd number of pages gets a blank page, so that no part
  starts on the back of another.
- Parts without a file are listed, as they can't be printed.

The paper counterpart of the [part distribution list](#part-distribution-list--idea), and the
merged PDF exists already. How many players share a part is a guess without a
[preferred part per seat](#preferred-part-per-seat--idea). Pieces whose
[rights status](features/sheets.md#rights-status) doesn't allow copies need a warning.

**Stakeholders:** S1 (music librarian)
**Effort:** Low–Medium

---

### Personal concert folder — `idea`

The digital counterpart of the part distribution list above. One click on a setlist
creates, for each musician, a single PDF of *their* parts in programme order, with a
table of contents, page numbers and the setlist's
[conductor markings](#rehearsal-notes-per-setlist-entry--idea). Two layouts: a
print-ready booklet (duplex, page-turn friendly) and a tablet version. Delivered in My
Parts, or as a share link for guest players.

**Handing out a collection** is one decision with two ways to deliver it:

1. **Who plays what.** For a collection, SAM suggests a part per member and piece, from their
   seat and their [preferred part](#preferred-part-per-seat--idea); the librarian or the
   conductor corrects it ("Anna plays 3rd in this one"). Only the corrections are stored, so the
   rest follows when a seat or a part changes. It works for the whole ensemble, for one member
   (somebody new), or for an instrument without a member (a substitute).
2. **Digital:** nothing is sent. Once the collection is released, the assigned part is the one
   shown first in My Parts, the collection and the next concert, and the one in "Download my
   parts", in any of its formats.
3. **On paper:** a print job for one member or for all who play from paper, sorted by member (a
   stack per folder) or by part, with the contents page in front of each stack.

A setting per member, paper, digital or both, decides who is in the print job. Members without a
login count as paper.

Assigning a part gives no access: releasing the collection stays the only way to do that
([ADR-0021](architecture/decisions/adr-0021-access-model.md)). To decide first: what happens when
the assigned part is one the member may not read, e.g. another instrument's for a substitute.

**Change sheet:** when a collection changes after it was handed out, those with paper get one page
("take out no. 7, put the new march in after no. 12") and only the new parts. Uses the same list
of changes as [notifications](#notifications--digest--idea) and the [QR code](#qr-codes--idea) on
the contents page, and needs the date and state of the last hand-out per member.

Suggested order: the print job for one member or instrument (a librarian can't get anybody else's
parts as one file today), then the stored corrections, the print job for all, and the change sheet.

Most building blocks exist: My Parts already resolves who plays which instrumentation,
the batch download already merges PDFs, and setlist items have an order. What's new is
per-musician assembly, the TOC/page-number stamping, and handling parts that have no
digital file yet (listed as "physical only" in the TOC).

First step (`done`, 2026-12): a member's own "my parts as one PDF" starts with a contents page:
page numbers, pieces without a file, and the date it was made
([#548](https://github.com/fhm84/sam/issues/548)); the bookmarks below exist too. Share links have
no merged PDF yet, only single files and ZIPs.

The tablet version is also how SAM connects to sheet music apps (forScore, MobileSheets
and similar): every app can import a PDF, so a plain download is the base. The apps' own setlist
formats come on top, see [sheet music app export](#sheet-music-app-export--in-progress). Two details
make the PDF work there:

- **One PDF outline entry (bookmark) per piece**, so the app shows the setlist as a list
  of pieces instead of one long document.
- **A "generated on …" date** on the title or TOC page. The PDF is a snapshot: a part
  changed in SAM afterwards only reaches the tablet when the musician downloads again,
  and the date makes an outdated copy easy to spot.

Live sync to the apps (a personal feed link, a read-only WebDAV view, or pushing into
each musician's cloud folder) was considered and left out: the download covers every
app, while sync would need a second credential type next to OIDC or stored third-party
credentials. Two-way sync of annotations is out of scope, as each app stores them in its
own format.

**Stakeholders:** S1 (music librarian), S3 (Musiker), S3b (Guest musician)
**Effort:** Medium

---

### Sheet music app export — `in progress`

"Download my parts" in the format of a sheet music app, so that a concert arrives there as a
setlist with one score per piece instead of one long PDF. Which app matters differs from band to
band: each format is one class behind a common interface, so that somebody who uses an app can
contribute it ([ADR-0022](architecture/decisions/adr-0022-parts-export-formats.md)).

The ZIP and the merged PDF are behind the interface, and forScore and MobileSheets are the first
apps (2026-12). Both document an open format; they are marked experimental until somebody confirms
them on a device (testers wanted: forScore [#562](https://github.com/fhm84/sam/issues/562),
MobileSheets [#564](https://github.com/fhm84/sam/issues/564)). For contributors:
[Add your sheet music app](architecture/concepts/sheet-music-app-formats.md).

Tasks: [implementation plan](plans/sheet-music-app-export.md)

**Stakeholders:** S3 (Musiker), S2 (Dirigent)
**Effort:** Medium

---

### Reference recordings & practice mode — `idea`

Link one or more reference recordings to a sheet: a YouTube/Spotify link (found via a
search helper) or an uploaded audio file, for example the band's own concert recording.
In My Parts, a musician sees their part next to the recording and can practise along.
A later step could add slow-down playback and loop sections.

Recordings can already be stored as `AUDIO` attachments, but only be downloaded. A player on the
sheet's page, in My Parts and in the setlist is therefore a useful first step on its own, so
that a musician can listen to a whole programme on the phone.

Uploaded recordings use the existing storage layer. Recordings of the band's own
performances need a rights check before being shared outside the band.

**Stakeholders:** S3 (Musiker), S2 (Dirigent)
**Effort:** Low (links) to Medium (upload + player)

---

### Substitute musician finder — `idea`

When availability-aware coverage (see
[minimum viable setlist](#minimum-viable-setlist--idea)) shows a gap for a concert,
suggest musicians who could fill it: those with role `GUEST` / `SUBSTITUTE` who play the
missing instrument, from the global `musician_instruments` list. One click sends them a
share link containing only the parts they would play.

**Stakeholders:** S1 (music librarian), S2 (Dirigent), S3b (Guest musician)
**Effort:** Low–Medium
**Depends on:** Availability-aware coverage, [instrument-limited setlist sharing](#instrument-limited-setlist-sharing--done)

---

## 4. Statistics & Reporting

### Home dashboard — `done`

One [start page](features/ui-personalisation.md#home-page) whose content depends on the role
(2026-12, [#193](https://github.com/fhm84/sam/issues/193)). Everyone sees the next concert with its
venue, members also its programme with their own parts. The librarian and the admin get two tabs:

- **Inbox:** what waits, what happened in the archive, and a quick upload.
- **Ensemble:** how much of the archive an ensemble can play, the voices missing most often and the
  pieces that lack one required voice. Conductors see it for their ensembles.

Not built, as ideas: Explore shelves as a teaser, and a review status for imported pieces.

---

### Business metrics in Grafana — `idea`

The existing Prometheus/Grafana stack (`monitoring/grafana/dashboards/sam.json`) only
covers ops metrics — HTTP request rate/latency/errors, JVM heap/GC, HikariCP pool, AI
classification duration, LLM token usage. It has no business-entity counts (total
sheets, collections, musicians, ensembles, instruments, voices).

Add Micrometer gauges for these counts (e.g. via a scheduled or on-demand repository
count query) so they're scraped by Prometheus and can be charted in Grafana alongside
the ops panels — distinct from the in-app "Home dashboard" KPIs below, which are
read-in-the-UI rather than an ops/trend view.

**Stakeholders:** S4 (Administrator)
**Effort:** Low (Micrometer gauge registration + a new Grafana panel)

---

### Archive dashboard — `idea`

A single overview page for the music librarian and Dirigent summarising archive health:

- Total sheets; % with at least one digital document attached
- Condition breakdown across all instrumentations (GOOD / WORN / DAMAGED / LOST counts)
- Coverage status distribution for the active ensemble (COMPLETE / PLAYABLE / INCOMPLETE)
- Pieces with no digital files (candidates for digitisation)
- Pieces never performed (candidates for review / disposal)
- Most recently added and most recently performed pieces

**Stakeholders:** S1 (music librarian), S2 (Dirigent), S4 (Administrator)
**Effort:** Medium (aggregation queries + a new dashboard route)

---

### GEMA reporting export — `done`

**Implementation note:** `GemaSetlistService` (Apache POI xlsx) fills GEMA's template for a setlist, and
(2027-01) for all concerts of a [period](features/collections.md#gema-setlists-for-a-period), one file each.

SAM already stores ISWC and GEMA work numbers per sheet.

**Stakeholders:** S4 (Administrator), S2 (Dirigent)
**Effort:** Low

---

### Automatic rights hints — `idea`

Use rights data SAM already stores to give hints, not legal verdicts:

- **Likely public domain:** composer (and arranger) death year + 70 years has passed →
  suggest `rightsStatus = PUBLIC_DOMAIN` for review.
- **Expiring arrangement rights:** `arrangementRightsUntil` within the next N months →
  shown on the home dashboard / in the [notifications digest](#notifications--digest--idea).
- **GEMA prefill:** leave pieces marked `gemaReportable = NO` out of the
  [GEMA setlists](features/collections.md#gema-setlists-for-a-period), which list every piece today.

**Stakeholders:** S1 (music librarian), S4 (Administrator)
**Effort:** Low (fields exist; a rule service + UI badges)

---

## 5. Access Control & Sharing

### Setlist public page (guest access — minimal) — `done`

**Implementation note:** Implemented as part of the Share Links feature (see below). The
music librarian creates a resource-scoped share token for a collection via
`POST /api/shares`. The resulting public URL (`/share/{token}`) renders the
collection's programme — title, composer, duration — without requiring login. Download
links for attached documents are also included (a superset of the original spec).

Publish a setlist as a read-only, unauthenticated page at a shareable URL. No login, no
account. The music librarian or Dirigent marks a collection as "shared" and shares the link
(e.g. via WhatsApp group before a concert).

This is the simplest implementation of S5 (Guest) access and avoids the need for a full
auth model.

**Stakeholders:** S2 (Dirigent), S5 (Guest)
**Effort:** Low
**Depends on:** None (collections already exist)

---

### Full role-based access control (RBAC) — `done`

**Done (Phase 1–3):**
- `EnsembleMembership` data model with `userId` on `Musician` for OIDC identity linking
- Quarkus OIDC extension configured (`quarkus-oidc`); dev profile points to the local Pocket ID (Keycloak 26 optional, see below)
- Keycloak realm export (`keycloak/sam-realm.json`) with roles, test users, and groups claim mapper
- `docker-compose.keycloak.yml` for local development
- `CurrentUserService` — reads JWT subject and realm roles (ensemble membership comes from the database; the unused `ensemble:{UUID}` group logic was removed, #219)
- `@Authenticated` + `@RolesAllowed` enforced on all resource implementation classes; test profile uses `%test.quarkus.oidc.enabled=false` + `@TestSecurity` for auth-specific tests

**Roles implemented:** `admin` · `music_librarian` (Keycloak realm roles; Pocket ID groups `sam-admin` / `sam-music-librarian`)

**Done:** Frontend OIDC integration (`angular-auth-oidc-client`) and the "My parts" view
scoped to the logged-in musician's ensemble memberships (`/my-parts`, `GET /api/me/parts`)
— both verified working end-to-end as of 2026-09-08.

**Done (Phase 4, 2026-10-24):** read access decided per endpoint, event log admin-only,
musicians' personal data for the librarian only, and a role-aware UI: `roleGuard` on the
routes, menu items filtered by role, write actions hidden from users without a write role.
`RoleEnforcementTest` checks every role-restricted endpoint; collection visibility is
enforced (#243); the UI's roles follow a token refresh (#249); readers see the fields that
used to be only in edit dialogs (#251). Phase 4 is complete (tracking issue
[#129](https://github.com/fhm84/sam/issues/129)); who may read what is in
[API surface](features/api-surface.md#read-access-by-role).

**Done (Phase 5, access model, 2026-12):** members see only the collections released to their
ensemble, a flag on the member profile opens the whole archive, conductors write and share
their ensemble's collections, substitutes get their own instrument's parts, logins without an
active seat see only their own data, favourites are personal, own parts are highlighted and the
home page gathers a member's collections. Decided in
[ADR-0021](architecture/decisions/adr-0021-access-model.md) ([#341](https://github.com/fhm84/sam/issues/341));
the read restriction goes live with `SAM_ACCESS_RELEASED_ONLY` at go-live.
Also open, not part of that plan: a [shared ensemble context](#shared-ensemble-context--idea)
in the UI.

**Stakeholders:** All
**Effort:** High
**Auth provider chosen:** Self-hosted Pocket ID by default, Keycloak 26 as an alternative ([plan](plans/pocket-id-provider.md))

---

### Pocket ID as default OIDC provider — `in progress`

Replace Keycloak as the default login provider with self-hosted Pocket ID: one small
binary instead of Keycloak plus its own Postgres, and passkeys instead of passwords for
members who log in only a few times a year. Keycloak stays a supported alternative,
selected by one setting. Pocket ID keeps groups out of access tokens, so user roles come
from userinfo and the `cli` service account's role from an API permission (spike
2026-10-17, works end to end in dev).

**Stakeholders:** S4 (Administrator), all users who log in
**Effort:** Medium
→ [plan](plans/pocket-id-provider.md) · [#210](https://github.com/fhm84/sam/issues/210)

---

### Shared document links — `done`

**Implementation note:** Fully implemented. The `shares` table stores resource-scoped
tokens (one token = one resource: a sheet instrumentation or a collection).
`POST /api/shares` creates a token; `GET /api/public/shares/{token}` is the unauthenticated
endpoint. The Angular `shares` page lists all tokens for the current user with copy-link
and revoke actions. The `public-share` page renders the resource for unauthenticated
visitors with download links. All share-link access is logged in `event_log` with the
`shareTokenId` column (userId/username set to null on share-link requests).

Allow a specific document (e.g. a scanned part) to be shared via a time-limited or
permanent public URL, independently of full guest access. The music librarian generates the
link; anyone with it can download the file.

Tokens are resource-scoped (one token = one resource), not broad API keys.

**Stakeholders:** S1 (music librarian), S3b (Guest musician)
**Effort:** Low–Medium

---

### Instrument-limited setlist sharing — `done`

**Done:** a `COLLECTION` share link can be limited to one or more instruments ("send the
trumpet parts for this concert to the guest trumpeter"): the share dialog offers *Only parts
for*, stored as `instrumentIds` on the share (`share_instruments`, migration
`V1.1.16__ShareInstruments.sql`). The guest page, the ZIP and single-part downloads cover only
those instruments' parts; the programme (TOC) still lists every piece. See
[Shares](features/shares.md#instrument-limited-collection-links).

**Stakeholders:** S1 (music librarian), S3b (Guest musician)
**Effort:** Low–Medium
Part of the [access model](architecture/decisions/adr-0021-access-model.md) (task 14, [#355](https://github.com/fhm84/sam/issues/355)): the default way to give substitutes their parts.

**Depends on:** Shared document links (already done)

---

### Collection visibility & cover — `done`

**Done:** shipped in migration `V1.1.3__CollectionFields.sql` with a visibility dropdown and
a cover colour picker in the collection form. `visibility` is enforced on reads since #243
([Collections](features/collections.md)). **Leftover:** `coverImageId` exists, but no upload control sets it yet (tracked in
[attachment metadata](plans/attachment-metadata.md)).

Added missing fields to `SheetCollection` surfaced in the Claude Design mockup
(`Create Flows (PrimeNG).html`).

- **visibility** — enum (`WHOLE_ENSEMBLE` / `ADMINS_ONLY` / `PRIVATE`); meant to control
  who can see the collection: `ADMINS_ONLY` the music librarian and the admin, `PRIVATE`
  its creator and the admin (a draft). The design shows a "Whole ensemble" dropdown in the create dialog; limiting
  `WHOLE_ENSEMBLE` to that ensemble's members (`EnsembleMembershipEntity`) is not done.
- **coverColor** — string (hex or named swatch); displayed as an initial-based
  gradient tile in the collection list.
- **coverImageId** — nullable UUID reference to an uploaded document/attachment;
  overrides the color swatch when set.

**Decision:** `CollectionType` enum stays as-is (`FOLDER` / `SETLIST`). The UI maps
design labels: Concert → `SETLIST`; Season / Rehearsal / Custom → `FOLDER`.

**Stakeholders:** S1 (music librarian), S2 (Dirigent)
**Effort:** Low–Medium

---

### Watermarking on shared / downloaded documents — `idea`

When a document is downloaded via a shared link or a guest-accessible URL, optionally
overlay a watermark on the PDF: e.g. "Property of [Ensemble Name] — for rehearsal use
only" or "Not for redistribution."

The watermark text is configurable per ensemble. Applied on-the-fly at download time
(the stored original is never modified). Relevant for copyright compliance and controlled
distribution of licensed material.

Implementation: PDF watermarking via Apache PDFBox (already a dependency for text
extraction).

**Small and traceable rather than a large logo.** A big logo across scanned notes hurts
legibility, and a faint one doesn't stop copying. What helps with licensed material is a
small stamp in the page margin: the band's logo (from [band branding](#band-branding-logo-and-name--in-progress),
optional) plus a line such as "Musikverein X · for rehearsal use only · share '<label>' ·
2026-11-22". If a part turns up where it shouldn't, the stamp names the share link it
came from. PDFBox can lay the stamp over each page as an extra content stream, without
re-encoding the scanned images, so stamping on every download stays cheap. The stored
master and its [fingerprint](architecture/concepts/storage-and-deduplication.md) never
change.

Open questions:
- Which downloads get it: share links only, or also members' own downloads
  ([My parts](features/my-parts.md))? With members' downloads, the stamp names the member.
- Image attachments (JPG/PNG): skip at first and stamp PDFs only, or stamp images too.
- On by default, or per share (a checkbox when creating the link)?

**Stakeholders:** S1 (music librarian), S4 (Administrator)
**Effort:** Medium
**Depends on:** Shared document links (done); [band branding](#band-branding-logo-and-name--in-progress) for the logo

---

## 6. Operational & Integration

### Lending to partner ensembles — `idea`

Track when physical parts are lent to another ensemble. Record: partner name, contact,
lent on, expected return, returned on. Parts on external loan are flagged in the
instrumentation table and in coverage evaluation (a lent part is temporarily unavailable).

Can be implemented as an extension of the checkout/lending feature (Section 1) with an
"external" flag.

**Stakeholders:** S1 (music librarian)
**Effort:** Low (once internal lending exists)

---

### Coverage breakdown enhancements — `done`

The coverage says why a part counts less, compares the ensembles and recommends voices, following the
design prototype's coverage breakdown.

- ~~**Condition/substitute annotations**~~ — done (2026-12): each part that covers a
  voice says what it counts and why, and in what condition its printed copy is
- ~~**Multi-ensemble context view**~~ — done (2026-12): `GET /sheets/{id}/coverage`
  returns all ensembles at once
- ~~**Ensemble gap report**~~ — done (2026-12): [coverage reports](features/ensembles-coverage.md#coverage-reports), `GET /ensembles/{id}/coverage/gaps` with per-voice missing count
  across the full repertoire; shared with home dashboard "most-missing voices" widget
- ~~**Recommendations**~~ — done (2026-12): which 1–2 voices, if added, would move the
  most sheets from INCOMPLETE → PLAYABLE, `GET /ensembles/{id}/coverage/recommendations`
- ~~**Angular view**~~ — done (2027-01): reasons, condition and the other ensembles in the piece's
  [coverage](features/ensembles-coverage.md#coverage-evaluation), the recommendations on the
  [start page](features/ui-personalisation.md#coverage)

**Stakeholders:** S2 (Dirigent), S1 (music librarian)
**Effort:** Medium

---

### Coverage rule simulation — `idea`

A test view for the ensemble configuration: change voices, options or factors and see
how the coverage of the repertoire would change (which sheets move between COMPLETE,
PLAYABLE and INCOMPLETE) before saving. Reuses the coverage engine on an unsaved ensemble.
Related to the [minimum viable setlist](#minimum-viable-setlist--idea), which varies the
line-up instead of the rules. Only the name survives from the early coverage notes; the
scope is still open.

**Stakeholders:** S1 (music librarian), S2 (Dirigent)
**Effort:** Medium

---

### Coverage rule versioning — `idea`

Record which version of an ensemble's rules (voices, options, factors, `sam.coverage.base-score`)
a coverage snapshot was computed with, so old results can be explained. Envers already keeps the history of ensembles, voices and options; what is missing
is the link from a snapshot to that state. Snapshots are no longer stale since they
[follow every change](#automatic-coverage-snapshot-invalidation--done).

**Stakeholders:** S1 (music librarian)
**Effort:** Medium

---

### Classification queue — `planned`

A batch inbox for working through a queue of unclassified documents. Shown in the
design prototype. Scope and open questions: [plan](plans/classification-queue.md).

The queue sits on top of the existing 2-step classify/apply workflow and adds:
- Inbox tabs: Pending / Skipped / Done
- Per-item confidence ordering and status tracking
- Progress bar with estimated time
- Pause/resume batch control
- Three layout modes: Split (rail + viewer + form), Stack (card-flip), Chat (agent)

Five open design questions must be resolved before implementation begins (see the
plan file). This is a large standalone feature.

**Stakeholders:** S1 (music librarian)
**Effort:** High
**Depends on:** Classification enhancements (see below)

---

### Classification form enhancements — `done`

Richer AI output and a more complete apply request for the 2-step classify/apply workflow
([AI classification](features/ai-classification.md)):

- **Tags + notes** for the piece in the form
- **Document type** — the AI tells a part from a score
- **Fields to check** — those the AI was unsure about are marked, instead of percentages
- **Ranked alternatives** for the piece and the instrument, aliases included
- **Warnings** — a part the piece already has is pointed out, also in the assign and upload target
  dialogs; a piece the archive already has is refused. Left out: missing archive location and
  instrument mismatch, which would show up on many normal scans
- **Analyse again** in the dialog, without an endpoint of its own

**Stakeholders:** S1 (music librarian)
**Effort:** Medium
**Depends on:** None (extends existing classification)

---

### Sheet create wizard — `done`

Three fields shown in the `Create Flows (PrimeNG).html` create wizard were missing from
the data model; all three shipped (migration `V1.1.4__CreateSheetWizardFields.sql`).

- **Pages per part** — free-text string (e.g. "1–2", "6") on `Instrumentation`
- **Source** — free-text string on `SheetMusic` (where the piece came from)
- **Collection link at create time** — `collectionId` on `CreateSheetMusic` to assign
  the sheet to a collection in one step

**Stakeholders:** S1 (music librarian)
**Effort:** Low

---

### Automatic coverage snapshot invalidation — `done`

**Done** ([#137](https://github.com/fhm84/sam/issues/137)): coverage follows every change without
anyone recomputing it. A piece is evaluated again when one of its parts is saved, a whole ensemble in
the background when its voices change. See the
[coverage concept](architecture/concepts/coverage.md) and
[ADR-0023](architecture/decisions/adr-0023-automatic-coverage.md).

**Stakeholders:** S2 (Dirigent), S4 (Administrator)
**Effort:** Medium

---

### Document store hardening — `done`

**Done** (#154): leftover temp files named after the uploaded file could silently corrupt later
uploads with the same name, and uploads to S3 failed (both fixed in d2d1646). New files now go
straight to a random path that never changes, files are deleted only after the commit (and a
rolled-back upload leaves none), code reaches files only through the storage streams, and an
admin integrity check (Configuration page) re-hashes every file and lists damaged, missing and
orphaned files. See [storage](architecture/concepts/storage-and-deduplication.md#document-storage).
Prerequisite for [encryption of stored documents](#encryption-of-stored-documents--planned).

**Stakeholders:** S1 (music librarian), S4 (Administrator)

---

### Encryption of stored documents — `planned`

Protect the stored sheet music against copies of the volume, the bucket or the
backups. Phase A encrypts the backup archives (ops only). Phase B adds opt-in in-app
encryption (`sam.storage.encryption.enabled`): a decorator around the storage provider,
Tink streaming AEAD, with the key kept outside the database and the backups. It does not
protect against licence leaks by legitimate users; for that see
[watermarking](#watermarking-on-shared--downloaded-documents--idea).

**Stakeholders:** S4 (Administrator), S1 (music librarian)
**Effort:** Medium
**Depends on:** [Document store hardening](#document-store-hardening--done) (done)
→ [plan](plans/storage-encryption.md) · [ADR-0011](architecture/decisions/adr-0011-stored-document-encryption.md)

---

### Virus scan of uploaded documents — `done`

SAM can scan every uploaded document with ClamAV, so it doesn't hand an infected file (from a
publisher's mail, a download) to musicians as a download or through a share link. The scan is
opt-in; once on it fails closed: an upload that couldn't be scanned is refused, while reading goes
on. The files already stored are scanned when an admin starts it, and by themselves once a month;
findings are reported, not deleted. The Configuration page and the alerts show how the scanner is.
This closed the "no virus scan" finding of the 2026-11 security review.
See [ADR-0024](architecture/decisions/adr-0024-virus-scan.md) and the
[setup](architecture/production-setup.md#virus-scan-optional).

**Stakeholders:** S4 (Administrator), S1 (music librarian), S3 (musicians, who download the files)
**Effort:** Medium

---

### Tailwind CSS v4 upgrade — `planned`

Move the Angular UI from Tailwind 3.4 to 4.x as one reviewed change. It clears the
Tailwind 3 build-time advisories (`braces`, `micromatch`, `postcss-selector-parser`),
fixes the `min-*`/`max-*` breakpoint variants that don't work today, and replaces the
PostCSS config Angular never read. A trial run showed the official upgrade tool's
output builds but silently drops most utilities, so the plan adds a build guard and a
visual before/after check.

**Stakeholders:** S4 (Administrator)
**Effort:** Small
→ [plan](plans/tailwind-v4.md)

---

### Quarkus 4 migration — `planned`

Move the backend from Quarkus 3.40 to 4.x together with Quinoa 4 and quarkus-langchain4j 2,
which only work as a set. 3.40 is an LTS with fixes until the end of September 2027, so the
plan targets the 4.2 LTS (end of March 2027) after go-live. A trial run on 4.0.2 compiled
after one test-only fix; the work is mostly verification (persistence on Hibernate ORM 8,
login, the Angular dev server, AI classification, metrics, the image).

**Stakeholders:** S4 (Administrator)
**Effort:** Medium
→ [plan](plans/quarkus-4.md) · [#434](https://github.com/fhm84/sam/issues/434)

---

### UI lint follow-ups — `planned`

ESLint gates the UI since the CI pass of 2026-12 ([quality checks](architecture/concepts/quality-checks.md));
three things were left out on purpose:

1. ~~**Accessibility findings**~~ — done: the rules are errors
   ([review F13](reviews/code-structure-review-2026-12-frontend.md#accessibility)).
2. **Prettier**: the config in `package.json` was never enforced; applying it reformats about
   140 of 220 files. Do it as one commit (listed in `.git-blame-ignore-revs`) once the open UI
   branches are merged, then add `prettier --check` to CI.
3. ~~**OnPush everywhere**~~ — done: ESLint rejects eager change detection
   ([review F9](reviews/code-structure-review-2026-12-frontend.md#change-detection)).

**Stakeholders:** S4 (Administrator)
**Effort:** Small

---

### Sheet metadata enrichment — `in progress`

Add missing fields to `SheetMusicEntity` and related entities surfaced in the Claude
Design mockup (`Sheet Detail (PrimeNG).html` / `Sheet Detail v2 (PrimeNG).html`).
Remaining attachment work: [plan](plans/attachment-metadata.md).

**Sheet-level fields — done:**
- **rightsStatus** — enum (`UNKNOWN` / `PUBLIC_DOMAIN` / `LICENSED` /
  `PERMITTED_ARCHIVE` / `RESTRICTED` / `NO_DIGITALIZATION`); shipped with two more
  values than originally scoped here (`PERMITTED_ARCHIVE`, `NO_DIGITALIZATION`) to
  cover rental/hire-only material. See [Sheet Music — Rights status](features/sheets.md#rights-status).
- **gemaReportable** — 3-state enum (`UNKNOWN` / `YES` / `NO`); "GEMA-pflichtig" in German. See
  [Sheet Music — GEMA reportable](features/sheets.md#gema-reportable).
- **tempo** (Integer, bpm) — shown in Base Data card.
- **tonality** — fixed enum, full circle of fifths (15 major + 15 minor keys) plus
  `ATONAL`; shipped as a superset of the originally scoped "major/minor keys" note. See
  [Sheet Music — Tonality](features/sheets.md#tonality).
- **arrangementPublisher** + **arrangementRightsUntil** — simple fields for
  "Musikverlag Tirol · until 2080"-style arranger rights; no separate entity.

**Attachment-level fields — still planned:**
- **AttachmentKind** — new enum (`CLEAN` / `MARKED_UP` / `PHOTOCOPY` / `FACSIMILE` /
  `SCORE`) as a separate field alongside the existing `AttachmentType`
- **version** (Integer) + **replacedById** (self-referencing FK) — for v1/v2/v3
  file lineage tracking

**Collection — done:**
- **ensemble FK on SheetCollection** — shipped as part of the AI setlist assistant
  (V1.1.5); scopes coverage-aware suggestions to the linked ensemble. See
  [Collections & Setlists](features/collections.md).

**Deferred:** Duplicate / Merge / Split sheet operations (More menu in v2).

**Stakeholders:** S1 (music librarian), S2 (Dirigent), S4 (Administrator)
**Effort:** Medium

---

### Credit roles on sheets — `idea`

Today a sheet has exactly one composer and one arranger (two foreign keys to the person
catalogue) and a free-text `originalBy`. GEMA also asks for the lyricist (Textdichter) of
vocal pieces, and some pieces have two arrangers. Replace the two keys with
`sheet_credits (sheet, person, role, position)`, roles `COMPOSER` / `ARRANGER` /
`LYRICIST`, keep `originalBy` as text. The GEMA setlist, fingerprints, search and the
classification then read credits.

**Depends on:** [Person catalogue and member profiles](#person-catalogue-and-member-profiles--done)
**Stakeholders:** S1 (music librarian)
**Effort:** Medium

---

### Instrument catalogue enrichment — `done`

**Done:** all fields shipped in migration `V1.1.1__InstrumentFields.sql` (`InstrumentFamily`,
default clef, `instrument_aliases`, catalogue section/position). See [Instruments](features/instruments.md).

Added missing fields to the `Instrument` entity surfaced in the Claude Design mockup
(`Create Flows (PrimeNG).html`).

Fields added:
- **family** — fixed enum (`BRASS` / `WOODWIND` / `STRING` / `PERCUSSION` /
  `KEYBOARD` / `VOICE` / `OTHER`). The `family` field was already anticipated
  (commented-out stub in `Instrument.java` / `CreateInstrument.java`) but never
  implemented.
- **defaultClef** — reuses the existing `Clef` enum (`TREBLE` / `ALTO` / `TENOR` /
  `BASS`), added at the instrument level (currently only used at the instrumentation
  level).
- **OCR aliases** — a one-to-many `instrument_aliases` table; multi-value token
  field in the UI (e.g. "Flügelhorn", "Flh.", "Flugelhorn"). Used by the AI
  classification pipeline to match imported documents to instruments.
- **catalogSection** and **catalogPosition** — string + integer fields that drive
  the "Brass · High / #7" ordering shown in part lists and ensemble setups.

**Stakeholders:** S1 (music librarian)
**Effort:** Low–Medium
**Depends on:** Instrument catalogue enrichment unlocks better OCR import matching

---

### Excel / CSV import — `idea`

An import wizard that reads a spreadsheet (Excel or CSV) of existing archive inventory
and creates sheets in bulk. Most ensembles currently maintain their catalogue in Excel
— this is the primary migration path into SAM for new adopters.

Features:
- Column mapping UI (match spreadsheet columns to SAM fields)
- Validation with per-row error reporting before committing
- Conflict detection: flag rows where a sheet with the same title + composer already exists, also
  with a slightly different spelling (the check of [duplicate detection](#duplicate-detection-on-create--idea))
- Dry-run mode: preview what would be created without committing

The CLI already supports batch import via REST, but requires technical setup. A
UI-based importer is accessible to non-technical music librariane without server access.

**Stakeholders:** S1 (music librarian), S4 (Administrator)
**Effort:** Medium

---

### Full archive export — `done`

**Implementation note:** Sheet and collection export (ZIP/JSON/CSV) is implemented. The migration use case is additionally covered by the CLI: `export`/`import` plus `export…`/`import…` for instruments, musicians, and ensembles round-trip all metadata into a fresh instance (additive sync: reruns complete what is missing, see `cli/README.md`). Full archive export with all document files is a future enhancement.
Covers two use cases:

- **Backup:** Off-site copy of the full archive independent of the storage backend.
- **Migration:** Move to a different instance or system without data loss.

Output: a ZIP containing a machine-readable metadata export (JSON or CSV) plus all
stored document files in their original format, organised by sheet / instrumentation.

This is also a trust signal for adoption: ensembles are more willing to commit to SAM
if they know they can take their data with them.

**Stakeholders:** S4 (Administrator), S1 (music librarian)
**Effort:** Medium

---

### Cost tracking per acquisition — `idea`

Track purchase price and supplier per sheet. Useful for the music librarian's annual budget
report and for the Administrator to understand archive investment over time.

Fields on `Sheet`: `purchasePrice` (decimal), `supplier` (string), `purchasedOn` (date).
Optionally also on the part ordering pipeline (Section 2) for tracking per-voice costs.

Simple addition — no new entities required. Surfaced in the archive dashboard (Section 4)
as total spend per year or per genre.

**Stakeholders:** S1 (music librarian), S4 (Administrator)
**Effort:** Low

---

### Duplicate detection on create — `idea`

When creating a new sheet, check for near-duplicates before saving — not just exact
fingerprint matches (already enforced at DB level) but fuzzy matches on title + composer
using the existing trigram infrastructure.

If similar sheets are found, show a warning: "A sheet with a similar title already
exists — are you sure this is a different piece?" The user can dismiss and proceed, or
navigate to the existing entry.

Prevents the archive from accumulating near-duplicate entries due to slight spelling
differences or different edition names for the same work.

The same for **persons**: a new composer or arranger — typed on the sheet form or created
on the people page — today reuses an existing person only on an exact name match, so "W.A.
Mozart" next to "Mozart, Wolfgang Amadeus" becomes a second record that has to be merged
later. Suggest similar persons (trigram + phonetic, as the person search already does)
before a new one is created; the member form's "Is it the same person?" hint is the model,
but it only matches the name exactly.

**Stakeholders:** S1 (music librarian)
**Effort:** Low (trigram/phonetic queries already exist; add a pre-create check endpoint + UI warning)

---

### Notifications / digest — `idea`

Push relevant events to ensemble members through in-app notifications, email, or a
periodic digest. Examples:

| Event | Audience |
|-------|----------|
| New part uploaded for a piece you play | S3 (Musiker) |
| Released setlist changed: pieces added, removed or moved, and which of your own parts are new or no longer needed | S3 (Musiker) |
| Borrowed part overdue for return | S1 (music librarian) |
| New sheets added to the archive this week | S2 (Dirigent), S3 |
| Coverage dropped to INCOMPLETE after a voice change | S2 (Dirigent) |
| Acquisition request status changed | Requester |

A weekly digest ("what's new in the archive") is a low-friction starting point before
building a full real-time notification system.

The changed setlist matters most to musicians, as a folder or tablet that was filled once goes out
of date unnoticed. Several changes in a short time should become one message, sent only for
released collections inside their visibility window, and each member can turn it off.

Requires auth (to know who to notify and how). Email delivery via a configurable SMTP
provider; in-app notifications as a second phase.

**Stakeholders:** S1 (music librarian), S2 (Dirigent), S3 (Musiker)
**Effort:** Medium–High
**Depends on:** Authentication

---

### Audit log UI — `idea`

Hibernate Envers already records all changes. Expose a read-only audit log in the UI:
per entity, show who changed what and when. Useful for the music librarian to understand
"how did this part end up as LOST?" and for the Administrator to track configuration
changes.

Note: this covers **data mutations** only. Document access is tracked separately — see
below.

**Stakeholders:** S1 (music librarian), S4 (Administrator)
**Effort:** Medium (query Envers revision tables + new UI component)

---

### Document access log — `partial`

Track who viewed or downloaded which document, and from where. This is a distinct
concern from the Envers audit trail, which only captures data mutations (create / update
/ delete). Document access is a **read event** and requires a separate mechanism.

**Implemented (Phase 1):**

An `event_log` table and `GET /api/event-logs` endpoint are in place. The following
events are currently recorded:

| Event type | Trigger |
|------------|---------|
| `DOCUMENT_DOWNLOAD` | Single document served via `GET /documents/{id}`, except for a preview |
| `DOCUMENT_BATCH_DOWNLOAD` | ZIP or merged-PDF batch download |
| `SHEET_EXPORT` | Sheet exported as JSON, CSV, or ZIP |
| `COLLECTION_EXPORT` | Collection exported |
| `COLLECTION_TOC_GENERATED` | Collection table of contents PDF generated |
| `GEMA_SETLIST_GENERATED` | GEMA setlist xlsx generated |
| `DOCUMENT_CLASSIFIED` | AI classification run on a document |
| `DOCUMENT_CLASSIFICATION_APPLIED` | AI classification result applied to create entities |
| `SHARE_CREATED` / `SHARE_REVOKED` | Share token created / revoked |
| `SHARE_ACCESSED` | Shared resource accessed via a share token |
| `SETLIST_AI_SUGGESTION_GENERATED` / `SETLIST_AI_TEXT_DRAFTED` | AI setlist assistant used (with token usage) |

The [event log feature page](features/event-log.md) is the authoritative list.

Each event captures: `occurredAt`, `userId` (OIDC subject), `username` (snapshotted
`preferred_username` at event time), `eventType`, `entityType`, `entityId`, and a
`metadata` JSONB payload (e.g. filename, count, format). For share-link access,
`userId`/`username` are null and `shareTokenId` is set instead (see Shared document
links below). A read-only UI page is available at `/admin/event-logs` with filtering
by event type (multi-select), user ID, and entity type.

**Done (#146):** entries older than 12 months (configurable, `0` turns it off) are deleted
every night, and every user sees their own entries on *My activity*
(`GET /api/me/event-logs`, GDPR right of access). The production setup has a
[privacy policy template](privacy.md#template-for-the-privacy-policy) to adapt.

IP addresses are deliberately not stored in this log (the edge proxy's access log keeps them
for at most 14 days, for incidents: [ADR-0017](architecture/decisions/adr-0017-edge-access-log.md)) — the `userId`+`username` pair gives
unambiguous attribution for all authenticated users, and IP logging would add GDPR
compliance obligations without meaningful benefit for an ensemble-management context.

**Still pending:**

- Richer UI (charts, per-entity history panel, date-range filter)

**Stakeholders:** S1 (music librarian), S4 (Administrator), S2 (Dirigent)
**Depends on:** Authentication (for meaningful `userId`)

---

### Metadata lookup from external catalogues — `idea`

Fill in title, composer, arranger, publisher, duration and difficulty grade from outside
sources instead of typing them: IMSLP and MusicBrainz/Wikidata for older works and
composer life dates, and publisher catalogues where an API or structured data exists.
Results appear as suggestions in the existing [AI enrichment](features/ai-enrichment.md)
dialog for the librarian to accept field by field, never applied silently.

A lookup tool the AI enrichment can call fits the existing tool-grounded pattern.
Composer death years from Wikidata also feed the
[automatic rights hints](#automatic-rights-hints--idea).

**Stakeholders:** S1 (music librarian)
**Effort:** Medium (per-source adapters; publisher catalogues vary a lot)

---

### Generated parts by transposition (OMR) — `idea`

A common coverage gap is "no Eb horn part, but there is an F horn part", or "no tenor
horn part, but a baritone treble-clef part exists". Optical music recognition (e.g.
Audiveris or oemer) can turn a clean scan into MusicXML, which can then be transposed and
re-engraved (e.g. with Verovio) into the missing part.

The coverage engine already knows substitute relationships; this would turn a
substitute into a real sheet. The [recommendations](features/ensembles-coverage.md#coverage-reports)
could then suggest "generating this part would move 12 sheets to PLAYABLE". It fits the
design principle that derivatives (including an OMR tier) are generated on demand from one
master scan.

**Caveats:** OMR quality on old photocopies is mixed, so a generated part needs a review
step before it's used. Only offered when the sheet's `rightsStatus` allows it, since
creating a new part from a copyrighted arrangement is an adaptation.

**Stakeholders:** S1 (music librarian), S2 (Dirigent)
**Effort:** High (research spike first: OMR accuracy on our own scans)

---

### Sheet-music exchange between bands — `idea`

The bigger version of [lending to partner ensembles](#lending-to-partner-ensembles--idea):
an opt-in directory where SAM instances show which pieces they *physically* own, so that
bands in a region can find and borrow sheets from each other instead of buying them
again. Pieces are matched across instances by the existing content fingerprints, not
just by title. Only metadata is shared, never files.

Needs a small central directory service (or a federated protocol) and only pays off when
several bands take part. A long-term vision, not a near-term feature.

**Stakeholders:** S1 (music librarian), partner ensembles
**Effort:** High

---

### SAM MCP server — `idea`

Expose SAM's API as tools for Claude and other AI assistants via the Model Context
Protocol, so that the librarian or conductor can ask, from their usual assistant:
"which marches haven't we played in two years that the current line-up can play?",
"prepare the GEMA list for last weekend", or "add these three pieces to the summer
concert".

API-first design and tool-grounded AI (no invented IDs) are already SAM's pattern, so this
is mostly packaging: a small MCP module reusing the `api` REST client (like the `cli`
module), with the user's own OIDC token so that access control applies unchanged.
Write tools should require confirmation.

**Stakeholders:** S1 (music librarian), S2 (Dirigent)
**Effort:** Low–Medium

---

### Multitenancy — `idea`

Host several bands or associations in one SAM instance, each with its own archive,
ensembles, and members, instead of one deployment per band. Every entity would need a
tenant reference, every query a tenant filter, and roles would apply per tenant. Today
one instance serves one band; separate instances are the simpler way to host several.

**Stakeholders:** operators hosting SAM for more than one band
**Effort:** High

---

## 7. UX & Discovery

### Sheets overview filter & bulk actions — `done`

The sheet list has the filter toolbar and bulk actions shown in the design prototype.

**Filters (2026-12):** filters by coverage status, difficulty, duration, several tags (any or all) and
issues (a damaged or lost part, or an incomplete coverage), shown as chips above the list; order by
title, composer, difficulty, duration or year. Details: [filter dimensions](features/search-discovery.md#filter-dimensions).

**Bulk actions (2026-12):** pieces chosen in the table or on the cards, also over several searches,
are added to a collection or exported together. Details: [bulk actions](features/search-discovery.md#bulk-actions).

**Decided against (2026-12-31): archiving sheets.** SAM is the archive, so every sheet belongs in the
list. What loses interest over time are past concerts: those can be [archived](#archive-past-setlists--done).

**Stakeholders:** S1 (music librarian), S2 (Dirigent)
**Effort:** Medium

---

### Server-side musician search (composer/arranger fields) — `done`

**Done** with the [person catalogue](#person-catalogue-and-member-profiles--done): the composer and arranger
fields of the sheet form are a `p-autocomplete` against `GET /api/persons?name=…` (prefix,
substring, trigram and phonetic matching) instead of a select loading every person.

**Stakeholders:** S1 (music librarian)
**Effort:** Low (existing search patterns to reuse; swap one form control)

---

### Sticky actions column on scrollable tables — `done`

Applied `[scrollable]="true"` + `pFrozenColumn alignFrozen="right"` on the Actions
column across all `p-table`s with row actions (sheets, musicians, instruments,
ensembles, collections, collection items, sheet↔collection membership, ensemble
voices/members/voice-options, shares, uploads, sheet-detail's instrumentation
tables) — the actions column now stays pinned to the right edge while a table
scrolls horizontally on narrow viewports.

Went further than originally scoped: below 640px, multi-button actions collapse
into a single kebab (`pi-ellipsis-v`) button opening a `p-menu` popup, instead of
staying as 2–4 separate icon buttons squeezed into a frozen column. Built as a
reusable `<app-row-actions [items]="rowMenuItems(row)">` component
(`shared/components/row-actions/`) wrapping projected wide-mode buttons + the
narrow-mode kebab/menu, backed by global `.actions-wide`/`.actions-narrow` CSS
classes (`styles.scss`) — originally a one-off pattern in the uploads feature,
now promoted to a shared component and reused everywhere, including inside
nested dialogs (verified 3 levels deep: ensemble → voice edit dialog → Options
tab table). `BaseCrudList` (musicians/instruments/ensembles/collections' shared
base class) gained a default `rowMenuItems()` (edit + delete) so those four
features needed zero boilerplate beyond wrapping their existing buttons.

**Stakeholders:** S1 (music librarian), S2 (Dirigent)
**Effort:** Low (ended up Medium once the mobile kebab pattern was generalized)

---

### Part count filter — `done`

The sheets filter panel can narrow the list by the number of parts per instrument: rows
like "Horn = 4" or "Oboe = 0", all of which must hold, also within a full-text search.
Each row counts the sheet's instrumentation rows for that instrument in a subquery; the
data model needed no change. API (`partCount` query parameter) and details:
[Search & Discovery](features/search-discovery.md#part-count-filter).

**Stakeholders:** S1 (music librarian), S2 (Dirigent)

---

### Advanced combined search — `idea`

A filter builder that combines multiple dimensions in a single query. Today genre, first
letter, tag and favourite combine (AND), but only without a search term: as soon as the
full-text query `q` is set, the other filters are ignored. Coverage status is shown per
ensemble but can't be filtered on.

Example query: *"All marches, difficulty 3–4, COMPLETE for Ensemble A, not performed
in the last 2 years."*

Proposed filter dimensions:

| Dimension | Type |
|-----------|------|
| Full-text query | Free text |
| Genre | Multi-select |
| Style | Multi-select |
| Difficulty level | Range (1–6) |
| Coverage status | Select (per ensemble) |
| Has digital files | Boolean |
| Physical condition | Select |
| Last performed | Date range / "never" |
| Tags | Multi-select |
| Composer / arranger | Free text |

The filter state should be shareable as a URL so a Dirigent can bookmark a recurring
query (e.g. "playable marches for the summer concert shortlist").

**Stakeholders:** S2 (Dirigent), S1 (music librarian)
**Effort:** Medium (backend query builder + UI filter panel)

---

### Smoother document and part entry — `done`

Entering a new piece with its scanned parts takes fewer steps
([#446](https://github.com/fhm84/sam/issues/446)). The way from paper to a finished piece runs on the
piece's own page, chosen over a wizard and over a table for many pieces: short form, then
[parts](features/instrumentations.md) to take over, then
[all scans at once](features/documents.md#scans-on-a-pieces-page). Each step can be skipped, and the
same panels work on an existing piece.

- **Upload several files at once** to a sheet or part, not only on the uploads page
- **Assign several uploaded documents** to a sheet in one go, with a suggested part for each
- **Preview** PDFs and images without downloading them
- **Instrument pickers** show the best match first
- **"Also link to"** adds a link instead of moving the document (bug)
- **Add several parts at once**, or take them over from an ensemble or another sheet. The publisher's
  usual parts come first: measured on 715 sheets with about 32 parts each, they need the fewest
  corrections (about 7 per sheet, against 11 for the whole archive's and 13 to 17 for another sheet's)
- **Findings of the [UX review](reviews/ux-review-2026-12-archive-maintenance.md)**: lost input
  in the sheet form, the sheet page on a phone, the uploads page with many files

**Stakeholders:** S1 (music librarian)
**Effort:** Medium

---

### Thumbnail preview — `idea`

Render the first page of an attached PDF as a thumbnail image. Shown in the sheet list
(card view) and in the sheet detail header so the music librarian can visually confirm they
are looking at the right score without downloading the full file.

The PDF-to-image rendering infrastructure already exists in `DocumentUtils`
(used for AI vision classification). Thumbnails could be generated on first access and
cached alongside the original document in the storage backend.

**Stakeholders:** S1 (music librarian), S2 (Dirigent)
**Effort:** Low–Medium (reuses existing rendering; add caching + UI)

---

### Bulk metadata edit — `idea`

Select multiple sheets from the list and edit a shared field across all of them in one
operation. Use cases:

- Set genre for a batch of newly imported sheets
- Apply a tag to all pieces in a setlist
- Set difficulty level for a group of similar pieces
- Mark a set of sheets as favorites

The edit applies only to fields explicitly changed — a "partial update" that leaves
unspecified fields untouched on each selected sheet.

**Stakeholders:** S1 (music librarian), S4 (Administrator)
**Effort:** Medium

---

### Align UI with the design prototype — `planned`

A clickable prototype of the whole app exists in Claude Design (private, so not linked here;
the plans name its boards). It replaces the earlier mockups (`Hi-Fi Shell`, `Sheets Overview`,
`Sheet Detail`, `Create Flows`, `Coverage Breakdown` and `Classify (PrimeNG).html`), which were
mined for data model and feature gaps (Open Question #10).

**Approach (2026-12-28):** no big-bang restyle. A page takes over the look and layout of its
board when a feature changes that page anyway; the board is the starting point for the UI
task, the plan decides the scope.

| Boards | Taken over with |
|---|---|
| Musician's phone · All my parts; Musician's tablet · Take it with me | small steps [#547](https://github.com/fhm84/sam/issues/547), [#548](https://github.com/fhm84/sam/issues/548) |
| Setlists · Builder; Conductor's tablet · Running order | [running order with times](#running-order-with-times--done) |
| Classify, all fields | [classification form](#classification-form-enhancements--done) |
| Start · Inbox; Musician's phone · My concert | [home dashboard](#home-dashboard--done) |
| Sheets · Coverage breakdown | [coverage breakdown](#coverage-breakdown-enhancements--done) |
| Sheets · List | [sheets overview](#sheets-overview-filter--bulk-actions--done) |
| Classify, one card at a time | [classification queue](plans/classification-queue.md) (Later) |

**Left out until someone asks for it:** a reader for playing from the screen (a sheet music
app does that better, and SAM stays open to any of them), saving parts for offline use,
notifications, and an inventory of the band's instruments.

**Stakeholders:** All (UI-wide)
**Effort:** Spread over the features above

---

### Consistent edit buttons on detail pages — `idea`

The button that edits the open record looks different from page to page: a small icon with a
tooltip on a sheet's page, an icon with a label on a collection's and an ensemble's page. Use
one form on all of them, preferably the labelled one, which is easier to find. Row actions in
tables stay icons.

**Stakeholders:** S1 (music librarian), S2 (Dirigent)
**Effort:** Low

---

### Shared ensemble context — `idea`

Someone who works with one ensemble chooses it again on every page: the sheets list and
Explore each have their own ensemble choice. Choose it once, e.g. in the top bar, and let these
pages start with it; each can still change it. With a single ensemble there is nothing to
choose. A UI tailored to the use case (librarian, conductor, musician) would build on it.

It only presets filters. Who may read what is still decided by the server
([ADR-0021](architecture/decisions/adr-0021-access-model.md)).

**Stakeholders:** S1 (music librarian), S2 (Dirigent)
**Effort:** Medium

---

### Recently viewed — `idea`

A quick-access list of the last N sheets viewed by the current user, shown in the
sidebar or as a dedicated widget on the home/dashboard page. Reduces friction for the
music librarian working on several sheets in sequence during an archiving session.

Can be implemented client-side (localStorage, no backend changes) as a first step, with
server-side persistence as an optional second step once auth is in place.

**Stakeholders:** S1 (music librarian), S2 (Dirigent)
**Effort:** Low

---

### Search by mood or description — `idea`

Semantic search with text embeddings (PostgreSQL `pgvector`, embeddings via the
configured LangChain4j provider): find sheets with descriptions like "festive opener,
about 3 minutes, not too hard" or "something calm for a church service", and show
"similar pieces" on the sheet detail page and in the Explore view.

Each sheet gets an embedding of its title, genre, style, notes, tags and (optionally)
AI-written description, refreshed when the sheet changes. It complements, rather than
replaces, the existing full-text, trigram and phonetic search. The AI setlist assistant
could use it as an extra retrieval tool.

**Stakeholders:** S2 (Dirigent), S1 (music librarian)
**Effort:** Medium (pgvector extension, embedding job, search endpoint, UI)

---

### Quick search and command palette — `idea`

One search box for jumping anywhere and doing common things without going through the
menu and a list first. Opens with Ctrl/Cmd+K or `/` on a computer, and with a search icon
in the top bar on a phone.

- **Go to:** the menu entries, read from `app-menu.ts`, so the box shows only what the
  menu shows the user's role
- **Find:** pieces through the existing full-text search, plus collections and persons
  by name; a result opens its detail page
- **Do:** new piece, upload, new collection, dark mode, switch language; each only for the
  roles that may use it, like the buttons today
- **Recent:** the last pages opened, kept in the browser

Built as an own component (a dialog with an input and a result list, keyboard handling
from Angular CDK), not a library. Features register their commands in a shared list in
`core`, so the box doesn't import features (the layer rule in
[`ARCHITECTURE.md`](../ui/src/main/webui/ARCHITECTURE.md)). The first version calls the
existing search endpoints, so the server checks read access as it does today (ADR-0021).
A combined `/api/search` endpoint for one request per keystroke can come later, with its
`ReadAccessTest` entry. Ctrl+K also focuses the address bar in some browsers, so the app
has to catch it first.

**Stakeholders:** S1 (music librarian), S2 (Dirigent), S3a (authenticated musician, via the top-bar icon)
**Effort:** Medium (go-to, actions and piece search); other record types and recent
pages add a little each

---

### Band branding (logo and name) — `in progress`

Show the band's logo and name wherever SAM presents the band to someone: next to the SAM
logo in the top bar, on the public share page (guests see whose sheets they were sent),
and in the header of the collection TOC PDF. SAM stays the app's identity; the band's
logo stands next to it, not in its place.

One setting for the whole installation (`sam.branding.name`, `sam.branding.logo` as a
file path; env vars `SAM_BRANDING_NAME` / `SAM_BRANDING_LOGO`), no logo in the repository.
Without it, everything looks as before. The UI reads it from a public endpoint, since the
share page needs it without a login. Flying Saucer can't draw SVG, so the PDF takes a PNG
or JPEG: the logo itself, or `sam.branding.print-logo` next to an SVG one. Links to the
band's privacy policy and imprint (`sam.branding.privacy-url` / `imprint-url`) sit at the
foot of every page and of the share page, so members find what SAM stores about them.

**Later:** upload from an admin screen instead of a file on the server; a logo per
ensemble (main band, youth band), should a club ever need two; the logo on the
[watermark](#watermarking-on-shared--downloaded-documents--idea).

**Stakeholders:** S4 (Administrator), S3b (Guest musician), S1 (music librarian)
**Effort:** Low

---

## 8. Open Questions

These are unresolved decisions that will affect multiple features. They should be
answered before the relevant implementation work begins.

| # | Question | Affects | Status |
|---|----------|---------|--------|
| 1 | Should a `Musician` user account link to the existing `Musician` entity, or be a separate `User` entity? | Auth, musician–instrument assignment, "my parts" view | **Resolved:** `userId` (OIDC subject) added to `Musician` — no separate User entity. External/historical musicians have `userId = null`. |
| 2 | How is "selected content" for guests scoped — per-sheet flag, collection-based sharing, or ensemble-based? | Guest access, setlist public page | **Resolved:** Resource-scoped share tokens implemented (one token = one sheet instrumentation or collection). Public setlist/sheet pages live at `/share/{token}`. Open-URL anonymous access (no link) intentionally deferred. |
| 3 | Should document-level visibility be independently configurable, or always inherited from the sheet/instrumentation? | Shared document links, guest access | **Resolved:** inherited. A file is readable when its sheet is; collections are the only release unit ([ADR-0021](architecture/decisions/adr-0021-access-model.md)). |
| 4 | Is anonymous guest access (no link, open public URL) ever desirable? | Guest access scope | Open |
| 5 | Should coverage snapshots be invalidated automatically, or remain manual? | Coverage accuracy, performance | **Resolved: automatically** ([ADR-0023](architecture/decisions/adr-0023-automatic-coverage.md)). A piece right after each change, an ensemble in the background when its voices change |
| 6 | Should lending / checkout be tracked per instrumentation or per physical copy? (Relevant if multiple copies per instrumentation are ever supported) | Lending, physical archive | Open |
| 7 | Which OIDC provider? Self-hosted (Keycloak) or SaaS (Auth0, Google)? | Auth implementation | **Resolved:** Self-hosted Keycloak 26. **Revisited 2026-10-17:** self-hosted Pocket ID as the default, Keycloak stays supported ([plan](plans/pocket-id-provider.md), [ADR-0016](architecture/decisions/adr-0016-pocket-id-default-provider.md)). |
| 8 | Should IP addresses be stored in the document access log, or omitted/anonymised? Requires GDPR/privacy policy decision. | Document access log | **Resolved: not stored** (in this log; the edge access log is separate, [ADR-0017](architecture/decisions/adr-0017-edge-access-log.md)). `userId` (OIDC sub) + snapshotted `username` give unambiguous attribution; IP adds GDPR obligations without meaningful benefit in an ensemble context. |
| 9 | What retention period for the document access log? (e.g. 12 months) | Document access log | **Resolved:** 12 months, configurable via `SAM_EVENT_LOG_RETENTION_MONTHS` (`0` turns deletion off); share-link entries follow the same rule ([event log](features/event-log.md#retention), [#147](https://github.com/fhm84/sam/issues/147)) |
| 10 | All Claude Design files have now been reviewed for data model gaps. Resulting plans are in [implementation plans](plans/README.md) (open ones) and the roadmap. | Multiple | **Resolved** |
| 11 | May users request a Pocket ID login code by email themselves, or do only admins send them? | Pocket ID login recovery | **Resolved:** admin only at first; revisit if it becomes a burden ([#222](https://github.com/fhm84/sam/issues/222)) |
| 12 | Should the default OIDC tenant enforce the token audience, so tokens Pocket ID issued to other apps are rejected? | Pocket ID provider, token validation | **Resolved:** yes; Pocket ID requires `sam-ui`, Keycloak `urn:sam:api` via an audience mapper ([plan](plans/pocket-id-provider.md#open-questions)) |
| 13 | How do SAM's role groups stay apart from other apps' groups on a shared Pocket ID? | Pocket ID provider, roles | **Resolved:** `sam.oidc.role-groups` maps roles to `sam-admin` / `sam-music-librarian`; `sam-ui` allows only SAM's groups ([plan](plans/pocket-id-provider.md#open-questions)) |
| 14 | Is an unscoped, full-admin Pocket ID API key on the SAM server acceptable for musician–user linking? | Musician linking, server compromise impact | **Resolved:** env-only key, never logged, documented rotation; user search optional, link by `sub` as fallback ([plan](plans/pocket-id-provider.md#open-questions)) |
| 15 | Should the Keycloak admin console be blocked on the public login host? | Keycloak profile, edge proxy | **Resolved:** yes, internal network or SSH tunnel only ([plan](plans/pocket-id-provider.md#open-questions)) |
