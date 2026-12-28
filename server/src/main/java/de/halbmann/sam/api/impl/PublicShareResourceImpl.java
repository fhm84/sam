package de.halbmann.sam.api.impl;

import de.halbmann.sam.api.boundary.PublicShareResource;
import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.api.entity.documents.DocumentDownload;
import de.halbmann.sam.api.entity.shares.PublicShareInfo;
import de.halbmann.sam.api.entity.shares.ShareType;
import de.halbmann.sam.api.entity.sheets.DownloadFormat;
import de.halbmann.sam.business.collections.controller.CollectionTocService;
import de.halbmann.sam.business.documents.controller.DocumentStore;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.downloads.controller.DocumentBundleService;
import de.halbmann.sam.business.downloads.controller.DownloadNames;
import de.halbmann.sam.business.downloads.controller.MergedPdfEntry;
import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.shared.controller.StreamWriter;
import de.halbmann.sam.business.shares.controller.ShareService;
import de.halbmann.sam.business.shares.entity.ShareEntity;
import jakarta.annotation.security.PermitAll;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.ForbiddenException;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.Response;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;

@PermitAll
@Slf4j
@RequestScoped
public class PublicShareResourceImpl implements PublicShareResource {

    @Inject
    ShareService shareService;

    @Inject
    DocumentStore documentStore;

    @Inject
    DocumentBundleService documentBundleService;

    @Inject
    CollectionTocService collectionTocService;

    @Inject
    DownloadNames downloadNames;

    @Context
    HttpHeaders headers;

    /** The language for download names: the app's (or the browser's) {@code Accept-Language}. */
    private Locale locale() {
        return DownloadNames.locale(headers != null ? headers.getAcceptableLanguages() : null);
    }

    @Override
    public PublicShareInfo getInfo(UUID token) {
        return shareService.getPublicInfo(token);
    }

    @Override
    public Response download(UUID token, AttachmentType type) {
        ShareEntity share = shareService.validateShare(token);
        if (share.getResourceType() == ShareType.INSTRUMENTATION) {
            shareService.logAccess(share.getId(), "instrumentation", share.getResourceId());
            return buildInstrumentationResponse(share, share.getResourceId());
        } else if (share.getResourceType() == ShareType.SHEET) {
            shareService.logAccess(share.getId(), "sheet", share.getResourceId());
            return buildSheetAllResponse(share.getResourceId(), type);
        } else if (share.getResourceType() == ShareType.COLLECTION) {
            shareService.logAccess(share.getId(), "collection", share.getResourceId());
            return buildCollectionAllResponse(share, type);
        }
        return Response.status(Response.Status.NOT_FOUND).build();
    }

    @Override
    public Response downloadToc(UUID token) {
        ShareEntity share = shareService.validateShare(token);
        if (share.getResourceType() != ShareType.COLLECTION) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }
        shareService.logAccess(share.getId(), "collection", share.getResourceId());

        byte[] pdf =
                collectionTocService.generateTocForGuests(share.getResourceId().toString());
        return Downloads.attachment(new ExportResult(out -> out.write(pdf), "collection-toc.pdf", "application/pdf"));
    }

    @Override
    public Response downloadPart(UUID token, UUID instrumentationId) {
        ShareEntity share = shareService.validateShare(token);
        if (share.getResourceType() == ShareType.COLLECTION) {
            if (!shareService.isInstrumentationInCollection(share, instrumentationId)) {
                throw new ForbiddenException();
            }
        } else if (share.getResourceType() == ShareType.SHEET) {
            if (!shareService.isInstrumentationInSheet(share.getResourceId(), instrumentationId)) {
                throw new ForbiddenException();
            }
        } else {
            return Response.status(Response.Status.NOT_FOUND).build();
        }
        shareService.logAccess(share.getId(), "instrumentation", instrumentationId);
        return buildInstrumentationResponse(share, instrumentationId);
    }

    @Override
    public Response downloadSheetAttachment(UUID token, UUID attachmentId) {
        ShareEntity share = shareService.validateShare(token);
        if (share.getResourceType() != ShareType.SHEET) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }
        if (!shareService.isAttachmentOnSheet(share.getResourceId(), attachmentId)) {
            throw new ForbiddenException();
        }
        shareService.logAccess(share.getId(), "attachment", attachmentId);
        DocumentDownload dl = documentStore.loadAttachment(attachmentId.toString());
        if (dl == null) {
            return Response.noContent().build();
        }
        return Downloads.attachment(
                dl, downloadNames.forAttachmentId(attachmentId.toString(), dl.filename(), locale()));
    }

    /**
     * Whether "download all" holds a file filed under a part: those of the type asked for, else the
     * parts. A file without a type counts as one: the page offers it with the part, and leaving it
     * out would go unnoticed.
     */
    private static boolean wantedPartFile(AttachmentEntity document, AttachmentType type) {
        AttachmentType actual = document.getType();
        if (type != null) {
            return type == actual;
        }
        return actual == null || actual == AttachmentType.PART || actual == AttachmentType.UNSPECIFIED;
    }

    private Response buildSheetAllResponse(UUID sheetId, AttachmentType type) {
        AttachmentType bundleType = type != null ? type : AttachmentType.PART;
        StreamWriter zip = documentBundleService.buildZipForSheet(
                sheetId.toString(),
                document -> document.getType() == bundleType,
                document -> wantedPartFile(document, type),
                locale());
        if (zip == null) {
            return Response.noContent().build();
        }
        // Named as when logged in: the title and the type
        return Downloads.attachment(new ExportResult(
                zip, downloadNames.forSheetBundle(sheetId, bundleType, locale()) + ".zip", "application/zip"));
    }

    private Response buildCollectionAllResponse(ShareEntity share, AttachmentType type) {
        UUID collectionId = share.getResourceId();
        StreamWriter zip = documentBundleService.buildZipForCollectionInstrumentations(
                collectionId.toString(),
                instr -> ShareService.covers(share, instr),
                document -> wantedPartFile(document, type) && ShareService.covers(share, document),
                locale());
        if (zip == null) {
            return Response.noContent().build();
        }
        return Downloads.attachment(
                new ExportResult(zip, downloadNames.forCollectionBundle(collectionId) + ".zip", "application/zip"));
    }

    /** The part's files the link covers: one file as it is, several as a ZIP. */
    private Response buildInstrumentationResponse(ShareEntity share, UUID instrumentationId) {
        List<MergedPdfEntry> entries =
                documentBundleService.buildMergeEntriesForInstrumentation(instrumentationId.toString(), null).stream()
                        .filter(entry -> ShareService.covers(share, entry.attachment()))
                        .toList();
        if (entries.isEmpty()) {
            return Response.noContent().build();
        }
        if (entries.size() == 1) {
            AttachmentEntity only = entries.get(0).attachment();
            DocumentDownload dl = documentStore.loadAttachment(only.getId().toString());
            if (dl == null) {
                return Response.noContent().build();
            }
            return Downloads.attachment(dl, downloadNames.forAttachment(only, locale()));
        }
        return Downloads.attachment(documentBundleService.bundle(
                entries, DownloadFormat.ZIP, downloadNames.forPartBundle(instrumentationId, locale()), locale()));
    }
}
