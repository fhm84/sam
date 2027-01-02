package de.halbmann.sam.api.impl;

import de.halbmann.sam.api.boundary.CollectionItemsResource;
import de.halbmann.sam.api.boundary.SheetCollectionsResource;
import de.halbmann.sam.api.entity.assistant.SetlistSuggestions;
import de.halbmann.sam.api.entity.assistant.SuggestSetlistItemsRequest;
import de.halbmann.sam.api.entity.collections.CollectionInstrument;
import de.halbmann.sam.api.entity.collections.CopyCollection;
import de.halbmann.sam.api.entity.collections.PartsFormat;
import de.halbmann.sam.api.entity.collections.RunningOrder;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.collections.SheetCollectionFilterRequest;
import de.halbmann.sam.api.entity.eventlog.EventType;
import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.sheets.ExportFormat;
import de.halbmann.sam.assistant.controller.SetlistAssistantService;
import de.halbmann.sam.assistant.controller.TokenUsages;
import de.halbmann.sam.business.collections.controller.CollectionExportService;
import de.halbmann.sam.business.collections.controller.CollectionTocService;
import de.halbmann.sam.business.collections.controller.GemaSetlistService;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.downloads.controller.DownloadNames;
import de.halbmann.sam.business.downloads.controller.MyCollectionPartsService;
import de.halbmann.sam.business.downloads.exporter.PartsExporters;
import de.halbmann.sam.business.eventlog.controller.EventLogService;
import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.shared.exception.ValidationException;
import de.halbmann.sam.security.Roles;
import io.quarkus.security.Authenticated;
import jakarta.annotation.security.RolesAllowed;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.container.ResourceContext;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.Response;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Authenticated
@RequestScoped
public class SheetCollectionsResourceImpl implements SheetCollectionsResource {

    @Context
    ResourceContext resourceContext;

    @Inject
    SheetCollectionService service;

    @Inject
    CollectionTocService tocService;

    @Inject
    GemaSetlistService gemaSetlistService;

    @Inject
    CollectionExportService collectionExportService;

    @Inject
    EventLogService eventLogService;

    @Inject
    SetlistAssistantService setlistAssistantService;

    @Inject
    MyCollectionPartsService myCollectionPartsService;

    @Inject
    PartsExporters partsExporters;

    @Context
    HttpHeaders headers;

    @Override
    public PaginatedResponse<SheetCollection> findSheetCollections(final SheetCollectionFilterRequest filterRequest) {
        return service.findCollections(filterRequest);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public SheetCollection add(final SheetCollection sheetCollection) {
        service.requireMayStore(sheetCollection, null);
        return service.add(sheetCollection);
    }

    @Override
    public SheetCollection load(final String collectionId) {
        service.requireVisible(collectionId);
        return service.load(collectionId);
    }

    @Override
    public RunningOrder runningOrder(final String collectionId) {
        service.requireVisible(collectionId);
        return service.runningOrder(collectionId);
    }

    /** For share links limited to instruments: as {@code SharesResourceImpl}, those who may share. */
    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public List<CollectionInstrument> instruments(final String collectionId) {
        service.requireVisible(collectionId);
        return service.instruments(collectionId);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public void update(final String collectionId, final SheetCollection sheetCollection) {
        service.requireWritable(collectionId);
        service.requireMayStore(sheetCollection, collectionId);
        service.update(collectionId, sheetCollection);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public void delete(final String collectionId) {
        service.requireWritable(collectionId);
        service.delete(collectionId);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public SheetCollection copy(final String collectionId, final CopyCollection copy) {
        service.requireWritable(collectionId);
        return service.copy(collectionId, copy);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public void archive(final String collectionId) {
        service.requireWritable(collectionId);
        service.archive(collectionId);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public void unarchive(final String collectionId) {
        service.requireWritable(collectionId);
        service.unarchive(collectionId);
    }

    @Override
    public Response generateToc(final String collectionId, final boolean includeTextItems) {
        service.requireVisible(collectionId);
        byte[] pdf = tocService.generateToc(collectionId, includeTextItems);
        String filename = "toc-" + collectionId + ".pdf";
        ExportResult result = new ExportResult(out -> out.write(pdf), filename, "application/pdf");
        eventLogService.log(
                EventType.COLLECTION_TOC_GENERATED,
                "collection",
                UUID.fromString(collectionId),
                Map.of("filename", filename));
        return Downloads.attachment(result);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public Response generateGemaSetlist(final String collectionId) {
        service.requireVisible(collectionId);
        ExportResult result = gemaSetlistService.generateGemaSetlist(collectionId);
        eventLogService.log(
                EventType.GEMA_SETLIST_GENERATED,
                "collection",
                UUID.fromString(collectionId),
                Map.of("filename", result.filename()));
        return Downloads.attachment(result);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public Response generateGemaSetlists(final String from, final String to, final String ensembleId) {
        Optional<ExportResult> result = gemaSetlistService.generateGemaSetlists(from, to, ensembleId);
        if (result.isEmpty()) {
            return Response.noContent().build();
        }
        eventLogService.log(
                EventType.GEMA_SETLIST_GENERATED,
                "collection",
                null,
                Map.of("filename", result.get().filename()));
        return Downloads.attachment(result.get());
    }

    @Override
    public Response export(
            final String collectionId,
            final ExportFormat format,
            final boolean includeTextItems,
            final boolean includeTextAttachments) {
        service.requireVisible(collectionId);
        ExportResult result =
                collectionExportService.export(collectionId, format, includeTextItems, includeTextAttachments);
        eventLogService.log(
                EventType.COLLECTION_EXPORT,
                "collection",
                UUID.fromString(collectionId),
                Map.of("format", format.name(), "filename", result.filename()));
        return Downloads.attachment(result);
    }

    @Override
    public Response downloadMyParts(
            final String collectionId, final boolean allOwnParts, final boolean standIn, final String format) {
        service.requireVisible(collectionId);
        Optional<MyCollectionPartsService.PartsDownload> download = myCollectionPartsService.download(
                collectionId, allOwnParts, standIn, format, DownloadNames.locale(headers.getAcceptableLanguages()));
        if (download.isEmpty()) {
            return Response.noContent().build();
        }
        eventLogService.log(
                EventType.DOCUMENT_BATCH_DOWNLOAD,
                "collection",
                UUID.fromString(collectionId),
                Map.of("format", format, "myParts", true, "allOwnParts", allOwnParts, "standIn", standIn));
        return Response.fromResponse(Downloads.attachment(download.get().result()))
                .header("Parts-Format", download.get().format())
                .build();
    }

    @Override
    public List<PartsFormat> partsFormats() {
        return partsExporters.formats();
    }

    @Override
    public CollectionItemsResource items(final String collectionId) {
        return resourceContext.getResource(CollectionItemsResourceImpl.class);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public SetlistSuggestions suggestItems(final String collectionId, final SuggestSetlistItemsRequest request) {
        service.requireWritable(collectionId);
        SheetCollection collection = service.load(collectionId);
        if (collection.getEnsembleId() == null) {
            throw new ValidationException(
                    "This collection has no ensemble set; assign one before using the assistant.");
        }
        // requireWritable limited conductors to collections of ensembles they conduct; the
        // assistant's tools take the ensemble from the collection, never from the model (ADR-0008)

        SetlistAssistantService.SuggestionOutcome outcome =
                setlistAssistantService.suggestItems(collectionId, collection.getEnsembleId(), request.getGoal());

        eventLogService.log(
                EventType.SETLIST_AI_SUGGESTION_GENERATED,
                "collection",
                UUID.fromString(collectionId),
                Map.of(
                        "suggestionCount",
                        outcome.suggestions().getItems().size(),
                        "inputTokens",
                        TokenUsages.inputTokens(outcome.tokenUsage()),
                        "outputTokens",
                        TokenUsages.outputTokens(outcome.tokenUsage())));

        return outcome.suggestions();
    }
}
