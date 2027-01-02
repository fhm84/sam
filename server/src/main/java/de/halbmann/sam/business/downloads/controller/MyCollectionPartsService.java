package de.halbmann.sam.business.downloads.controller;

import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository;
import de.halbmann.sam.business.collections.entity.SheetCollectionEntity;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.downloads.exporter.PartsExport;
import de.halbmann.sam.business.downloads.exporter.PartsExporter;
import de.halbmann.sam.business.downloads.exporter.PartsExporters;
import de.halbmann.sam.business.downloads.exporter.ZipPartsExporter;
import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.sheets.boundary.SheetReader;
import de.halbmann.sam.business.sheets.controller.PreferredParts;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.sam.security.AccessContext;
import de.halbmann.sam.security.SheetAccessPolicy;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.stream.Collectors;

/**
 * "Download my parts" for a collection (access model task 16): the files of the caller's own
 * instruments' parts across the collection's pieces, in setlist order, in one of the formats
 * (ADR-0022). Of several parts for an instrument it has those the caller's seat prefers; optionally
 * all of them, and the parts that can stand in. Only what the caller reads: a substitute gets no full
 * score filed under their part, and nobody the files of a piece whose sheet they don't read (a
 * private draft can hold unreleased sheets).
 */
@ApplicationScoped
@Transactional
public class MyCollectionPartsService {

    @Inject
    AccessContext access;

    @Inject
    SheetAccessPolicy sheetAccessPolicy;

    @Inject
    SheetCollectionRepository collectionRepository;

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
     *
     * @param allOwnParts also the parts for the caller's own instruments that their seat doesn't prefer
     * @param standIn     also the parts that can stand in for the caller's own
     */
    public Optional<PartsDownload> download(
            final String collectionId,
            final boolean allOwnParts,
            final boolean standIn,
            final String format,
            final Locale locale) {
        PartsExporter exporter = exporters.require(format);
        Set<String> ownInstrumentIds = access.ownInstrumentIds();
        Set<String> standInInstrumentIds = standIn ? access.standInInstrumentIds() : Set.of();
        if (ownInstrumentIds.isEmpty() && standInInstrumentIds.isEmpty()) {
            return Optional.empty();
        }
        SheetReader reader = sheetAccessPolicy.reader();
        Map<UUID, Boolean> readableSheets = new HashMap<>();
        Predicate<SheetMusicEntity> readable =
                sheet -> readableSheets.computeIfAbsent(sheet.getId(), sheetService::mayRead);
        Predicate<InstrumentationEntity> own =
                part -> ownInstrumentIds.contains(part.instrumentId()) && reader.readsPart(part);
        Predicate<InstrumentationEntity> chosen = allOwnParts ? own : preferred(own, collectionId);
        Predicate<InstrumentationEntity> included = part -> readable.test(part.getSheet())
                && (chosen.test(part)
                        || (standInInstrumentIds.contains(part.instrumentId()) && reader.readsPart(part)));
        Predicate<AttachmentEntity> document = attachment -> reader.readsPartDocument(attachment.getType());

        return documentBundleService
                .collectionParts(collectionId, readable, included, document, locale)
                .filter(parts -> !parts.files().isEmpty())
                .map(parts -> parts.withBaseName(parts.baseName() + " – "
                        + (Locale.GERMAN.getLanguage().equals(locale.getLanguage()) ? "Meine Stimmen" : "My parts")))
                .flatMap(parts -> export(exporter, parts, locale).or(() -> export(zipPartsExporter, parts, locale)));
    }

    /** Those of the caller's own parts that their seat prefers in the collection's ensemble. */
    private Predicate<InstrumentationEntity> preferred(
            final Predicate<InstrumentationEntity> own, final String collectionId) {
        List<PreferredParts.Preference> preferences = access.partPreferences(collectionRepository
                .findByIdOptional(UUID.fromString(collectionId))
                .map(SheetCollectionEntity::getEnsembleId)
                .orElse(null));
        Map<UUID, Set<UUID>> chosenBySheet = new HashMap<>();
        return part -> own.test(part)
                && chosenBySheet
                        .computeIfAbsent(
                                part.getSheet().getId(),
                                id -> PreferredParts.choose(
                                                part.getSheet().getInstrumentations().stream()
                                                        .filter(own)
                                                        .toList(),
                                                preferences)
                                        .stream()
                                        .map(InstrumentationEntity::getId)
                                        .collect(Collectors.toUnmodifiableSet()))
                        .contains(part.getId());
    }

    private static Optional<PartsDownload> export(
            final PartsExporter exporter, final PartsExport parts, final Locale locale) {
        return exporter.export(parts, locale).map(result -> new PartsDownload(exporter.id(), result));
    }
}
