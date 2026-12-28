# AI Classification

Two-step workflow that reads a document and pre-populates the archiving form.
Architectural background: [AI Classification concept](../architecture/concepts/classification.md).

## Step 1 — Classify (`POST /documents/{id}/classify`)

The document is analysed by AI and matched against existing data. The AI detects:
title, subtitle, publisher, composer, arranger, genre, year, edition, ISWC,
instrument name, part label, clef, notation type. Detected composers/arrangers,
sheets, and instruments are pre-matched against the catalogue, with instruments
returned as ranked candidates. Among instruments of the same name (Horn in B♭, E♭ and F) the
detected transposition decides, read in German or English spelling ("in B", "Es", "E♭"); without
one they share the score and none is suggested, so the user picks. The part number fills a
missing part label. An instrument is also found by its display name and its aliases, which count
slightly less than its name.

Up to five pieces with the same or a similar title come back as `sheetCandidates` (title, composer,
arranger, score). Only the same title is suggested as the piece; if several pieces have it, the
composer and arranger on the scan decide (by surname, so "Komzák, Karl" is "K. Komzak"), and if
they don't, none is suggested and the user picks.

The AI also tells a part from a score, which pre-fills the document type (`PART` / `FULL_SCORE`), and
names the fields it wasn't sure about (`uncertainFields`). There are no percentages: a model's figure
for its own certainty says little.

The response is a `SheetClassification` containing the raw AI result, pre-matched
entity IDs, and a pre-filled `ClassificationApplyRequest` ready for user review.

Pipeline internals — the text-vs-vision decision, matching thresholds, and the
opt-in agentic mode — are documented once in the
[AI Classification concept](../architecture/concepts/classification.md).

## Step 2 — Apply (`POST /documents/{id}/apply`)

The user reviews and adjusts the pre-filled form, then submits a `ClassificationApplyRequest`. The server:

- Resolves or **creates** the sheet, composer, arranger, and instrument as needed; composer and arranger only for a new sheet (an existing one keeps its own, and the dialog hides them).
- Uses the part of the existing sheet given as `instrumentationId`, unchanged (404 if it belongs to another sheet), or creates a new `Instrumentation` if instrument details are provided.
- Refuses a new sheet the archive already has (409, see [deduplication](../architecture/concepts/storage-and-deduplication.md#fingerprinting--deduplication-sheets)); nothing is created then.
- Attaches the document to the instrumentation (or directly to the sheet).
- Adds `tags` and `notes` to those of the sheet, new or existing; nothing it has is replaced.

## Classification dialog (UI)

- Split-panel view: document preview on the left, review form on the right.
- Mode toggles for each entity: *use existing* · *create new* · *none*.
- For an existing sheet the dialog looks for the part among those the sheet has (instrument, number in the part label, clef) and suggests it instead of a new one, also after choosing another sheet. If several fit, the user chooses. A new part stays possible; if it would repeat one, a notice offers the existing part.
- Pieces with the same or a similar title are listed above the search with composer, arranger and score; a click uses that piece, also when the form suggests a new one. This keeps a piece from being created twice because of a slightly different title.
- Fields the AI wasn't sure about are marked "please check" until the user changes them.
- Tags and notes for the piece; the AI never fills them in.
- "Analyse again" asks the AI once more and fills the form anew; tags and notes stay. Nothing of an analysis is stored, so it is the same request.
- Existing instruments in a searchable dropdown: the AI's matches first with their score, then the rest of the catalogue.
- Error state with retry option.

## Related

- [AI Data Enrichment](ai-enrichment.md) — metadata suggestions without a document
- [Roadmap](../roadmap.md#6-operational--integration) — the classification queue is planned
