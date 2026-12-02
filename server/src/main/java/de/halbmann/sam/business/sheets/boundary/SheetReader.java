package de.halbmann.sam.business.sheets.boundary;

import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.api.entity.sheets.Instrumentation;
import de.halbmann.sam.api.entity.sheets.SheetMusic;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import java.time.LocalDate;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Which sheets a caller may read (ADR-0021): the whole archive, or the sheets in a collection
 * released to one of their ensembles ({@code WHOLE_ENSEMBLE} visibility, the collection's ensemble
 * among {@code ensembleIds}) whose visibility window, if it has one, includes {@code today}.
 *
 * <p>Of a readable sheet, members read every part. Substitutes and guests ({@code SUBSTITUTE} /
 * {@code GUEST} seats only) read {@code partInstruments}' parts and the sheet's documents except
 * the full score, which would show every other part.
 *
 * @param ensembleIds the ensembles of the caller's active seats; ignored for the whole archive
 * @param today the day the visibility windows are checked against; ignored for the whole archive
 * @param partInstruments the instruments whose parts the caller reads; {@code null} for every part
 */
public record SheetReader(boolean wholeArchive, Set<UUID> ensembleIds, LocalDate today, Set<String> partInstruments) {

    public static final SheetReader WHOLE_ARCHIVE = new SheetReader(true, Set.of(), null, null);

    public SheetReader {
        ensembleIds = Set.copyOf(ensembleIds);
        partInstruments = partInstruments == null ? null : Set.copyOf(partInstruments);
    }

    /** Released music only, for the given ensembles, as of {@code today}: every part of it. */
    public static SheetReader releasedTo(final Set<UUID> ensembleIds, final LocalDate today) {
        return new SheetReader(false, ensembleIds, today, null);
    }

    /** Released music only, and of it only the parts for {@code partInstruments} (substitutes, guests). */
    public static SheetReader releasedTo(
            final Set<UUID> ensembleIds, final LocalDate today, final Set<String> partInstruments) {
        return new SheetReader(false, ensembleIds, today, partInstruments);
    }

    /** Whether the caller reads every part of a readable sheet. */
    public boolean readsAllParts() {
        return partInstruments == null;
    }

    /** Whether the caller reads parts for this instrument (of a sheet they may read). */
    public boolean readsPartFor(final String instrumentId) {
        return partInstruments == null || (instrumentId != null && partInstruments.contains(instrumentId));
    }

    public boolean readsPart(final InstrumentationEntity part) {
        return readsPartFor(part.getInstrument() != null ? part.getInstrument().getId() : null);
    }

    /** Whether the caller reads a document of this type attached to the sheet itself, not to a part. */
    public boolean readsSheetDocument(final AttachmentType type) {
        return partInstruments == null || type != AttachmentType.FULL_SCORE;
    }

    /** Leaves out of the sheet the parts and documents the caller doesn't read. */
    public void limit(final SheetMusic sheet) {
        if (readsAllParts()) {
            return;
        }
        if (sheet.getInstrumentations() != null) {
            sheet.getInstrumentations().removeIf(part -> !readsPartFor(instrumentId(part)));
        }
        if (sheet.getAttachments() != null) {
            sheet.getAttachments().removeIf(document -> !readsSheetDocument(document.getType()));
        }
    }

    private static String instrumentId(final Instrumentation part) {
        return part.getInstrument() != null ? part.getInstrument().getId() : null;
    }

    /**
     * JPQL condition limiting a query to the sheets this reader may read, or {@code null} when they
     * read all. {@code path} prefixes the sheet's fields ({@code "s."}, or {@code ""} in Panache
     * queries); the parameters it uses are added to {@code params}.
     */
    public String condition(final String path, final Map<String, Object> params) {
        if (wholeArchive) {
            return null;
        }
        if (ensembleIds.isEmpty()) {
            return "1 = 0";
        }
        params.put("releasedVisibility", CollectionVisibility.WHOLE_ENSEMBLE);
        params.put("releasedTo", ensembleIds);
        params.put("releaseDay", today);
        return path + "id in (select treat(released as SheetCollectionItemEntity).sheet.id"
                + " from SheetCollectionEntity releasing join releasing.items released"
                + " where type(released) = SheetCollectionItemEntity"
                + " and releasing.visibility = :releasedVisibility"
                + " and releasing.ensembleId in :releasedTo"
                + " and (releasing.visibleFrom is null or releasing.visibleFrom <= :releaseDay)"
                + " and (releasing.visibleUntil is null or releasing.visibleUntil >= :releaseDay))";
    }

    /**
     * The same rule as {@link #condition} in native SQL, for the full-text search and other native
     * queries: a condition on {@code sheetIdColumn} (e.g. {@code "s.id"}), or {@code null} when the
     * reader reads all. {@code SheetReaderTest} checks that both forms return the same sheets.
     */
    public String sqlCondition(final String sheetIdColumn, final Map<String, Object> params) {
        if (wholeArchive) {
            return null;
        }
        if (ensembleIds.isEmpty()) {
            return "1 = 0";
        }
        params.put("releasedVisibilityName", CollectionVisibility.WHOLE_ENSEMBLE.name());
        params.put("releasedTo", ensembleIds);
        params.put("releaseDay", today);
        return sheetIdColumn + " in (select released.sheet_id from sheet_collections releasing"
                + " join sheet_collections_items position on position.sheet_collections_id = releasing.id"
                + " join collection_items released on released.id = position.items_id"
                + " where released.item_type = 'SHEET'"
                + " and releasing.visibility = :releasedVisibilityName"
                + " and releasing.ensembleId in (:releasedTo)"
                + " and (releasing.visibleFrom is null or releasing.visibleFrom <= :releaseDay)"
                + " and (releasing.visibleUntil is null or releasing.visibleUntil >= :releaseDay))";
    }
}
