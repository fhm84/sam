# Collections & Setlists

Group sheets into named collections for organisation and concert planning.

## Types

| Type | Description |
|------|-------------|
| `FOLDER` | Static grouping of related pieces (e.g. "Christmas repertoire") |
| `SETLIST` | Ordered program for a specific concert or event, with an optional date |

The two-value enum is a deliberate decision — see [ADR-0006](../architecture/decisions/adr-0006-collection-type-enum.md).

## Metadata fields

| Field | Type | Notes |
|-------|------|-------|
| Name | String (required) | |
| Description | String | |
| Type | `FOLDER` or `SETLIST` | |
| Date | Date | For setlists (performance date) |
| Start time | Time | For setlists; the [running order](#running-order) counts from it |
| Venue | Text (max. 255) | For setlists: where it takes place. On the collection's page, the [start page](ui-personalisation.md#next-concert) and the table of contents PDF |
| Time between two pieces | Seconds | For setlists: applause and changing sheets, counted in the running order (`changeover`, ISO 8601 on the wire) |
| Visibility | `WHOLE_ENSEMBLE` (released) / `ADMINS_ONLY` (not released) / `PRIVATE` (draft), required | Who sees the collection ([ADR-0021](../architecture/decisions/adr-0021-access-model.md)). Released: the members of its ensemble (with `SAM_ACCESS_RELEASED_ONLY` off: every login), plus librarian, admin, conductors and members with full archive access; it needs an ensemble (400 otherwise). Not released: `music_librarian`, `admin` and the conductors of its ensemble; the default for new collections. Draft: its creator and `admin` (librarians too while no creator is recorded, i.e. collections from before `createdBy`). Hidden collections are left out of lists (also a sheet's collections) and answer 404, for reads and writes. A share link still opens the collection it names |
| Cover color | Hex string | Cover background in the collections overview |
| Cover image | FK → documents | Optional cover image |
| Ensemble | FK → ensembles (nullable) | Which ensemble the setlist belongs to; scopes coverage evaluation and the [AI setlist assistant](ai-setlist-assistant.md). Shown under the title on the detail page, with a lock tag when the visibility is restricted |

## Collection items

An ordered list of items, each either:

- **SHEET** — links to a sheet, carries an **identifier** (position or label, e.g. `1`, `A1`, `Intro`)
- **TEXT** — a free-text programme block (e.g. the spoken introduction between pieces), optionally with an uploaded attachment. Draftable with AI — see [AI Setlist Assistant](ai-setlist-assistant.md). Texts are clamped to two lines in the programme; when that cuts one off (measured, so it depends on the screen width), "Show more" shows it in full. In a setlist a text can take **minutes** (`duration`, 0 to less than a day, 400 otherwise). An **interval** is such a text: "Add interval" fills in "Interval" and 20 minutes.

Order is persisted server-side (a JPA-managed position, not just array order) and exposed on each item as a 0-based `orderNumber`. Drag-and-drop reordering in the UI calls `PUT /sheet-collections/{id}/items/order` with the full list of item IDs in the new order.

## Running order

A setlist shows when each item comes up, when the concert ends, and how much of it is music,
texts and intervals, and time between the pieces. `GET /sheet-collections/{id}/running-order`
(anyone who sees the collection) computes it in `RunningOrders`, over all items, so the times
stay right while the table shows only "My parts"; the UI loads it again after every change and
reorder. Nothing of it is stored.

- An item starts when everything before it is over: pieces with their sheet's length, texts with
  their minutes. A text without minutes takes no time.
- The time between two pieces counts once between them, also when a text without minutes is in
  between, but not around a text with minutes: the band changes its sheets during the interval.
  It isn't counted after the last piece.
- A piece without a length counts as zero, so every time after it is an estimate, marked with
  `~`; the page says how many such pieces there are.
- Clock times are cut to whole minutes (the seconds count on) and start over at midnight.
- Without a start time there are only the lengths.

The table of contents PDF has the same times when the setlist has a start time. The one a
[share link](shares.md) gives out has neither times nor the texts' minutes: they are the band's
own plan, and a guest could take them for fixed.

## Actions

- **Create / edit / delete** collections and individual items.
- **Copy** a setlist for another day: see [Copying a setlist](#copying-a-setlist).
- **Archive** what is over: see [Archiving](#archiving).
- Paginated sheet list within each collection.
- Sheet detail preview accessible from within the collection.
- **Export formats:** JSON, CSV, and ZIP (metadata + attached documents). In the CSV, a value starting with `= + - @` (or a tab or carriage return) gets a leading `'`, so spreadsheet programs show it as text rather than run it as a formula; a value with a comma or semicolon is quoted, so Excel in a German locale (which splits at `;`) can't cut it into new cells.
- **Table of contents:** Generate a PDF TOC from a collection/setlist (via `CollectionTocService`); with a start time it shows the [running order](#running-order)
- **Who sees which download:** the TOC and the export of every part are offered to those who manage collections (librarian, admin, conductors) and to users without a part of their own; a musician with an active seat gets *Meine Stimmen herunterladen* only (`MyAccessService.showsFullExport`). The endpoints themselves are unchanged.
- **GEMA setlist:** Generate the GEMA reporting workbook (xlsx) for a setlist (via `GemaSetlistService`). *GEMA-Setlisten* on the Collections page does it for a period, see [GEMA setlists for a period](#gema-setlists-for-a-period)
- **Own parts:** for a login with an active seat, a "My parts" column shows per piece the parts of their own instruments and, more weakly, the stand-in parts (`myInstrumentations` / `standInInstrumentations` on sheet items). Each part is a button that downloads its file, with an eye to preview it, as on [My Parts](my-parts.md#angular-ui). "Download my parts" (`GET /sheet-collections/{id}/my-parts`) gets their own parts across the setlist (of several for an instrument their [preferred part](my-parts.md#preferred-part), `allOwnParts=true` for all) as a ZIP, with stand-in parts as a ZIP, or as one merged PDF; only the files the caller reads (a substitute gets no full score filed under their part, nobody the files of a sheet they don't read, e.g. in a private draft). Files are numbered by setlist position (`01 - …` or the item's identifier) and a document filed under several parts of a piece comes once. `GET /sheet-collections/parts-formats` lists the formats; how to add one: [Add your sheet music app](../architecture/concepts/sheet-music-app-formats.md). The one PDF starts with a contents page: the collection's name and date, "Made on …" (an old copy is easy to spot), and every piece the caller reads with the page their part starts on, or "paper only" (the part has no file), "missing" (nor a printed copy: it is marked lost) or "no part for you". It has a bookmark, as has every part, and follows the language of the UI. A part's PDF that can't be merged (it needs a password or is damaged) is replaced by a page that says so, also for MobileSheets. When a part isn't a PDF or there are more than 200 files, "as one PDF" sends the ZIP instead (the `Parts-Format` header names the format sent) and the UI says so. The menu beside the button is built from the list of formats; one nobody has confirmed on a device yet is marked experimental. "For forScore" (experimental) is a `.4ss` setlist with the PDFs in it, for forScore 14.3 or later: a score per file in programme order, and a placeholder for a piece without one. "For MobileSheets" (experimental) is a ZIP with the parts in one PDF and a CSV of the same name for the app's "CSV or PDF Bookmarks" import, which splits the PDF into the pieces and puts them into a setlist; pieces without a file are left out. The collection export likewise leaves out sheets the caller doesn't read.
- **AI assistance:** Suggest repertoire pieces for a setlist goal and draft programme text — see [AI Setlist Assistant](ai-setlist-assistant.md)

## Performance history

A past setlist is the record of what was played: once its day is over, its pieces count as played
there ([ADR-0025](../architecture/decisions/adr-0025-performance-history.md)). Drafts, folders and
setlists without a date don't count; archived ones do. So correct a setlist after the concert: take
out what was skipped, add the encore (a piece that is in it twice was played twice). An event
without a programme gets its setlist afterwards, and a cancelled concert loses its date.

`GET /sheets/{id}/performances` lists a piece's performances, the latest first, with date, name,
venue, ensemble and how often it was played there, from the setlists the caller may open. The
piece shows *Zuletzt gespielt* with the date, the concert and how often in all; its *Sammlungen*
list the concerts first, the latest on top, with the past ones marked *gespielt*.

The [sheets list](search-discovery.md#order) shows when each piece was last played, sorts by it, and
filters by *Nicht gespielt seit*, which keeps pieces never played. With an ensemble selected, only its
concerts count. `Performances` states once which setlists are performances, for the piece, the list,
the full-text search, the shelves of [Entdecken](search-discovery.md#explore-view) and the
[AI setlist assistant](ai-setlist-assistant.md).

**Deleting** a past setlist takes its performances out of the history. Instead of the usual question,
its own dialog says so and offers to archive it, which keeps them. Drafts, setlists without pieces
and those still to come are deleted after the usual question.

## GEMA setlists for a period

For whoever reports to GEMA, *GEMA-Setlisten* on the Collections page (librarian, admin) asks for the
first and the last day and, if wanted, an ensemble. `GET /sheet-collections/gema-setlists` answers
with a ZIP: one workbook per concert, the same file as on the setlist's page, as GEMA's template is
made for one event. The template has no field for the concert, so each file's name starts with its date.
A concert is what counts for the [performance history](#performance-history), so drafts and setlists
of today or later are left out and archived ones are in; setlists without pieces are left out, too.
Without any concert the answer is 204, and the dialog says so.

## Copying a setlist

The same programme on another day is a setlist of its own, as is a programme made from last year's:
*Setliste kopieren* in the list or on the setlist's page asks for a name and a date (empty while it
isn't known) and opens the copy. `POST /sheet-collections/{id}/copy`, for whoever may change the
collection.

- **Taken over:** description, venue, start time, changeover, colour, ensemble, and the pieces and
  texts with their labels, minutes and files. A file is stored once, and each setlist keeps it when the other
  is deleted.
- **Not taken over:** the release (releasing stays [its own step](#releasing)), the visibility
  window, the archived mark and share links. The copy of a draft is the copier's own draft.

## Archiving

Past concerts and old folders can be put out of the way without deleting them: *Archivieren* in
the list or on the collection's page (`POST /sheet-collections/{id}/archive`, `DELETE` brings it
back), for whoever may change the collection. It is set by hand, never by the date.

- The list and its search leave archived collections out; the "Archived only" filter
  (`?archived=true`) shows them instead of the others. The choices built from that list (add to a
  collection, a new sheet's collection, the ensemble's try-out collection) don't offer them.
- The home page leaves them out too, also as the next concert.
- **Nothing else changes, least of all access:** whoever could open the collection still can, share
  links work, and with released-only reading on, its pieces stay readable for the members. To end
  that, withdraw the release or set "visible until". A sheet still names its archived collections,
  marked as such: they are the record of what was played.
- Saving the form doesn't touch the flag. An ensemble's collection for trying out pieces can't be
  archived (409), nor an archived one chosen for it (400).

## Releasing

Releasing a collection to its ensemble is its own step, not a field in the form: *Freigeben*
on the collection's page (librarian, admin and the ensemble's conductors) asks for confirmation, naming the ensemble and how
many pieces its members will see, and sets the visibility to `WHOLE_ENSEMBLE`. *Freigabe
zurückziehen* sets it back to `ADMINS_ONLY`. The form offers only "not released" and "draft";
for a released collection it shows visibility and ensemble locked, so the audience can't change
by an edit. The page shows a "Freigegeben für …" / "Nicht freigegeben" / draft badge. Deleting
an ensemble withdraws the release of its collections, which stay without an ensemble.

**Visibility window** (optional, `visibleFrom` / `visibleUntil`, both days count): with
`SAM_ACCESS_RELEASED_ONLY` on, the ensemble's members see a released collection, and the pieces
it releases, only within it, e.g. a setlist from four weeks before the concert until shortly
after. Librarian, admin, conductors and members with full archive access always see it; share
links keep their own expiry. The form rejects a window that ends before it starts (400 on the
server); the page shows the window next to the badge.

**Trying out pieces**: an ensemble names one of its collections as its collection for trying out
pieces ("Sammlung zum Anspielen" in the ensemble form, `Ensemble.trialCollectionId`, migration
`V1.1.14`; 400 for another ensemble's collection, cleared when the collection is deleted). On a
sheet's page, the librarian and the ensemble's conductors add the sheet to it with one click
(play icon). Release it like any collection so the members see it; taking a piece out of it
ends their access, unless another released collection contains it. Pieces added to any
collection within the last 14 days carry a "neu" badge (`CollectionItem.addedAt`).

Migration `V1.1.12` turned unset visibilities into released ones (they were open to every
login); released collections without an ensemble got the only ensemble when there was exactly
one, otherwise they became not released for the librarian to release to the right one.

## Related

- [AI Setlist Assistant](ai-setlist-assistant.md) — tool-grounded program suggestions and text drafting
- [Ensembles & Coverage](ensembles-coverage.md) — the ensemble link drives coverage-aware suggestions
- [Shares & Public Access](shares.md) — collections can be shared via public link
