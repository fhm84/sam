package de.halbmann.sam.api.impl;

import de.halbmann.sam.api.boundary.DocumentsResource;
import de.halbmann.sam.api.entity.classification.ClassificationApplyRequest;
import de.halbmann.sam.api.entity.classification.ClassificationApplyResult;
import de.halbmann.sam.api.entity.classification.SheetClassification;
import de.halbmann.sam.api.entity.documents.*;
import de.halbmann.sam.api.entity.eventlog.EventType;
import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.sheets.BatchDownloadRequest;
import de.halbmann.sam.api.entity.sheets.DownloadFormat;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.documents.controller.DocumentAssignmentService;
import de.halbmann.sam.business.documents.controller.DocumentStore;
import de.halbmann.sam.business.downloads.controller.DocumentBundleService;
import de.halbmann.sam.business.downloads.controller.DownloadNames;
import de.halbmann.sam.business.downloads.controller.MergedPdfEntry;
import de.halbmann.sam.business.eventlog.controller.EventLogService;
import de.halbmann.sam.business.shared.exception.ValidationException;
import de.halbmann.sam.business.sheets.controller.InstrumentationService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.sam.classification.controller.DocumentClassificationService;
import de.halbmann.sam.security.CurrentUserService;
import de.halbmann.sam.security.Roles;
import io.quarkus.security.Authenticated;
import jakarta.annotation.security.RolesAllowed;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.InternalServerErrorException;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.Response;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import java.util.Optional;
import java.util.function.Predicate;
import lombok.extern.slf4j.Slf4j;
import org.slf4j.event.Level;

@Slf4j
@Authenticated
@RequestScoped
public class DocumentsResourceImpl implements DocumentsResource {

    @Inject
    DocumentStore documentStore;

    @Inject
    AttachmentLinkService attachmentLinkService;

    @Inject
    DocumentAssignmentService documentAssignmentService;

    @Inject
    DocumentBundleService documentBundleService;

    @Inject
    DocumentClassificationService classificationService;

    @Inject
    EventLogService eventLogService;

    @Inject
    DownloadNames downloadNames;

    @Inject
    SheetCollectionService collectionService;

    @Inject
    SheetService sheetService;

    @Inject
    InstrumentationService instrumentationService;

    @Inject
    CurrentUserService currentUserService;

    @Context
    HttpHeaders headers;

    @PathParam("instrumentationId")
    String instrumentationId;

    @PathParam("sheetId")
    String sheetId;

    /**
     * Under {@code /sheets/{sheetId}/instrumentations/{instrumentationId}/documents}, the part must
     * belong to that sheet: the sheet's locator checked the sheet, not the part (ADR-0021).
     */
    private void requirePartOnSheet() {
        if (instrumentationId != null && sheetId != null) {
            instrumentationService.requireOnSheet(sheetId, instrumentationId);
        }
    }

    @Override
    public PaginatedResponse<Attachment> list(DocumentFilterRequest filterRequest) {
        requirePartOnSheet();
        List<Attachment> attachments;
        if (instrumentationId != null) {
            attachments = attachmentLinkService.loadAttachmentsByInstrumentation(instrumentationId).stream()
                    .filter(attachment -> readableOnSheet().test(attachment.getId()))
                    .toList();
        } else if (sheetId != null) {
            Predicate<UUID> readable = sheetService.readableAttachmentsOf(sheetId);
            attachments = attachmentLinkService.loadAttachmentsBySheet(sheetId).stream()
                    .filter(attachment -> readable.test(attachment.getId()))
                    .toList();
        } else {
            attachments = new ArrayList<>();
        }
        // TODO: maybe we could/should also implement the filter to not only show unlinked documents?
        return PaginatedResponse.all(attachments);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public PaginatedResponse<DocumentDownload> listUnlinkedDocuments(DocumentFilterRequest filterRequest) {
        var result = documentStore.listUnlinkedDocuments(filterRequest);
        return PaginatedResponse.of(result.data(), filterRequest.getPage(), result.totalCount());
    }

    @Override
    public Response downloadBatch(AttachmentType type, boolean includeInstrumentations, DownloadFormat format) {
        requirePartOnSheet();
        List<MergedPdfEntry> entries;
        String baseName;

        if (instrumentationId != null) {
            Predicate<UUID> readable = readableOnSheet();
            entries = documentBundleService.buildMergeEntriesForInstrumentation(instrumentationId, type).stream()
                    .filter(entry -> readable.test(entry.attachment().getId()))
                    .toList();
            baseName = downloadNames.forPartBundle(UUID.fromString(instrumentationId), locale());
        } else if (sheetId != null) {
            Predicate<UUID> readable = sheetService.readableAttachmentsOf(sheetId);
            entries = documentBundleService.buildMergeEntriesForSheet(sheetId, type, includeInstrumentations).stream()
                    .filter(entry -> readable.test(entry.attachment().getId()))
                    .toList();
            baseName = downloadNames.forSheetBundle(UUID.fromString(sheetId), type, locale());
        } else {
            return Response.status(Response.Status.BAD_REQUEST).build();
        }

        if (entries.isEmpty()) {
            return Response.noContent().build();
        }

        eventLogService.log(
                EventType.DOCUMENT_BATCH_DOWNLOAD,
                instrumentationId != null ? "instrumentation" : "sheet",
                instrumentationId != null ? UUID.fromString(instrumentationId) : UUID.fromString(sheetId),
                Map.of("count", entries.size(), "format", format.name()));

        return Downloads.attachment(documentBundleService.bundle(entries, format, baseName, locale()));
    }

    @Override
    public Response downloadBatchByIds(BatchDownloadRequest request) {
        if (request == null || request.getIds() == null || request.getIds().isEmpty()) {
            return Response.status(Response.Status.BAD_REQUEST).build();
        }

        // Attachments the caller may not read are left out, like unknown IDs
        List<MergedPdfEntry> entries = documentBundleService.buildMergeEntriesById(request.getIds()).stream()
                .filter(entry -> mayReadAttachment(entry.attachment().getId()))
                .toList();
        if (entries.isEmpty()) {
            return Response.noContent().build();
        }

        eventLogService.log(
                EventType.DOCUMENT_BATCH_DOWNLOAD,
                "attachment",
                null,
                Map.of(
                        "count",
                        entries.size(),
                        "format",
                        request.getFormat() != null ? request.getFormat().name() : "ZIP"));

        String baseName =
                request.getBaseName() != null && !request.getBaseName().isBlank() ? request.getBaseName() : "documents";
        return Downloads.attachment(documentBundleService.bundle(entries, request.getFormat(), baseName, locale()));
    }

    @Override
    public Response load(String docIdentifier, boolean preview, String ifNoneMatch) {
        requirePartOnSheet();
        DocumentDownload attachment;
        if (instrumentationId != null) {
            // Substitutes and guests don't read a full score filed under their part (ADR-0021)
            attachment = parseUuid(docIdentifier).filter(readableOnSheet()).isPresent()
                    ? attachmentLinkService.loadAttachmentByInstrumentation(instrumentationId, docIdentifier)
                    : null;
        } else if (sheetId != null) {
            // Substitutes and guests read only some of the sheet's documents (ADR-0021): as if the
            // others didn't exist
            attachment = parseUuid(docIdentifier)
                            .filter(sheetService.readableAttachmentsOf(sheetId))
                            .isPresent()
                    ? attachmentLinkService.loadAttachmentBySheet(sheetId, docIdentifier)
                    : null;
        } else {
            attachment = loadTopLevel(UUID.fromString(docIdentifier));
        }
        if (attachment == null) {
            log.info("Document ({}) not found", docIdentifier);
            return Response.status(Response.Status.NOT_FOUND).build();
        }

        String etagValue = "\"sha256:" + attachment.checksumSha256() + "\"";
        String downloadName = downloadNames.forAttachmentId(docIdentifier, attachment.filename(), locale());

        // If-None-Match handling. The file was opened already, and a 304 doesn't send it: close it
        // here, or every revalidation leaks a file handle (with S3, a pooled connection)
        if (etagMatches(ifNoneMatch, etagValue)) {
            closeUnsent(attachment);
            return Response.notModified().tag(etagValue).build();
        }

        if (!preview) {
            eventLogService.log(
                    EventType.DOCUMENT_DOWNLOAD,
                    "document",
                    attachment.id(),
                    Map.of("filename", attachment.filename()));
        }

        try {
            return Response.ok(Downloads.stream(attachment))
                    .type(attachment.mimeType())
                    .header("Content-Length", attachment.size())
                    .header("X-Checksum-SHA256", attachment.checksumSha256())
                    .header("Cache-Control", "private, max-age=3600")
                    // The file name's type label follows the language: don't reuse it across languages
                    .header("Vary", "Accept-Language")
                    .header("Content-Disposition", Downloads.disposition("inline", downloadName))
                    .tag(etagValue)
                    .build();
        } catch (final Exception ex) {
            closeUnsent(attachment);
            log.atWarn()
                    .setCause(ex)
                    .log(() -> String.format("Failed to build response for document (%s)", docIdentifier));
            return Response.serverError().build();
        }
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public DocumentUpload uploadDocument(FileUploadRequest request) {
        log.atLevel(Level.DEBUG)
                .log(() -> "File-Upload ... filename: " + request.getFile().fileName());

        try (InputStream inputStream = Files.newInputStream(request.getFile().uploadedFile())) {
            boolean linked = sheetId != null || instrumentationId != null;
            // With a target, linkDocument below creates the attachment; a typed save would add a
            // second one that belongs nowhere and keeps the document's reference count above 0
            DocumentUpload upload =
                    documentStore.save(request.getFile().fileName(), inputStream, linked ? null : request.getType());

            if (linked) {
                DocumentLinkRequest documentLinkRequest = new DocumentLinkRequest();
                if (sheetId != null) {
                    documentLinkRequest.setSheetId(UUID.fromString(sheetId));
                }
                if (instrumentationId != null) {
                    documentLinkRequest.setInstrumentationId(UUID.fromString(instrumentationId));
                }
                if (request.getType() != null) {
                    documentLinkRequest.setAttachmentType(request.getType());
                }
                Attachment attachment =
                        attachmentLinkService.linkDocument(upload.document().id(), documentLinkRequest);

                log.atLevel(Level.INFO)
                        .log(() -> "File uploaded and linked - filename: "
                                + request.getFile().fileName() + " (" + attachment.getId() + ")");
                return new DocumentUpload(upload.document(), attachment);
            } else {
                log.atLevel(Level.INFO)
                        .log(() ->
                                "File uploaded - filename: " + request.getFile().fileName());
                return upload;
            }
        } catch (IOException | NoSuchAlgorithmException e) {
            log.atWarn()
                    .setCause(e)
                    .log(() -> "Failed to upload file " + request.getFile().fileName());
            throw new InternalServerErrorException("Failed to save file", e);
        }
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public Attachment linkDocument(String docIdentifier, DocumentLinkRequest documentLink) {
        UUID id = UUID.fromString(docIdentifier);
        // Moved, it would belong to the text item as well, and go with it when that is deleted
        if (collectionService.isTextItemAttachment(id)) {
            throw new ValidationException(
                    "The file belongs to a text item of a collection and can't be moved from there;"
                            + " POST /documents/{id}/links links it to further places");
        }
        return attachmentLinkService.linkDocument(id, documentLink);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public List<Attachment> addLinks(String docIdentifier, DocumentLinksRequest links) {
        return attachmentLinkService.addLinks(UUID.fromString(docIdentifier), links);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public List<Attachment> assignDocuments(DocumentsAssignRequest request) {
        return documentAssignmentService.assign(request);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public SheetClassification classify(String docIdentifier) {
        SheetClassification result = classificationService.classify(UUID.fromString(docIdentifier));
        eventLogService.log(
                EventType.DOCUMENT_CLASSIFIED,
                "document",
                UUID.fromString(docIdentifier),
                Map.of(
                        "title",
                        result.suggested() != null && result.suggested().getTitle() != null
                                ? result.suggested().getTitle()
                                : ""));
        return result;
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public ClassificationApplyResult applyClassification(String docIdentifier, ClassificationApplyRequest request) {
        ClassificationApplyResult result = classificationService.apply(UUID.fromString(docIdentifier), request);
        eventLogService.log(
                EventType.DOCUMENT_CLASSIFICATION_APPLIED,
                "document",
                UUID.fromString(docIdentifier),
                Map.of("sheetId", result.sheetId() != null ? result.sheetId().toString() : ""));
        return result;
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public void delete(String docIdentifier) {
        if (sheetId == null && instrumentationId == null) {
            documentStore.deleteIfUnlinked(UUID.fromString(docIdentifier));
        } else {
            attachmentLinkService.deleteAttachmentOf(sheetId, instrumentationId, docIdentifier);
        }
    }

    /**
     * Which attachments of the sheet in the path the caller reads (substitutes and guests: not all,
     * ADR-0021); every attachment outside a sheet's path.
     */
    private Predicate<UUID> readableOnSheet() {
        return sheetId != null ? sheetService.readableAttachmentsOf(sheetId) : attachmentId -> true;
    }

    private static Optional<UUID> parseUuid(String value) {
        try {
            return Optional.of(UUID.fromString(value));
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
    }

    /**
     * {@code /documents/{id}}: an attachment by its ID if the caller may read it, else a bare
     * document by its ID, which is the upload inbox's preview and for librarians and admins only.
     * {@code null} (404) otherwise, as if it didn't exist.
     */
    private DocumentDownload loadTopLevel(UUID id) {
        if (attachmentLinkService.isAttachment(id)) {
            return mayReadAttachment(id) ? documentStore.loadAttachment(id.toString()) : null;
        }
        if (!currentUserService.isLibrarianOrAdmin()) {
            return null;
        }
        return documentStore.load(id);
    }

    /**
     * Whether the caller may read an attachment named only by its ID (ADR-0021): one of a sheet or
     * part when they read that sheet, a collection text item's when they see the collection, and
     * one linked to neither only with the whole archive.
     */
    private boolean mayReadAttachment(UUID attachmentId) {
        Optional<Boolean> bySheet = sheetService.mayReadSheetAttachment(attachmentId);
        if (bySheet.isPresent()) {
            return bySheet.get();
        }
        if (collectionService.isTextItemAttachment(attachmentId)) {
            return collectionService.mayReadAttachment(attachmentId);
        }
        return sheetService.callerReadsWholeArchive();
    }

    private static void closeUnsent(DocumentDownload download) {
        try {
            download.stream().close();
        } catch (IOException | RuntimeException e) {
            log.debug("Closing the unsent document {} failed", download.id(), e);
        }
    }

    private boolean etagMatches(String ifNoneMatch, String currentEtag) {
        if (ifNoneMatch == null || ifNoneMatch.isBlank()) {
            return false;
        }

        return "*".equals(ifNoneMatch.trim())
                || Arrays.stream(ifNoneMatch.split(","))
                        .map(String::trim)
                        .anyMatch(tag -> tag.equals(currentEtag) || tag.equals("W/" + currentEtag));
    }

    /** The language for download names: the app's language, sent as {@code Accept-Language}. */
    private Locale locale() {
        return DownloadNames.locale(headers != null ? headers.getAcceptableLanguages() : null);
    }
}
