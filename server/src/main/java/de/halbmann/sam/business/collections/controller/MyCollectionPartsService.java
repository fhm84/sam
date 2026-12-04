package de.halbmann.sam.business.collections.controller;

import de.halbmann.sam.api.entity.sheets.DownloadFormat;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository;
import de.halbmann.sam.business.collections.entity.SheetCollectionEntity;
import de.halbmann.sam.business.documents.controller.DocumentBundleService;
import de.halbmann.sam.business.documents.controller.MergedPdfEntry;
import de.halbmann.sam.business.documents.controller.StreamWriter;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.sheets.boundary.SheetReader;
import de.halbmann.sam.business.sheets.controller.ExportResult;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.security.AccessContext;
import de.halbmann.sam.security.SheetAccessPolicy;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;

/**
 * "Download my parts" for a collection (access model task 16): the files of the caller's own
 * instruments' parts across the collection's pieces, in setlist order, optionally with the parts
 * that can stand in for theirs, as a ZIP or one merged PDF. Only what the caller reads: a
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
    SheetCollectionRepository collectionRepository;

    @Inject
    SheetService sheetService;

    /**
     * The download, or empty when none of the caller's parts in the collection has a file. A
     * merged PDF only when every file is a PDF and there are at most {@link
     * DocumentBundleService#MAX_BATCH_DOCUMENTS} of them; otherwise the ZIP, as the merged-PDF
     * batch download does, so no part goes missing. The caller checks that they may see the
     * collection.
     */
    public Optional<ExportResult> download(
            final String collectionId, final boolean standIn, final DownloadFormat format, final Locale locale) {
        Set<String> instrumentIds = new HashSet<>(access.ownInstrumentIds());
        if (standIn) {
            instrumentIds.addAll(access.standInInstrumentIds());
        }
        if (instrumentIds.isEmpty()) {
            return Optional.empty();
        }
        SheetReader reader = sheetAccessPolicy.reader();
        Map<UUID, Boolean> readableSheets = new HashMap<>();
        Predicate<InstrumentationEntity> included = part -> part.getInstrument() != null
                && instrumentIds.contains(part.getInstrument().getId())
                && reader.readsPart(part)
                && readableSheets.computeIfAbsent(part.getSheet().getId(), sheetService::mayRead);
        Predicate<AttachmentEntity> document = attachment -> reader.readsPartDocument(attachment.getType());

        String baseName = collectionRepository
                        .findByIdOptional(UUID.fromString(collectionId))
                        .map(SheetCollectionEntity::getName)
                        .orElse("collection")
                + " – " + (Locale.GERMAN.getLanguage().equals(locale.getLanguage()) ? "Meine Stimmen" : "My parts");
        if (format == DownloadFormat.MERGED_PDF) {
            List<MergedPdfEntry> entries = documentBundleService.buildMergeEntriesForCollectionInstrumentations(
                    collectionId, included, document);
            if (entries.isEmpty()) {
                return Optional.empty();
            }
            boolean allPdfs = entries.stream()
                    .allMatch(entry -> "application/pdf"
                            .equals(entry.attachment().getDocument().getMimeType()));
            if (allPdfs && entries.size() <= DocumentBundleService.MAX_BATCH_DOCUMENTS) {
                return Optional.of(new ExportResult(
                        documentBundleService.buildMergedPdf(entries), baseName + ".pdf", "application/pdf"));
            }
        }
        StreamWriter zip =
                documentBundleService.buildZipForCollectionInstrumentations(collectionId, included, document, locale);
        return Optional.ofNullable(zip).map(body -> new ExportResult(body, baseName + ".zip", "application/zip"));
    }
}
