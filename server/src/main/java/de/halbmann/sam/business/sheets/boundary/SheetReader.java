package de.halbmann.sam.business.sheets.boundary;

import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import java.time.LocalDate;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Which sheets a caller may read (ADR-0021): the whole archive, or the sheets in a collection
 * released to one of their ensembles ({@code WHOLE_ENSEMBLE} visibility, the collection's ensemble
 * among {@code ensembleIds}) whose visibility window, if it has one, includes {@code today}.
 *
 * @param ensembleIds the ensembles of the caller's active seats; ignored for the whole archive
 * @param today the day the visibility windows are checked against; ignored for the whole archive
 */
public record SheetReader(boolean wholeArchive, Set<UUID> ensembleIds, LocalDate today) {

    public static final SheetReader WHOLE_ARCHIVE = new SheetReader(true, Set.of(), null);

    public SheetReader {
        ensembleIds = Set.copyOf(ensembleIds);
    }

    /** Released music only, for the given ensembles, as of {@code today}. */
    public static SheetReader releasedTo(final Set<UUID> ensembleIds, final LocalDate today) {
        return new SheetReader(false, ensembleIds, today);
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
}
