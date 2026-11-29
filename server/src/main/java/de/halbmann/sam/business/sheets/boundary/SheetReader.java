package de.halbmann.sam.business.sheets.boundary;

import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Which sheets a caller may read (ADR-0021): the whole archive, or the sheets in a collection
 * released to one of their ensembles ({@code WHOLE_ENSEMBLE} or unset visibility, the collection's
 * ensemble among {@code ensembleIds}).
 *
 * @param ensembleIds the ensembles of the caller's active seats; ignored for the whole archive
 */
public record SheetReader(boolean wholeArchive, Set<UUID> ensembleIds) {

    public static final SheetReader WHOLE_ARCHIVE = new SheetReader(true, Set.of());

    public SheetReader {
        ensembleIds = Set.copyOf(ensembleIds);
    }

    /** Released music only, for the given ensembles. */
    public static SheetReader releasedTo(final Set<UUID> ensembleIds) {
        return new SheetReader(false, ensembleIds);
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
        return path + "id in (select treat(released as SheetCollectionItemEntity).sheet.id"
                + " from SheetCollectionEntity releasing join releasing.items released"
                + " where type(released) = SheetCollectionItemEntity"
                + " and (releasing.visibility is null or releasing.visibility = :releasedVisibility)"
                + " and releasing.ensembleId in :releasedTo)";
    }
}
