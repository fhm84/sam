package de.halbmann.sam.api.impl;

import de.halbmann.sam.api.boundary.PublicShareResource;
import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.api.entity.documents.DocumentDownload;
import de.halbmann.sam.api.entity.shares.PublicShareInfo;
import de.halbmann.sam.api.entity.shares.ShareType;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository;
import de.halbmann.sam.business.collections.controller.CollectionTocService;
import de.halbmann.sam.business.collections.entity.SheetCollectionEntity;
import de.halbmann.sam.business.documents.boundary.AttachmentRepository;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.documents.controller.DocumentBundleService;
import de.halbmann.sam.business.documents.controller.DocumentStore;
import de.halbmann.sam.business.documents.controller.DownloadNames;
import de.halbmann.sam.business.documents.controller.MergedPdfEntry;
import de.halbmann.sam.business.documents.controller.StreamWriter;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.shares.controller.ShareService;
import de.halbmann.sam.business.shares.entity.ShareEntity;
import de.halbmann.sam.business.sheets.boundary.InstrumentationRepository;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import jakarta.annotation.security.PermitAll;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.ForbiddenException;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.StreamingOutput;
import java.io.InputStream;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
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
    AttachmentLinkService attachmentLinkService;

    @Inject
    DocumentBundleService documentBundleService;

    @Inject
    CollectionTocService collectionTocService;

    @Inject
    SheetCollectionRepository sheetCollectionRepository;

    @Inject
    InstrumentationRepository instrumentationRepository;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    DownloadNames downloadNames;

    @Inject
    AttachmentRepository attachmentRepository;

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
            return buildInstrumentationResponse(share.getResourceId());
        } else if (share.getResourceType() == ShareType.SHEET) {
            AttachmentType effectiveType = type != null ? type : AttachmentType.PART;
            shareService.logAccess(share.getId(), "sheet", share.getResourceId());
            return buildSheetAllResponse(share.getResourceId(), effectiveType);
        } else if (share.getResourceType() == ShareType.COLLECTION) {
            AttachmentType effectiveType = type != null ? type : AttachmentType.PART;
            shareService.logAccess(share.getId(), "collection", share.getResourceId());
            return buildCollectionAllResponse(share, effectiveType);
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

        byte[] pdf = collectionTocService.generateToc(share.getResourceId().toString(), true);
        return Response.ok(pdf)
                .type("application/pdf")
                .header("Content-Disposition", "attachment; filename*=utf-8''collection-toc.pdf")
                .header("Cache-Control", "no-store")
                .build();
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
        return buildInstrumentationResponse(instrumentationId);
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
        String name = attachmentRepository
                .findByIdOptional(attachmentId)
                .map(a -> downloadNames.forAttachment(a, locale()))
                .orElse(dl.filename());
        String encodedFilename = URLEncoder.encode(name, StandardCharsets.UTF_8).replace("+", "%20");
        final StreamingOutput streamingOutput = output -> {
            try (InputStream in = dl.stream()) {
                in.transferTo(output);
            }
        };
        return Response.ok(streamingOutput)
                .type(dl.mimeType())
                .header("Content-Length", dl.size())
                .header("Content-Disposition", "attachment; filename*=utf-8''" + encodedFilename)
                .header("Cache-Control", "no-store")
                .build();
    }

    private Response buildSheetAllResponse(UUID sheetId, AttachmentType type) {
        List<AttachmentEntity> attachments =
                attachmentLinkService.loadAttachmentEntitiesBySheetInstrumentations(sheetId.toString(), type);
        if (attachments.isEmpty()) {
            return Response.noContent().build();
        }
        SheetMusicEntity sheet = sheetRepository.findById(sheetId);
        String title = sheet != null ? sheet.getTitle() : "sheet";
        String encodedFilename =
                URLEncoder.encode(title + ".zip", StandardCharsets.UTF_8).replace("+", "%20");
        StreamWriter zip = documentBundleService.buildZipForSheetInstrumentations(sheetId.toString(), type, locale());
        return Response.ok((StreamingOutput) zip::write)
                .type("application/zip")
                .header("Content-Disposition", "attachment; filename*=utf-8''" + encodedFilename)
                .header("Cache-Control", "no-store")
                .build();
    }

    private Response buildCollectionAllResponse(ShareEntity share, AttachmentType type) {
        UUID collectionId = share.getResourceId();
        StreamWriter zip = documentBundleService.buildZipForCollectionInstrumentations(
                collectionId.toString(), type, instr -> ShareService.covers(share, instr), locale());
        if (zip == null) {
            return Response.noContent().build();
        }
        SheetCollectionEntity collection = sheetCollectionRepository.findById(collectionId);
        String name = collection != null ? collection.getName() : "collection";
        String encodedFilename =
                URLEncoder.encode(name + ".zip", StandardCharsets.UTF_8).replace("+", "%20");
        return Response.ok((StreamingOutput) zip::write)
                .type("application/zip")
                .header("Content-Disposition", "attachment; filename*=utf-8''" + encodedFilename)
                .header("Cache-Control", "no-store")
                .build();
    }

    private Response buildInstrumentationResponse(UUID instrumentationId) {
        List<MergedPdfEntry> entries =
                documentBundleService.buildMergeEntriesForInstrumentation(instrumentationId.toString(), null);
        if (entries.isEmpty()) {
            return Response.noContent().build();
        }

        if (entries.size() == 1) {
            AttachmentEntity only = entries.get(0).attachment();
            DocumentDownload dl = documentStore.loadAttachment(only.getId().toString());
            if (dl == null) {
                return Response.noContent().build();
            }
            String encodedFilename = URLEncoder.encode(
                            downloadNames.forAttachment(only, locale()), StandardCharsets.UTF_8)
                    .replace("+", "%20");
            final StreamingOutput streamingOutput = output -> {
                try (InputStream in = dl.stream()) {
                    in.transferTo(output);
                }
            };
            return Response.ok(streamingOutput)
                    .type(dl.mimeType())
                    .header("Content-Length", dl.size())
                    .header("Content-Disposition", "attachment; filename*=utf-8''" + encodedFilename)
                    .header("Cache-Control", "no-store")
                    .build();
        }

        List<AttachmentEntity> attachments =
                entries.stream().map(MergedPdfEntry::attachment).toList();
        InstrumentationEntity instr = instrumentationRepository.findById(instrumentationId);
        String baseName = instr != null && instr.getSheet() != null
                ? downloadNames.forBundle(instr.getSheet(), instr, null, locale())
                : "instrumentation";
        StreamWriter zip = documentBundleService.buildZip(attachments, locale());
        String encodedFilename =
                URLEncoder.encode(baseName + ".zip", StandardCharsets.UTF_8).replace("+", "%20");
        return Response.ok((StreamingOutput) zip::write)
                .type("application/zip")
                .header("Content-Disposition", "attachment; filename*=utf-8''" + encodedFilename)
                .header("Cache-Control", "no-store")
                .build();
    }
}
