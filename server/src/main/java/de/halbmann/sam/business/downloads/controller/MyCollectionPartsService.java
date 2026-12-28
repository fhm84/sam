package de.halbmann.sam.business.downloads.controller;

import de.halbmann.sam.api.entity.sheets.DownloadFormat;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.shared.controller.StreamWriter;
import de.halbmann.sam.business.sheets.boundary.SheetReader;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.sam.security.AccessContext;
import de.halbmann.sam.security.SheetAccessPolicy;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.time.LocalDate;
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
    PartsContentsService partsContentsService;

    @Inject
    DownloadNames downloadNames;

    @Inject
    SheetService sheetService;

    /**
     * The download, or empty when none of the caller's parts in the collection has a file. A
     * merged PDF only when every file is a PDF and there are at most {@link
     * DocumentBundleService#MAX_BATCH_DOCUMENTS} of them; otherwise the ZIP, as the merged-PDF
     * batch download does, so no part goes missing. The merged PDF starts with a contents page,
     * which also lists the pieces without a file for the caller. The caller checks that they may see
     * the collection.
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
        Predicate<SheetMusicEntity> readable =
                sheet -> readableSheets.computeIfAbsent(sheet.getId(), sheetService::mayRead);
        Predicate<InstrumentationEntity> included = part ->
                instrumentIds.contains(part.instrumentId()) && reader.readsPart(part) && readable.test(part.getSheet());
        Predicate<AttachmentEntity> document = attachment -> reader.readsPartDocument(attachment.getType());

        String baseName = downloadNames.forCollectionBundle(UUID.fromString(collectionId)) + " – "
                + (Locale.GERMAN.getLanguage().equals(locale.getLanguage()) ? "Meine Stimmen" : "My parts");
        if (format == DownloadFormat.MERGED_PDF) {
            Optional<DocumentBundleService.CollectionPartsPdf> parts =
                    documentBundleService.buildCollectionPartsPdf(collectionId, readable, included, document);
            if (parts.isEmpty() || parts.get().entries().isEmpty()) {
                return Optional.empty();
            }
            List<MergedPdfEntry> entries = parts.get().entries();
            PartsContents contents = parts.get().contents();
            boolean allPdfs = entries.stream()
                    .allMatch(entry -> "application/pdf"
                            .equals(entry.attachment().getDocument().getMimeType()));
            if (allPdfs && entries.size() <= DocumentBundleService.MAX_BATCH_DOCUMENTS) {
                LocalDate today = LocalDate.now();
                StreamWriter pdf = documentBundleService.buildMergedPdf(
                        entries,
                        PartsContentsService.Labels.of(locale).contents(),
                        startPages -> partsContentsService.render(contents, startPages, today, locale));
                return Optional.of(new ExportResult(pdf, baseName + ".pdf", "application/pdf"));
            }
        }
        StreamWriter zip =
                documentBundleService.buildZipForCollectionInstrumentations(collectionId, included, document, locale);
        return Optional.ofNullable(zip).map(body -> new ExportResult(body, baseName + ".zip", "application/zip"));
    }
}
