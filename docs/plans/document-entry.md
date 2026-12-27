# Plan: Smoother Document and Part Entry

Roadmap: [Smoother document and part entry](../roadmap.md#smoother-document-and-part-entry--planned)
· Tracking issue: [#446](https://github.com/fhm84/sam/issues/446) (milestone [Everyday use](https://github.com/fhm84/sam/milestone/2))
· Feature: [Documents & attachments](../features/documents.md)

**Why:** entering a new piece with its scanned parts takes many small steps: one file per
upload, one dialog per document, a download just to see what a document is. The
[UX review](../reviews/ux-review-2026-12-archive-maintenance.md) walks through these tasks; tasks
7 to 18 come from it.

## Tasks

| # | Task | Status |
|---|------|--------|
| 1 | **"Also link to" moves the document** (bug): it sends the attachment ID, for which the link endpoint moves the attachment. The request must say "move" or "add", and take several targets at once. | [#447](https://github.com/fhm84/sam/issues/447) |
| 2 | **Several files per upload** on a sheet, its edit page and its parts (`DocumentHandler` takes only the first file). | [#448](https://github.com/fhm84/sam/issues/448) |
| 3 | **Bulk assign**: select several unassigned documents, choose the sheet once, set the target part per document. | [#449](https://github.com/fhm84/sam/issues/449) |
| 4 | **Preview**: a shared dialog for PDFs and images wherever a document can be downloaded. | [#450](https://github.com/fhm84/sam/issues/450) |
| 5 | **Suggested part per document** in the bulk assign dialog, from the file name first, then by AI classification. | [#451](https://github.com/fhm84/sam/issues/451) |
| 6 | **Instrument pickers**: best match first ("horn" → "Horn (F)" before "Alt-Horn (F)"), with one shared ranking. | [#452](https://github.com/fhm84/sam/issues/452) |
| 7 | **Phone layout** (bug): the sheet page is wider than the screen, so the download button of a part is out of view. | [#454](https://github.com/fhm84/sam/issues/454) |
| 8 | **Typed composer** (bug): a name that isn't in the catalogue disappears from the sheet form. | [#455](https://github.com/fhm84/sam/issues/455) |
| 9 | **Return to the sheet** after saving or cancelling an edit, and keep the list's search. | [#456](https://github.com/fhm84/sam/issues/456) |
| 10 | **Several parts at once**: "save and add another", then a table on top of the existing bulk endpoint. | [#459](https://github.com/fhm84/sam/issues/459) |
| 11 | **Uploads page**: one message per batch, newest files first, sorting and search. | [#460](https://github.com/fhm84/sam/issues/460) |
| 12 | **Unsaved changes**: ask before leaving the sheet form. | [#461](https://github.com/fhm84/sam/issues/461) |
| 13 | **Move a document** to another sheet or back to Uploads. | [#462](https://github.com/fhm84/sam/issues/462) |
| 14 | **Take over parts** from an ensemble or another sheet. | [#463](https://github.com/fhm84/sam/issues/463) |
| 15 | **Sheet form**: the usual fields first, required title marked. | [#464](https://github.com/fhm84/sam/issues/464) |
| 16 | **My parts**: open the file from the list, show which parts have one. | [#465](https://github.com/fhm84/sam/issues/465) |
| 17 | **Defaults**: document type of a part's file, default clef of the instrument. | [#466](https://github.com/fhm84/sam/issues/466) |
| 18 | **One spelling for parts**, texts as in the glossary. | [#467](https://github.com/fhm84/sam/issues/467) |
| 19 | **Files and check** on the sheet's page: drop all scans on the parts panel, see which parts still have no file, assign a file from there (step 3 of the [entry flow](#entry-flow)). | [#534](https://github.com/fhm84/sam/issues/534) |

Task 3 can use the multi-target link request from task 1; task 5 needs the dialog from
task 3, and task 14 builds on task 10. The others are independent.

## Order

1. **Wrong or lost data, and the phone:** tasks 1, 2, 7, 8 and 9.
2. **Small steps that save the most clicks:** "save and add another" (task 10), the uploads page
   (task 11), the instrument pickers (task 6).
3. **Sketch the whole flow** from piece to parts, files and a final check (see the review's
   proposal), then tasks 3, 5, 14 and 15.

The classification fixes [#457](https://github.com/fhm84/sam/issues/457), [#458](https://github.com/fhm84/sam/issues/458)
and [#453](https://github.com/fhm84/sam/issues/453) belong to
[classification form enhancements](classification-enhancements.md); task 5 needs the first one.

## Entry flow

Decided 2026-12-27, after comparing three sketches: the way from paper to a finished piece runs on
**the sheet's own page**, not in a wizard and not in a table for many pieces. Each step can be
skipped, and the same panels work later on an existing sheet.

1. **Form:** the usual fields, everything else folded away (task 15). Saving opens the sheet's page.
2. **Parts:** a sheet without parts shows what it can take over in place of the empty table (task 14).
   The parts usual among the publisher's sheets come first, then another sheet, then an ensemble.
   Measured on an archive of 715 sheets with about 32 parts each, the publisher's usual parts need
   the fewest corrections (about 7 per sheet, against 11 for the whole archive's and 13 to 17 for a
   single other sheet). An ensemble's voices have no part numbers.
3. **Files and check:** all scans dropped at once, a part suggested for each, and the parts without a
   file (task 19).

Parts are listed in score order everywhere, see
[Instruments](../features/instruments.md#score-order).

## Open questions

1. Does a preview count as a download in the event log? It uses the same endpoint, so
   today it would (task 4).
2. Should deleting a part's document delete the file, or put it back into Uploads? (task 13)

## Related

- [Classification form enhancements](classification-enhancements.md): linking a classified
  document to a part the sheet already has ([#453](https://github.com/fhm84/sam/issues/453))
- [Classification queue](classification-queue.md): working through many unclassified scans
- [Thumbnail preview](../roadmap.md#thumbnail-preview--idea): first page as an image in lists

## Key files

- `server/src/main/java/de/halbmann/sam/business/documents/controller/AttachmentLinkService.java`
- `api/src/main/java/de/halbmann/sam/api/entity/documents/DocumentLinkRequest.java`
- `ui/src/main/webui/src/app/features/sheets/document-handler.ts`
- `ui/src/main/webui/src/app/core/document-preview.service.ts`
- `ui/src/main/webui/src/app/shared/components/bulk-assign-dialog/`
- `ui/src/main/webui/src/app/features/sheets/` (`sheet-documents/`, `sheet-parts/`, `part-files/`, `take-over-parts/`, `instrumentation-documents.*`)
