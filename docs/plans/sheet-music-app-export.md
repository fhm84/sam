# Plan: Sheet Music App Export

Roadmap: [Sheet music app export](../roadmap.md#sheet-music-app-export--in-progress)
· Decision: [ADR-0022](../architecture/decisions/adr-0022-parts-export-formats.md)

**Why:** "my parts as one PDF" reaches every sheet music app, but as one long document per
concert. With an app's own setlist format, each piece arrives as a score of its own, in
programme order. SAM is used with different apps, so a format should be one class that
somebody who has the app can contribute.

## Design

```mermaid
flowchart LR
    R["GET /sheet-collections/{id}/my-parts?format="] --> S["MyCollectionPartsService<br/>picks what the caller reads"]
    S -->|PartsExport| E{{PartsExporter}}
    E --- Z[ZIP]
    E --- M[MERGED_PDF]
    E --- F[FORSCORE]
    E --- B[MOBILESHEETS]
    E -->|ExportResult| D[Downloads]
```

```java
public interface PartsExporter {

    /** Stable, used in the URL: "ZIP", "MERGED_PDF", "FORSCORE". */
    String id();

    /** Shown when the UI has no translation for the id; for an app, its name. */
    String label();

    /** Not confirmed on a device yet; the UI says so. */
    default boolean experimental() {
        return false;
    }

    /** Empty when these parts don't fit the format; the caller gets the ZIP instead. */
    Optional<ExportResult> export(PartsExport parts, Locale locale);
}

/** The caller's parts of a collection, in setlist order; also pieces and parts without a file. */
public record PartsExport(String name, LocalDate date, String baseName, List<Piece> pieces) {

    public record Piece(String position, String title, String composer, List<Part> parts) {}

    public record Part(String label, boolean lost, List<PartFile> files) {}

    /** The same documentId under two parts of a piece is one file (a "Trumpet 1+2" scan). */
    public record PartFile(UUID documentId, String fileName, String mimeType, FileContent content) {}
}
```

### Decisions

- **`PartsExport` replaces two lookups.** The ZIP and the merged PDF each walk the collection
  today (`collectionPartFiles`, `collectionPartsPdf`). One walk builds `PartsExport`, inside the
  transaction; files are opened later, while the download is written.
- **The service checks for "nothing to export" before it calls an exporter:** that stays a 204
  for every format.
- **Fallback to the ZIP** stays as it is for the merged PDF (a file that isn't a PDF, or more
  than 200 files) and holds for every format, so no part goes missing silently. The
  `Parts-Format` header names the format sent (an app's format may be a ZIP too), so the UI can
  tell the user, as it does today.
- **Memory:** exporters stream. A format that has to load PDFs uses the merger with its
  temp-file cache and its limit on parallel merges, never the heap.
- **API:** `format` on `/my-parts` becomes a string. `ZIP` (default) and `MERGED_PDF` keep
  working; an unknown id answers 400 (`ValidationException`). The batch download of documents
  keeps the `DownloadFormat` enum.
- **List of formats:** `GET /sheet-collections/parts-formats` returns `id`, `label` and
  `experimental` for any login; ZIP and merged PDF first, then by label.

## Tasks

| # | Task | Status |
|---|------|--------|
| 1 | `PartsExporter`, `PartsExport` and a registry (lookup by id, two beans with the same id fail a test); `MyCollectionPartsService` builds `PartsExport`. ArchUnit rule: `business/downloads/exporter/` uses no entities, repositories, `security` or JAX-RS. | done |
| 2 | Move ZIP and merged PDF behind the interface. The merger takes plain files instead of `AttachmentEntity`, shared with the batch download. No visible change: `OwnPartsTest` passes unchanged. | done |
| 3 | `label()` and `experimental()` on the interface, string `format` and `GET /sheet-collections/parts-formats`, with tests for the unknown id and the list. | done |
| 4 | UI: the "Download my parts" menu is built from the list, with translations for the known ids and an "experimental" note; file extension and the "ZIP instead" message no longer tied to `MERGED_PDF`. | done |
| 5 | forScore exporter (below), experimental. | done |
| 6 | MobileSheets exporter (below), experimental. | done |
| 7 | [Add your sheet music app](../architecture/concepts/sheet-music-app-formats.md) for contributors: the interface, a test to copy, how to confirm a format on a device; an issue form, and an issue per app asking for a tester. | done |
| 8 | Confirm the two formats on a device, settle the open questions below, and remove "experimental": forScore [#562](https://github.com/fhm84/sam/issues/562), MobileSheets [#564](https://github.com/fhm84/sam/issues/564). | pending, needs testers |

Tasks 1 to 4 are useful alone; 5 and 6 don't depend on each other. Tasks 1 and 2 go into one
pull request, so the interface never exists without a user.

## The formats

Read from the documentation on 2026-12-28; not tried on a device (task 8).

### forScore

[Open Setlist (4SS)](https://forscore.co/developers-file-types/): XML with the extension `.4ss`,
since forScore 12.

```xml
<?xml version="1.0" encoding="UTF-8" ?>
<forScore kind="setlist" version="1.0" title="Spring Concert">
  <score title="First Piece – Trumpet 1" path="First Piece – Trumpet 1.pdf" data="(Base64 PDF)" />
  <placeholder title="Second Piece" />
</forScore>
```

- `data` holds the PDF itself and needs forScore 14.3; so the whole concert is one file, about a
  third larger than its PDFs. It is written as a stream.
- One `score` per file; a piece without a file for the caller becomes a `placeholder`.
- `title` is only the name of the placeholder when the file can't be found. What the library
  shows comes from elsewhere, so the file name has to read well.
- Files that aren't PDFs don't fit: fall back to the ZIP.

### MobileSheets

[Manual](https://www.zubersoft.com/mobilesheets/MobileSheets.pdf), "CSV or PDF Bookmark Import": a
PDF and a CSV in the same folder; the first line names the columns.

```csv
title;pages;composers;setlists
First Piece;2-3;A. Composer;Spring Concert
```

- A ZIP with the merged PDF and the CSV; the musician unpacks it first. One row per piece, with
  the pages of all its parts. A piece without a file has no pages and is left out.
- The two files have the same name: the app finds the PDF by it.
- No contents page in front: its page numbers mean nothing once the PDF is split into songs.
- `|` separates several values, `;` the columns. How to escape them isn't documented, so they
  are replaced in titles and names.
- The merged PDF alone can already be split by its bookmarks there, without the setlist.

## Open questions

- **forScore:** the page says a 4SS file "cannot contain PDF files" and documents `data` further
  down. Only a device shows whether the import works as described.
- **Large scans in forScore:** each PDF is one XML attribute, and some XML parsers limit its
  length: libxml2 with its defaults refuses a PDF of more than about 7.5 MB (measured
  2026-12-28). Whether forScore has such a limit is unknown; a test on a device needs one scan
  of 10 MB or more.
- **MobileSheets:** the manual doesn't name the CSV's encoding; SAM writes UTF-8 without a byte
  order mark. Umlauts in titles show whether that is right.
- **Downloading again:** forScore renames a file whose name exists, so a second download
  probably leaves duplicates in the library. Is a second variant without `data`, which only
  refers to scores already there, worth it?
- **Title and composer in the PDF:** forScore can read them from the PDF's own properties.
  Writing them means loading every PDF; decide after the first test on a device.
- **Share links** for guests offer only ZIPs. They could use the same exporters later; not
  part of this plan.

## Key files

- `server/src/main/java/de/halbmann/sam/business/downloads/controller/` (`MyCollectionPartsService`, `DocumentBundleService`), `exporter/`
- `server/src/main/java/de/halbmann/sam/business/shared/controller/ExportResult.java`
- `api/src/main/java/de/halbmann/sam/api/boundary/SheetCollectionsResource.java`
- `server/src/main/java/de/halbmann/sam/api/impl/SheetCollectionsResourceImpl.java`
- `server/src/test/java/de/halbmann/sam/ArchitectureTest.java`, `api/boundary/OwnPartsTest.java`
- `ui/src/main/webui/src/app/features/collections/collection-detail-page.ts`, `core/api/collections-api.service.ts`
