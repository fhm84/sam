package de.halbmann.sam.api.impl;

import de.halbmann.sam.api.boundary.DocumentsResource;
import de.halbmann.sam.api.boundary.InstrumentationsResource;
import de.halbmann.sam.api.boundary.SheetsResource;
import de.halbmann.sam.api.entity.collections.Performance;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.ensembles.CoverageResult;
import de.halbmann.sam.api.entity.eventlog.EventType;
import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.api.entity.sheets.*;
import de.halbmann.sam.api.entity.sheets.SheetEnrichment;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.downloads.controller.DownloadNames;
import de.halbmann.sam.business.ensembles.controller.CoverageEvaluationService;
import de.halbmann.sam.business.eventlog.controller.EventLogService;
import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.sheets.controller.FavoriteService;
import de.halbmann.sam.business.sheets.controller.SheetExportService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.sam.enrichment.controller.SheetEnrichmentService;
import de.halbmann.sam.security.Roles;
import de.halbmann.sam.security.SheetAccessPolicy;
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
import java.util.Set;
import java.util.UUID;

@Authenticated
@RequestScoped
public class SheetsResourceImpl implements SheetsResource {

    @Context
    ResourceContext resourceContext;

    @Context
    HttpHeaders headers;

    @Inject
    SheetService sheetService;

    @Inject
    FavoriteService favoriteService;

    @Inject
    SheetAccessPolicy sheetAccessPolicy;

    @Inject
    CoverageEvaluationService coverageEvaluationService;

    @Inject
    SheetExportService sheetExportService;

    @Inject
    SheetEnrichmentService sheetEnrichmentService;

    @Inject
    SheetCollectionService sheetCollectionService;

    @Inject
    EventLogService eventLogService;

    @Override
    public PaginatedResponse<SheetMusicSearchResult> findSheets(final SheetFilterRequest filterRequest) {
        return sheetService.findSheets(filterRequest);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public SheetMusic add(final CreateSheetMusic sheetMusic) {
        if (sheetMusic.getCollectionId() != null) {
            sheetCollectionService.requireVisible(sheetMusic.getCollectionId().toString());
        }
        return sheetService.addSheet(sheetMusic);
    }

    @Override
    public SheetMusic load(final String sheetId) {
        sheetService.requireReadable(sheetId);
        return sheetService.getSheetForCaller(sheetId);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public void update(final String sheetId, final SheetMusic sheetMusic) {
        sheetService.updateSheet(sheetId, sheetMusic);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public void delete(final String sheetId) {
        sheetService.deleteSheet(sheetId);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public void addTags(String sheetId, Set<String> newTags) {
        sheetService.addTags(sheetId, newTags);
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public void removeTag(String sheetId, Set<String> tagsToRemove) {
        sheetService.removeTags(sheetId, tagsToRemove);
    }

    /** Favourites are personal (ADR-0021): every login keeps their own, for the sheets they may read. */
    @Override
    public void favorite(String sheetId) {
        sheetService.requireReadable(sheetId);
        favoriteService.add(sheetId);
    }

    @Override
    public void unfavorite(String sheetId) {
        favoriteService.remove(sheetId);
    }

    @Override
    public ExploreShelves getExploreShelves(final String ensembleId) {
        return sheetService.getExploreShelves(ensembleId);
    }

    @Override
    public Response getSurprisePick(final String ensembleId) {
        return sheetService
                .getSurprisePick(ensembleId)
                .map(pick -> Response.ok(pick).build())
                .orElseGet(() -> Response.noContent().build());
    }

    @Override
    public List<TagCount> getTags() {
        return sheetService.getTags();
    }

    @Override
    public List<String> getGenres() {
        return sheetService.getDistinctGenres();
    }

    @Override
    public List<String> getAvailableLetters(String genre) {
        return sheetService.getAvailableLetters(genre);
    }

    @Override
    public InstrumentationsResource instrumentations(final String sheetId) {
        sheetService.requireReadable(sheetId);
        return resourceContext.getResource(InstrumentationsResourceImpl.class);
    }

    @Override
    public DocumentsResource documents(String sheetId) {
        sheetService.requireReadable(sheetId);
        return resourceContext.getResource(DocumentsResourceImpl.class);
    }

    @Override
    public List<CoverageResult> coverage(final String sheetId, final String ensembleId) {
        sheetService.requireReadable(sheetId);
        return sheetAccessPolicy.limitCoverage(coverageEvaluationService.evaluate(sheetId, ensembleId));
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public SheetEnrichment enrich(final String sheetId) {
        // Suggested notes in the app's language, sent as Accept-Language as for download names
        return sheetEnrichmentService.enrich(
                sheetId, DownloadNames.locale(headers != null ? headers.getAcceptableLanguages() : null));
    }

    @Override
    public PaginatedResponse<SheetCollection> getCollections(
            final String sheetId, final PaginationRequest paginationRequest) {
        sheetService.requireReadable(sheetId);
        return sheetCollectionService.findCollectionsForSheet(sheetId, paginationRequest);
    }

    @Override
    public List<Performance> performances(final String sheetId) {
        sheetService.requireReadable(sheetId);
        return sheetCollectionService.findPerformances(sheetId);
    }

    @Override
    public Response bulkExport(final SheetsExportRequest request) {
        final ExportFormat format = request.getFormat() == null ? ExportFormat.ZIP : request.getFormat();
        final Optional<ExportResult> result = sheetExportService.exportSheets(request.getSheetIds(), format);
        if (result.isEmpty()) {
            return Response.noContent().build();
        }
        eventLogService.log(
                EventType.SHEET_EXPORT,
                "sheet",
                null,
                Map.of(
                        "format",
                        format.name(),
                        "filename",
                        result.get().filename(),
                        "requested",
                        request.getSheetIds().size()));
        return Downloads.attachment(result.get());
    }

    @Override
    public Response export(final String sheetId, final ExportFormat format) {
        sheetService.requireReadable(sheetId);
        ExportResult result = sheetExportService.exportSheet(sheetId, format);
        eventLogService.log(
                EventType.SHEET_EXPORT,
                "sheet",
                UUID.fromString(sheetId),
                Map.of("format", format.name(), "filename", result.filename()));
        return Downloads.attachment(result);
    }
}
