# Add Your Sheet Music App

"Download my parts" of a collection can come in the format of a sheet music app, so that a
concert arrives there as a setlist. Each format is one Java class behind the `PartsExporter`
interface ([ADR-0022](../decisions/adr-0022-parts-export-formats.md)). This page is for whoever
wants to add one, or to confirm one on a device.

You don't write Java, or have the app but no time? Open an issue with the
[Sheet music app](https://github.com/fhm84/sam/issues/new?template=sheet_music_app.yml) form.
Knowing how the app imports a setlist, or trying a download on your tablet, helps as much as code.

## Which formats fit

- **The app documents the format**, and importing it is meant for others. No reverse-engineered
  backups or library files: they change without notice.
- **It is a file to download.** No sync with the app, and no annotations coming back.

An app that only imports PDFs needs nothing: "As one PDF" has a bookmark per piece and part.

## What SAM does for you

- **Access:** the parts you get are already limited to what the musician reads. An exporter has
  no way to look anything up, and `ArchitectureTest` keeps it so.
- **The menu:** the UI asks the server for the formats and shows yours as "For *app*
  (experimental)". No change in the UI, its translations or the `api` module.
- **The fallback:** return `Optional.empty()` when the parts don't fit (say, one is an image).
  The musician gets the ZIP and a message, so no part goes missing.
- **Nothing to export:** you are only called when there is at least one file.

## Write the class

Put it into `server/src/main/java/de/halbmann/sam/business/downloads/exporter/`. This one is
complete; it sends the PDFs as a ZIP:

```java
package de.halbmann.sam.business.downloads.exporter;

import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.shared.controller.FilenameUtils;
import de.halbmann.sam.business.shared.controller.StreamWriter;
import de.halbmann.sam.business.shared.controller.Zips;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.HashSet;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

@ApplicationScoped
public class ExampleAppPartsExporter implements PartsExporter {

    @Override
    public String id() {
        return "EXAMPLE_APP"; // in the URL: never changes once released
    }

    @Override
    public String label() {
        return "Example App"; // the app's name, as the menu shows it
    }

    @Override
    public boolean experimental() {
        return true; // until somebody has confirmed it on a device
    }

    @Override
    public Optional<ExportResult> export(final PartsExport parts, final Locale locale) {
        if (!parts.files().stream().allMatch(PartsExport.PartFile::isPdf)) {
            return Optional.empty();
        }
        StreamWriter body = Zips.of(zip -> {
            Set<String> names = new HashSet<>();
            for (PartsExport.PartFile file : parts.files()) {
                Zips.add(zip, FilenameUtils.uniqueZipName(file.fileName(), names), file.content());
            }
        });
        return Optional.of(new ExportResult(body, parts.baseName() + " (Example App).zip", "application/zip"));
    }
}
```

Two real ones to read: `ForScorePartsExporter` (one XML file with the PDFs in it) and
`MobileSheetsPartsExporter` (one merged PDF and a CSV with the pages of each piece).

### What to watch out for

- **Don't load the files into memory.** Open them while you write, one after the other, as
  above: a concert of scans can be larger than the server's memory. A format that needs one PDF
  uses `PdfMerger`, which merges on disk and limits how many merges run at once. A PDF it can't
  merge (password, damaged) becomes a page that names it.
- **Don't end a file that isn't complete.** When a stored file can't be read, let the exception
  through and close nothing: the download then fails, instead of arriving without a part. `Zips`
  does that for a ZIP.
- **A piece may have no file.** `PartsExport` holds every piece the musician reads, in setlist
  order, also one without a part for them (`parts` is empty) or with a part on paper only
  (`files` is empty). Show it as a placeholder if the format has one.
- **One scan may serve two parts.** A "Trumpet 1+2" file has the same `documentId` under both;
  `Piece.files()` gives each document once.
- **File names repeat.** Use `FilenameUtils.uniqueZipName`, and escape titles the way the format
  asks for: they hold umlauts, quotes, `&` and `;`.
- **Link the format's documentation** in the class comment, with the app version it needs.

## Test it

Copy `ForScorePartsExporterTest`: it needs no server and builds its concert from plain values.
Read your file back and check at least the order of the pieces, a piece without a file, a scan
under two parts, special characters in titles, and that a file that isn't a PDF gives
`Optional.empty()`.

`OwnPartsTest` downloads every format in the list, so it covers yours without a change.
`PartsExportersTest` fails when two formats have the same id. These tests start a PostgreSQL
container, so Docker has to run:

```bash
./mvnw spotless:apply
./mvnw test -pl server -am -Dsurefire.failIfNoSpecifiedTests=false \
  "-Dtest=ExampleAppPartsExporterTest,PartsExportersTest,OwnPartsTest,ArchitectureTest"
```

Then add your format to the "Own parts" entry in [Collections](../../features/collections.md) and
open a pull request ([CONTRIBUTING](../../../CONTRIBUTING.md)).

## Confirm it on a device

A new format is marked experimental until somebody has imported it into the app. The download can
be made on a computer and sent to the tablet. Try:

- [ ] a setlist of a few pieces: all there, in programme order, under the right names
- [ ] a title with umlauts or accents
- [ ] a piece without a file for you
- [ ] a piece with two parts
- [ ] a scan of 10 MB or more
- [ ] the same setlist imported a second time: are there duplicates?

Report it in the format's issue, or with the
[Sheet music app](https://github.com/fhm84/sam/issues/new?template=sheet_music_app.yml) form:
app version, device, and what happened. Please attach no copyrighted sheet music.

When it works, a pull request removes `experimental()` from the class and "(experimental)" from
the feature page. Small flaws don't block that; describe them on the feature page.

| Format | Written from | Confirmed |
|---|---|---|
| forScore | [Developers: file types](https://forscore.co/developers-file-types/) | not yet, [#562](https://github.com/fhm84/sam/issues/562) |
| MobileSheets | [Manual](https://www.zubersoft.com/mobilesheets/MobileSheets.pdf), "CSV or PDF Bookmark Import" | not yet, [#564](https://github.com/fhm84/sam/issues/564) |
