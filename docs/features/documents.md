# Documents & Attachments

SAM manages physical files (PDFs, audio, images, etc.) separately from metadata.

## Upload

Files are uploaded to a **staging area** (unlinked pool) or directly to a sheet or instrumentation. Supported via drag-and-drop or file picker, several files at once. On a sheet, its edit page and its parts they are uploaded one after the other, also when the page is left meanwhile (but not after closing the tab); one message at the end counts them and names the files that were refused.

Only content types on an allow-list are accepted (`sam.files.allowed-types`, see the [README](../../README.md)): PDF, common images, audio and MIDI, MusicXML, text documents. The type is detected from the file's content (its signature), so a web page or a program renamed to `.pdf` is refused with 400. Only content without a known signature takes its type from the name; it is then stored and served under that type. Every API response carries `X-Content-Type-Options: nosniff`, so browsers keep to the declared type and never run such a file as a page.

A file may have up to 100 MB (`quarkus.http.limits.max-body-size`); a larger one is refused with 413. Uploading, downloading, merging and classifying a PDF work on temporary files instead of the server's memory, so large scans need free space in `/tmp`, not more heap.

Every upload can be scanned for viruses with ClamAV (`sam.antivirus.enabled`, off by default, [setup](../architecture/production-setup.md#virus-scan-optional)). An infected file is refused with 422 and the name of what was found, and the refusal goes into the [event log](event-log.md); while the scanner doesn't answer, or when a file is too large or nested too deeply for it, uploads are refused with 503. The app says which of the three it was, for each file. A refused file isn't stored, and a file it should have replaced stays. Files stored before the scan was switched on aren't scanned yet ([plan](../plans/virus-scan.md)).

Compressed MusicXML (`.mxl`) is accepted. MuseScore files (`.mscz`) are refused by default. To accept them, add `application/x-musescore` to the list (up to Tika 3 it was `application/zip`, which no longer covers them): set `SAM_FILES_ALLOWED_TYPES` on the server, repeating the default list from `application.properties`, since the variable replaces it as a whole. `docker-compose.prod.yml` doesn't pass this variable on, so set it in an override file's `environment` for `sam-server`.

## Attachment types

| Type | Description |
|------|-------------|
| `FULL_SCORE` | Complete conductor's score |
| `PART` | Individual instrument part |
| `COVER` | Title page / decorative cover |
| `LYRICS` | Text-only lyrics document |
| `MIDI` | MIDI playback file |
| `AUDIO` | MP3 / WAV recording |
| `ANNOTATIONS` | Score with markings, fingerings |
| `IMAGE` | Scanned JPG / PNG |
| `ANALYSIS` | Harmonic or structural analysis |
| `TRANSCRIPTION` | Manually transcribed version |
| `EXTERNAL_LINK` | URL to an external resource |
| `MUSIC_XML` | MusicXML / MXL exchange format |
| `OTHER` / `UNSPECIFIED` | Catch-all |

A PDF or picture uploaded on a part, or assigned to parts only, becomes a `PART` unless another type is chosen.

## Document features

- **Deduplicated storage** — each file is stored once under a random path; its SHA-256 checksum identifies it, so uploading the same file twice reuses the stored document instead of duplicating it (see [Storage & Deduplication](../architecture/concepts/storage-and-deduplication.md)).
- **Integrity check** — admins can re-hash every stored file on the Configuration page and see damaged, missing and orphaned files (`POST /api/admin/storage/integrity-check`).
- **Virus scan of the stored files** — with the virus scan on, admins can have every stored file scanned on the Configuration page: those from before it was switched on, and those with malware ClamAV didn't know at the upload. It runs in the background, lists infected files with the pieces, parts and collections they are used in, and deletes nothing (`POST /api/admin/antivirus/stored-files`).
- **Pluggable storage backend** — local filesystem or AWS S3.
- **ETag-based HTTP caching** on download.
- **Read access** follows the sheet: a document is served only to who reads its sheet (404
  otherwise); substitutes and guests get only their instruments' parts and no full score. The
  upload inbox is for the librarian and the admin. Details:
  [API surface](api-surface.md#read-access-by-role).
- **Linking & relinking** — a document in the unlinked pool can be assigned to a sheet or instrumentation at any time. If the sheet lacks the part, the assign dialog creates it for an instrument of the catalogue (part label, clef and notation type optional) and links the document to it; the upload target dialog offers the same. If the new part would repeat one the sheet has, a notice offers that one. "Edit link" on a document changes its type or moves it: to the piece itself, another part, or another piece, where the same part is preselected if there is one. It can also put the document back into the uploads. A place that already has the file refuses it (409), also when it is uploaded there again; the message says so. The file of a collection's text item can't be moved, only linked to further places. Deleting a document deletes the file, too, unless it is linked elsewhere; the question before says which. "Also link to" on a document of the piece or of a part links the same file to further parts or the piece in one step and keeps the link it has; a place that already has the file is skipped, and deleting one of the links keeps the file for the others.
- **Batch download** — select multiple documents for download as a ZIP archive or as a **merged PDF** (when all selected files are PDFs). Up to 200 documents per download; a merged PDF is built on disk, not in memory, and at most two are built at once (a third waits up to two minutes, then gets 409 "try again"); sending it doesn't count, so a slow connection keeps nobody waiting. A PDF that can't be merged (it needs a password or is damaged) is replaced by a page that names it, so the other files still arrive. A ZIP, also of an export, fails when a stored file is missing instead of arriving without it.
- **Protected PDFs** — a downloaded PDF gets the piece's title, composer and part in its document properties. One with usage restrictions (typical for bought sheet music: it opens without a password, but may not be changed) is sent as it is.
- **Download names** — a downloaded file is named after the sheet, not the scanner: a part as `<title> – <instrument>` (`1000 Träume weit – Tenorhorn in B 1.pdf`, with `(<type>)` added for non-parts such as audio), a document of the sheet as `<title> – <type>` (`… – Partitur.pdf`). The same names apply to single downloads, share links and the files inside ZIPs; the type follows the app's language (sent as `Accept-Language`). Umlauts stay, characters file systems reject are replaced. A document not attached anywhere keeps its original file name. Built in `DownloadNames`.
- **Unlinked pool** (`/uploads`) — staging area showing all documents not yet assigned, with classify and assign actions. The newest upload comes first; the list can be sorted by file name or upload date and searched by file name. Files dropped together are uploaded one after the other (also when the page is left meanwhile) and end in one message, which names the refused ones. The assign dialog offers the piece chosen last. Ticked documents (also on several pages of the list) are assigned to one piece together: the piece is chosen once, then each document gets its target (the piece itself, one or more of its parts, or a new part) and its document type, which can also be set for all; the preview shows the document in use. Either all of them are assigned or none, and a new part named for several documents is created once. The target is suggested from the file name ("Horn 2 in F.pdf"): instrument name or alias, key, number and clef are compared with the parts of the piece. A part the piece lacks is suggested as a new one, a score for the piece itself; if several parts fit equally well, they are offered to pick from. For names that say nothing ("scan_0012.pdf") the librarian can start the AI analysis, which reads the documents one after the other and can be stopped; one it refuses (e.g. a scan that is too large) says why. Uncertain suggestions and those of the AI are marked, and nothing is linked before the librarian confirms.

## Preview

"Preview" next to "Download" shows a PDF or an image in a dialog: on the uploads page and for the
documents of a piece and of its parts, also on the edit page and in the list's side panel. An eye does
the same beside a part in [My Parts](my-parts.md) and in a collection, and beside the attachment of a
collection's text item. Other files (MIDI, MusicXML, TIFF) can only be downloaded. The dialog also opens the file in a new browser tab,
which is the way to see a PDF where a phone's browser shows none within a page. Who may download a
document may preview it; a preview is no download in the [event log](event-log.md#recorded-events).

Share links have no preview, only the download.

## Scans on a piece's page

Above the parts of a piece, the librarian sees how many parts have a file ("5 of 35 parts have a
file"), can list only those without one, and can drop all scans at once:

1. The scans are uploaded to the piece itself, PDFs and pictures as `PART`.
2. The assign dialog of the uploads page opens for the new files, with this piece given and a part
   suggested for each from its file name (or by the AI).
3. Assigned files move from the piece to their parts, all of them or none.

Files that aren't assigned stay on the piece, where "Assign" offers them again: those of type `PART` or
without a type, not a score or a recording. Substitutes and guests don't see them there
([ADR-0021](../architecture/decisions/adr-0021-access-model.md)). A part without a file says "missing"
once another part of the piece has one; a piece that exists only on paper lacks nothing. The side panel
of the list shows none of this.

## Related

- [AI Classification](ai-classification.md) — turning an uploaded document into archive entities
- [Event Log](event-log.md) — downloads are tracked as read events, previews aren't
