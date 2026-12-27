# UX Review — Maintaining the Archive, 2026-12

A walk through real tasks, mostly the music librarian's: entering a piece with its scanned
parts, adding a part, correcting a link, working through a pile of scans. For comparison, one
musician task: getting one's own part on a phone. Use this as a backlog; tick items off as
they are resolved (✅ done, ⬜ open).

**How:** in the browser against the local dev stack (`main` as of 2026-12-15, German UI,
1440 × 900; the musician at 390 × 844), with a made-up piece, 16 parts and 24 made-up PDF
scans. Every finding was seen in the browser unless it says "code". Clicks are counted from
the walkthrough; totals for a whole piece are projected from them.

**Not covered:** collections, members and ensembles, the English UI, dark mode, tablets, real
scans and real phones. Creating a missing part while assigning a document was still in review
([#444](https://github.com/fhm84/sam/pull/444)) and not part of the tested version.

## Summary

- **Single steps work, the way through them doesn't.** Each dialog does its job, but a piece
  with 30 parts needs the same few dialogs about 60 times.
- **Some actions lose data or report success when part of the work was dropped** (findings
  1–7). These come first, whatever happens to the rest.
- **The classification saves less than it could:** it read the scan, but suggested the wrong
  horn and created a duplicate part.
- **On a phone the piece's page is wider than the screen,** and the download button of one's
  part is outside it (finding 20). That affects every musician.

### What a piece with 30 parts costs today

| Step | Per part | For 30 parts |
|------|----------|--------------|
| Add the part: "new", open the list, pick the instrument, save | 4 clicks + typing | about 120 clicks |
| Assign its scan on the uploads page: "assign", pick the piece, tick the part, confirm | 4 clicks + searching the piece | about 120 clicks, 30 searches |

Uploading the scans on the part itself instead saves the search, but takes one file at a time.

## A. Lost data and misleading messages

### 1. "Also link to" takes the document away from its part ✅ High

[#447](https://github.com/fhm84/sam/issues/447). Horn 1 had a document; "also link to" Horn 2
and Horn 3 ended with the document on Horn 3 only. The two requests also ran into each other:
one failed with a 500 (`OptimisticLockException`), the page showed "Anfrage fehlgeschlagen" and
kept showing the document on Horn 1 until a reload.
Fixed: it adds links in one request and keeps the one the document has.

### 2. Dropping several files on a piece uploads one and reports success ✅ High

[#448](https://github.com/fhm84/sam/issues/448). Three files dropped, one uploaded, message
"Upload abgeschlossen". Nothing says that two are missing.
Fixed: every file is uploaded, on a piece, its edit page and its parts. One message at the end
counts them and names the files that were refused.

### 3. Classification ignores the transposition and the part number ✅ High

[#457](https://github.com/fhm84/sam/issues/457). A scan with the text "Horn in F 2" was suggested as "Horn (Bb) (100%)" without a part label.
Code: `InstrumentRepository.findCandidates` compares only the name, so all horns score 100% and
the first one wins; `buildSuggestion` in `DocumentClassificationService` doesn't use the
analyzer's `transposition` and `partNumber`. Related:
[#177](https://github.com/fhm84/sam/issues/177), [#180](https://github.com/fhm84/sam/issues/180).
Fixed: the instrument is picked by its transposition too, and the part number is suggested.

### 4. Classification creates a part the piece already has ✅ High

[#453](https://github.com/fhm84/sam/issues/453). Together with finding 3, applying the
suggestion unchanged added a "Horn (Bb)" part next to the existing "Horn (F) · 2.".
Fixed: the dialog suggests the piece's own part and links the document to it; a new part that
would repeat one is pointed out.

### 5. Classification for an existing piece adds a person nobody uses ✅ Medium

[#458](https://github.com/fhm84/sam/issues/458). The dialog offered the scan's composer as "new" although the chosen piece already had one.
Applying created the person; the piece kept its composer. Code: `apply` resolves or creates
composer and arranger before `resolveSheet`, which ignores both for an existing piece. Either
hide these fields for an existing piece, or ask whether to change the piece.
Fixed: no person is created for an existing piece.

### 6. A typed composer disappears ✅ High

[#455](https://github.com/fhm84/sam/issues/455). In the piece form, a composer who isn't in the catalogue yet vanishes when leaving the field,
without a message, and the piece can then be saved without one. The "+" next to the field opens an empty
form, so the name is typed again. Better: offer "create 'Karl Probe'" in the list of results,
and open the form with the typed name.
Fixed: the field keeps the typed name and offers to create the person.

### 7. Unsaved changes are lost without a question ✅ Medium

[#461](https://github.com/fhm84/sam/issues/461). Leaving the piece form through the menu or "Abbrechen" drops all changes silently. Code: no
route has a `canDeactivate` guard.

Fixed: the form asks before it is left with changes, also when the tab is closed.

## B. Too many steps

### 8. Parts are added one at a time ✅ High

[#459](https://github.com/fhm84/sam/issues/459). The dialog closes after every part. The API has `POST …/instrumentations/bulk` and the UI has
`createBulk` for it, but no screen uses it. Small step: "save and add another". Better: enter
several parts in one table ("Horn (F)", "1., 2., 3.").
Fixed: both exist, and the table leaves out parts the piece has already.

### 9. Every piece starts without parts ✅ Medium

[#463](https://github.com/fhm84/sam/issues/463). Pieces for the same ensemble have much the same parts, but there is no way to take them over.
Two sources: the ensemble's voices, or an existing piece ("same parts as …").
Fixed with a third source in front: the parts usual among the publisher's pieces. A piece without
parts offers them on its page.

### 10. After saving or cancelling an edit, the piece is gone ✅ High

[#456](https://github.com/fhm84/sam/issues/456). Both lead to the list of all pieces. The search that found the piece is reset and the side panel
closed, so the piece has to be searched again to go on with its parts. Better: back to where the
edit was opened, and the search kept in the address.
Fixed that way: search, filters, page and the open side panel are in the address.

### 11. A document on the wrong piece can't be moved ✅ Medium

[#462](https://github.com/fhm84/sam/issues/462). "Edit link" only offers targets within the same piece. The way out is to delete the document and
upload it again. The question before deleting doesn't say whether the file itself goes, or only
this link. Better: choose another piece, or "back to Uploads".

Fixed that way. Deleting still deletes the file unless it is linked elsewhere, and the question says so.

### 12. The uploads page doesn't cope with many files ✅ High

- 24 files gave 24 identical messages, covering the right side of the page for some seconds.
- New files are at the end of the list, behind older ones, partly on another page. There is no
  search, no sorting and no upload date.
- Documents are assigned one by one, and the dialog doesn't remember the piece chosen last.

Bulk assigning is [#449](https://github.com/fhm84/sam/issues/449), suggested parts are
[#451](https://github.com/fhm84/sam/issues/451); the messages, sorting and search are
[#460](https://github.com/fhm84/sam/issues/460).
Done so far (#460): one message per batch that names the refused files, newest files first with
the upload date, sorting by name and date, a search by file name, and the assign dialog offers
the piece chosen last. Done (#449): ticked documents are assigned to one piece in one step, each
with its own target and document type. Done (#451): the target is suggested from the file name, or by
the AI for names that say nothing.

### 13. A part's document has no type ✅ Low

[#466](https://github.com/fhm84/sam/issues/466). A file uploaded on a part is shown as "Nicht angegeben". "Stimme" (`PART`) would nearly always
be right.

Fixed for PDFs and pictures, also when documents are assigned to parts from the uploads.

### 14. The piece form shows everything at once ✅ Medium

[#464](https://github.com/fhm84/sam/issues/464). 27 fields with the same weight, and only the title is needed. The title isn't marked as
required, "Speichern" is disabled without a reason, and the cursor isn't in the title field.
Documents can only be added after saving. Better: the usual fields first, rights and GEMA
fields folded away.

Fixed: the title is marked as required, a new piece starts with the cursor there, and
"Speichern" says what is missing instead of being disabled. Fields that have no room beside each
other stand below each other, so their labels are no longer cut off. The usual fields
come first; edition, rights and notes are folded away unless they are filled in. Documents are added
on the piece's page, which opens after saving.

### 15. The instrument's default clef isn't used ✅ Low

[#466](https://github.com/fhm84/sam/issues/466). Instruments can have a default clef, but the part form doesn't fill it in (code: `defaultClef`
is only used in the instrument form).

Fixed: the part form fills it in, unless the user chose a clef or the part already has one.

### 16. Instrument search shows the best match last ✅ Medium

[#452](https://github.com/fhm84/sam/issues/452). Searching for "horn", Horn (F) is 9th of 12;
five fit into the list without scrolling.
Fixed: every instrument picker lists the best match first and knows the aliases.

## C. Wording and consistency

### 17. One part, four spellings ✅ Low

[#467](https://github.com/fhm84/sam/issues/467).

| Where | Shown as |
|-------|----------|
| Parts of the piece | Horn (F) · 2. |
| "Also link to" | Horn (F) (2.) |
| Assign a document | 2. Horn · F |
| Classification | 2. – Horn · F |

`partLabel()` in `format.utils.ts` is a good place for the one form.

Fixed: "Horn (F) · 2." everywhere, also in shared links and in a collection's "Meine Stimmen".

### 18. Texts that differ from the glossary or each other ✅ Low

[#467](https://github.com/fhm84/sam/issues/467).

- Uploads page: "Staging-Bereich", which the [glossary](../glossary.md) avoids.
- The classification dialog says "Stimmbezeichnung", "Schlüssel" and "Notationstyp"; the part
  form says "Stimmenbezeichnung", "Notenschlüssel" and "Notationsart".

Fixed: the uploads page does without the term, and the dialog uses the part form's texts.

### 19. Small things ⬜ Low

- The button for a new piece shows only a "+" at 1440 px, although its text is meant to appear
  from 900 px on ([#467](https://github.com/fhm84/sam/issues/467)). Fixed: it shows from 1200 px on;
  below that it would cost the toolbar another row.
- Parts are sorted by instrument name, so the flute comes after the flugelhorn. Fixed: they are in
  score order (woodwind, brass, percussion), which is easier to check against the paper.

## D. Musician on the phone

### 20. The piece's page is wider than the screen ✅ High

[#454](https://github.com/fhm84/sam/issues/454). At 390 px the content is about 570 px wide and scrolls sideways. With a part opened, its
download button sits at 499 px, so it can't be seen without scrolling to the right.
Fixed: no sideways scrolling from 375 px up. A document's name shortens, its type, size and buttons
move below it on a phone, and the parts table fits (below 375 px it scrolls inside itself, the
actions pinned).

### 21. "My parts" doesn't lead to the part ✅ Medium

[#465](https://github.com/fhm84/sam/issues/465).

- The parts look like buttons, but nothing happens on a tap. Only the piece's title is a link.
- It doesn't show which parts have a file. One of the three listed had none.
- From the start page to the file takes 4 taps: my parts, piece, open the part, download.

Fixed: a tap on a part downloads its file (2 taps from the start page), and a part without one looks
different and says so. Showing the file in the page is left to
[#450](https://github.com/fhm84/sam/issues/450).

### What works well

Keep these as the model for the rest:

- From the start page, "Meine Stimmen herunterladen" for a setlist is two taps away, and a
  downloaded part has a readable name.
- Assigning and classifying show the document next to the form.
- Enter saves the part form, and the cursor starts on the instrument.

## Proposal

### First: small and independent

Findings 1, 2, 6, 10 and 20 each fix something people run into, and none depends on a new
design. Next come "save and add another" (8), one message per upload batch and newest files
first (12), and the texts (17, 18). Finding 20 should be done before musicians start using SAM.

### Then: one way from paper to a finished piece

Findings 8, 9, 12 and 14 are parts of the same problem, so sketch the whole flow before building
bulk assign ([#449](https://github.com/fhm84/sam/issues/449)):

```mermaid
flowchart LR
    piece["Piece<br/>title, composer, genre"] --> parts["Parts<br/>from an ensemble or another piece,<br/>or several at once"]
    parts --> files["Files<br/>drop all scans at once"]
    files --> check["Check<br/>suggested part per file,<br/>parts without a file"]
    check --> done["Finished piece"]
```

- Every step can be skipped, and the same steps work later on an existing piece.
- The suggestion per file uses the file name first, then the classification
  ([#451](https://github.com/fhm84/sam/issues/451)); it needs finding 3 fixed to be useful.
- The check answers the question the piece's page didn't answer: which parts still have no file?
  Built that way on the piece's page ([#534](https://github.com/fhm84/sam/issues/534)).

### Not now

A visual redesign
([roadmap](../roadmap.md#align-ui-with-the-improved-claude-design--idea)): the screens above
will change first.

## Open questions

Not decided yet:

- Should deleting a part's document delete the file, or put it back into Uploads? (11)

Decided 2026-12-27: parts are taken over from the publisher's usual ones first, then from another
piece, then from an ensemble (9), and are listed in score order (19).
