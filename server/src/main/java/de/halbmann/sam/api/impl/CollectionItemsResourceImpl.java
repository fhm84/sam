package de.halbmann.sam.api.impl;

import de.halbmann.sam.api.boundary.CollectionItemsResource;
import de.halbmann.sam.api.entity.assistant.DraftTextResult;
import de.halbmann.sam.api.entity.collections.AddSheetsRequest;
import de.halbmann.sam.api.entity.collections.AddSheetsResult;
import de.halbmann.sam.api.entity.collections.CollectionItem;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.documents.Attachment;
import de.halbmann.sam.api.entity.documents.FileUploadRequest;
import de.halbmann.sam.api.entity.eventlog.EventType;
import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.assistant.controller.ProgrammeTextDraftService;
import de.halbmann.sam.assistant.controller.TokenUsages;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.eventlog.controller.EventLogService;
import de.halbmann.sam.security.Roles;
import io.quarkus.security.Authenticated;
import jakarta.annotation.security.RolesAllowed;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.InternalServerErrorException;
import jakarta.ws.rs.PathParam;
import java.io.IOException;
import java.nio.file.Files;
import java.security.NoSuchAlgorithmException;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Authenticated
@RequestScoped
public class CollectionItemsResourceImpl implements CollectionItemsResource {

    @PathParam("collectionId")
    String collectionId;

    @Inject
    SheetCollectionService service;

    @Inject
    ProgrammeTextDraftService programmeTextDraftService;

    @Inject
    EventLogService eventLogService;

    @Override
    public PaginatedResponse<CollectionItem> listAll(
            final PaginationRequest paginationRequest, final boolean myPartsOnly) {
        service.requireVisible(collectionId);
        return service.listItems(collectionId, paginationRequest, myPartsOnly);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public void addItem(final CreateCollectionItem createCollectionItem) {
        service.requireWritable(collectionId);
        service.addItem(collectionId, createCollectionItem);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public AddSheetsResult addSheets(final AddSheetsRequest request) {
        service.requireWritable(collectionId);
        return service.addSheets(collectionId, request.getSheetIds());
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public void updateItem(final String itemId, final CollectionItem collectionItem) {
        service.requireWritable(collectionId);
        service.updateItem(collectionId, itemId, collectionItem);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public void removeItem(final String itemId) {
        service.requireWritable(collectionId);
        service.removeItem(collectionId, itemId);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public Attachment uploadAttachment(final String itemId, final FileUploadRequest request) {
        service.requireWritable(collectionId);
        try {
            return service.attachDocument(
                    collectionId,
                    itemId,
                    request.getFile().fileName(),
                    Files.newInputStream(request.getFile().uploadedFile()));
        } catch (IOException | NoSuchAlgorithmException e) {
            throw new InternalServerErrorException("Attachment upload failed", e);
        }
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public void removeAttachment(final String itemId) {
        service.requireWritable(collectionId);
        service.removeAttachment(collectionId, itemId);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public void reorderItems(final List<String> orderedIds) {
        service.requireWritable(collectionId);
        service.reorderItems(collectionId, orderedIds);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public DraftTextResult draftText(final String itemId, final String language) {
        service.requireWritable(collectionId);
        ProgrammeTextDraftService.DraftOutcome outcome =
                programmeTextDraftService.draft(collectionId, itemId, language);

        eventLogService.log(
                EventType.SETLIST_AI_TEXT_DRAFTED,
                "collectionItem",
                UUID.fromString(itemId),
                Map.of(
                        "inputTokens",
                        TokenUsages.inputTokens(outcome.tokenUsage()),
                        "outputTokens",
                        TokenUsages.outputTokens(outcome.tokenUsage())));

        DraftTextResult result = new DraftTextResult();
        result.setDraftText(outcome.draftText());
        return result;
    }
}
