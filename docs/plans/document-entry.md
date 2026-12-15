# Plan: Smoother Document and Part Entry

Roadmap: [Smoother document and part entry](../roadmap.md#smoother-document-and-part-entry--planned)
· Tracking issue: [#446](https://github.com/fhm84/sam/issues/446) (milestone [Everyday use](https://github.com/fhm84/sam/milestone/2))
· Feature: [Documents & attachments](../features/documents.md)

**Why:** entering a new piece with its scanned parts takes many small steps: one file per
upload, one dialog per document, a download just to see what a document is. The
[UX review](../reviews/ux-review-2026-12-archive-maintenance.md) walks through these tasks; its
further findings are not planned yet, and it proposes to sketch the whole flow before task 3.

## Tasks

| # | Task | Status |
|---|------|--------|
| 1 | **"Also link to" moves the document** (bug): it sends the attachment ID, for which the link endpoint moves the attachment. The request must say "move" or "add", and take several targets at once. | [#447](https://github.com/fhm84/sam/issues/447) |
| 2 | **Several files per upload** on a sheet, its edit page and its parts (`DocumentHandler` takes only the first file). | [#448](https://github.com/fhm84/sam/issues/448) |
| 3 | **Bulk assign**: select several unassigned documents, choose the sheet once, set the target part per document. | [#449](https://github.com/fhm84/sam/issues/449) |
| 4 | **Preview**: a shared dialog for PDFs and images wherever a document can be downloaded. | [#450](https://github.com/fhm84/sam/issues/450) |
| 5 | **Suggested part per document** in the bulk assign dialog, from the file name first, then by AI classification. | [#451](https://github.com/fhm84/sam/issues/451) |
| 6 | **Instrument pickers**: best match first ("horn" → "Horn (F)" before "Alt-Horn (F)"), with one shared ranking. | [#452](https://github.com/fhm84/sam/issues/452) |

Task 3 can use the multi-target link request from task 1; task 5 needs the dialog from
task 3. The others are independent.

## Open questions

1. Does a preview count as a download in the event log? It uses the same endpoint, so
   today it would (task 4).

## Related

- [Classification form enhancements](classification-enhancements.md): linking a classified
  document to a part the sheet already has ([#453](https://github.com/fhm84/sam/issues/453))
- [Classification queue](classification-queue.md): working through many unclassified scans
- [Thumbnail preview](../roadmap.md#thumbnail-preview--idea): first page as an image in lists

## Key files

- `server/src/main/java/de/halbmann/sam/business/documents/controller/AttachmentLinkService.java`
- `api/src/main/java/de/halbmann/sam/api/entity/documents/DocumentLinkRequest.java`
- `ui/src/main/webui/src/app/shared/base/document-handler.ts`
- `ui/src/main/webui/src/app/core/document-preview.service.ts`
- `ui/src/main/webui/src/app/features/uploads/` (assign dialog)
- `ui/src/main/webui/src/app/features/sheets/` (`sheet-detail.*`, `instrumentation-documents.*`)
