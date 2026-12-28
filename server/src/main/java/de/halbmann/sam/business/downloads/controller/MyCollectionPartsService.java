package de.halbmann.sam.business.downloads.controller;

import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.downloads.exporter.PartsExport;
import de.halbmann.sam.business.downloads.exporter.PartsExporter;
import de.halbmann.sam.business.downloads.exporter.PartsExporters;
import de.halbmann.sam.business.downloads.exporter.ZipPartsExporter;
import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.sheets.boundary.SheetReader;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.sam.security.AccessContext;
import de.halbmann.sam.security.SheetAccessPolicy;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;

/**
 * "Download my parts" for a collection (access model task 16): the files of the caller's own
 * instruments' parts across the collection's pieces, in setlist order, optionally with the parts
 * that can stand in for theirs, in one of the formats (ADR-0022). Only what the caller reads: a
 * substitute gets no full score filed under their part, and nobody the files of a piece whose
 * sheet they don't read (a private draft can hold unreleased sheets).
 */
@ApplicationScoped
@Transactional
public class MyCollectionPartsService {

    @Inject
    AccessContext access;

    @Inject
    SheetAccessPolicy sheetAccessPolicy;

    @Inject
    DocumentBundleService documentBundleService;

    @Inject
    PartsExporters exporters;

    @Inject
    ZipPartsExporter zipPartsExporter;

    @Inject
    SheetService sheetService;

    /** The download and the id of its format: the one asked for, or {@code ZIP} when the parts don't fit it. */
    public record PartsDownload(String format, ExportResult result) {}

    /**
     * The download in a format of {@link PartsExporters}, or empty when none of the caller's parts in
     * the collection has a file. When the parts don't fit the format, it is the ZIP, so no part goes
     * missing. The caller checks that they may see the collection.
     */
    public Optional<PartsDownload> download(
            final String collectionId, final boolean standIn, final String format, final Locale locale) {
        PartsExporter exporter = exporters.require(format);
        Set<String> instrumentIds = new HashSet<>(access.ownInstrumentIds());
        if (standIn) {
            instrumentIds.addAll(access.standInInstrumentIds());
        }
        if (instrumentIds.isEmpty()) {
            return Optional.empty();
        }
        SheetReader reader = sheetAccessPolicy.reader();
        Map<UUID, Boolean> readableSheets = new HashMap<>();
        Predicate<SheetMusicEntity> readable =
                sheet -> readableSheets.computeIfAbsent(sheet.getId(), sheetService::mayRead);
        Predicate<InstrumentationEntity> included = part ->
                instrumentIds.contains(part.instrumentId()) && reader.readsPart(part) && readable.test(part.getSheet());
        Predicate<AttachmentEntity> document = attachment -> reader.readsPartDocument(attachment.getType());

        return documentBundleService
                .collectionParts(collectionId, readable, included, document, locale)
                .filter(parts -> !parts.files().isEmpty())
                .map(parts -> parts.withBaseName(parts.baseName() + " – "
                        + (Locale.GERMAN.getLanguage().equals(locale.getLanguage()) ? "Meine Stimmen" : "My parts")))
                .flatMap(parts -> export(exporter, parts, locale).or(() -> export(zipPartsExporter, parts, locale)));
    }

    private static Optional<PartsDownload> export(
            final PartsExporter exporter, final PartsExport parts, final Locale locale) {
        return exporter.export(parts, locale).map(result -> new PartsDownload(exporter.id(), result));
    }
}
