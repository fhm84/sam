# Instrumentations

Each [sheet](sheets.md) can have multiple instrumentations — one per instrument part.

## Metadata fields

| Field | Type | Notes |
|-------|------|-------|
| Instrument | Instrument reference | From the [instruments](instruments.md) catalogue |
| Part label | String | Distinguishes parts, e.g. "1st Trumpet", "Solo", "2. Bass" |
| Pages | String | Page count of the printed part, free text (e.g. "1–2", "6") |
| Clef | Enum | `TREBLE` · `ALTO` · `TENOR` · `BASS` |
| Notation type | Enum | `STANDARD` · `TABLATURE` · `PERCUSSION` · `LEAD_SHEET` · `GRAPHIC` |
| Notes | Free text | Part-specific performance notes |
| Archive location | String | Physical storage location of the printed copy (e.g. "Cabinet A / Shelf 3 / Folder 12") |
| Physical condition | Enum | `GOOD` · `WORN` · `DAMAGED` · `LOST` — state of the printed copy |

## Actions

- **Create / edit / delete** via a dialog within the sheet detail view. "Save and add another"
  keeps the dialog open for the next part: the archive location stays, everything else is emptied,
  and the cursor is back on the instrument, where typing searches right away. Choosing an
  instrument fills in its default clef, unless a clef was chosen already.
- **Several at once** — "Mehrere" / "Several" next to the button for a new one: a row per instrument
  with the labels of its parts ("1., 2., 3.") and, if needed, the clef. The dialog shows the parts a
  row stands for and leaves out those the sheet has already: same instrument, label and clef ("1" is
  "1."), or no clef chosen. All are saved in one request, so either all parts are added or none.
- **Taking over parts** — a sheet without parts offers them in place of the empty table; on any other
  sheet "Stimmen übernehmen" / "Take over parts" opens the same panel. Each part is a button to choose
  or leave out, in score order; parts the sheet has already are greyed out. All chosen ones are saved
  in one request. For librarians and admins, on the sheet's page only (not in the side panel). Sources:
  - **Usual parts** (first): what at least half of the other sheets of the same publisher have is
    chosen, what at least a fifth have is on offer (dashed). A publisher with fewer than five sheets
    with parts, or a sheet without a publisher, gets the whole archive's usual parts.
  - **Same as another piece**: all parts of a sheet chosen by search.
  - **From an ensemble**: a part for each voice's own instruments, with alternates and stand-ins on
    offer. Voices have no part numbers, so "1.", "2.", "3." are added by hand afterwards.
- Each instrumentation has its own **document attachments** (individual part files) — see [Documents & Attachments](documents.md). All scans can be dropped at once above the parts, which also shows the parts without a file ([Scans on a piece's page](documents.md#scans-on-a-pieces-page)).

## Order

Parts are listed in [score order](instruments.md#score-order), then by part label: on the sheet, in
downloads and merged PDFs, on shared pages and in "My parts".

## Who reads which parts

Everyone who reads the sheet sees its parts, with their own and stand-in parts highlighted
([My Parts](my-parts.md#own-and-stand-in-parts-elsewhere)). With released-only reading on,
substitutes and guests get only their own instruments' parts and never a full score filed
under a part ([API surface](api-surface.md#read-access-by-role),
[ADR-0021](../architecture/decisions/adr-0021-access-model.md)).

## Related

- [Ensembles & Coverage](ensembles-coverage.md) — instrumentations are matched against ensemble voices
- [Shares & Public Access](shares.md) — a single instrumentation can be shared via link
- [Search & Discovery](search-discovery.md#part-count-filter) — find sheets by how many parts they have for an instrument ("exactly 4 horns", "no oboe")
