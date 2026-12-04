package de.halbmann.sam.business.collections.boundary;

import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.business.collections.entity.SheetCollectionEntity;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Who reads collections, and so which of them they may see (ADR-0021):
 *
 * <ul>
 *   <li>{@code WHOLE_ENSEMBLE} (released): with released-only reading off, every login;
 *       with it on, the music librarian, everyone who reads the whole archive (conductors,
 *       members with full archive access), and active seats in the collection's ensemble while
 *       {@code today} is within the collection's visibility window (if it has one)
 *   <li>{@code ADMINS_ONLY} (not released): the music librarian, and the conductors of the
 *       collection's ensemble
 *   <li>{@code PRIVATE}: the creator; without a recorded creator (collections from before it was
 *       recorded) also every music librarian
 *   <li>the admin sees all of them
 * </ul>
 *
 * {@link #maySee} and {@link #condition} state the same rule, once in Java and once as JPQL.
 *
 * @param userId OIDC subject of the caller, {@code null} if unknown
 * @param releasedOnly whether released-only reading is on ({@code sam.access.released-only})
 * @param wholeArchive whether the caller reads the whole archive (conductor, full archive access)
 * @param ensembleIds the ensembles of the caller's active seats
 * @param conductorOf the ensembles the caller conducts
 * @param today the day visibility windows are checked against
 */
public record CollectionReader(
        boolean admin,
        boolean librarian,
        String userId,
        boolean releasedOnly,
        boolean wholeArchive,
        Set<UUID> ensembleIds,
        Set<UUID> conductorOf,
        LocalDate today) {

    public CollectionReader {
        ensembleIds = Set.copyOf(ensembleIds);
        conductorOf = Set.copyOf(conductorOf);
    }

    public boolean maySee(final SheetCollectionEntity collection) {
        if (admin) {
            return true;
        }
        UUID ensemble = collection.getEnsembleId();
        CollectionVisibility visibility = collection.getVisibility();
        if (visibility == CollectionVisibility.WHOLE_ENSEMBLE) {
            return !releasedOnly
                    || librarian
                    || wholeArchive
                    || (ensemble != null && ensembleIds.contains(ensemble) && withinWindow(collection));
        }
        if (visibility == CollectionVisibility.ADMINS_ONLY) {
            return librarian || (ensemble != null && conductorOf.contains(ensemble));
        }
        String creator = collection.getCreatedBy();
        return (creator != null && creator.equals(userId)) || (creator == null && librarian);
    }

    private boolean withinWindow(final SheetCollectionEntity collection) {
        LocalDate from = collection.getVisibleFrom();
        LocalDate until = collection.getVisibleUntil();
        return (from == null || !from.isAfter(today)) && (until == null || !until.isBefore(today));
    }

    /**
     * JPQL condition: the collection ({@code path} prefixes its fields, e.g. {@code "sc."} or
     * {@code ""}) is released to one of {@code ensembleIds} and {@code today} is inside its
     * visibility window. The one JPQL form of that rule: {@link #maySee} states it in Java,
     * {@code SheetReader#sqlCondition} in native SQL. Its parameters, named {@code paramPrefix} +
     * {@code Visibility} / {@code Ensembles} / {@code Day}, are added to {@code params}: callers
     * whose conditions end up in one query use different prefixes.
     */
    public static String releasedWithin(
            final String path,
            final Set<UUID> ensembleIds,
            final LocalDate today,
            final Map<String, Object> params,
            final String paramPrefix) {
        String visibility = paramPrefix + "Visibility";
        String ensembles = paramPrefix + "Ensembles";
        String day = paramPrefix + "Day";
        params.put(visibility, CollectionVisibility.WHOLE_ENSEMBLE);
        params.put(ensembles, ensembleIds);
        params.put(day, today);
        return path + "visibility = :" + visibility
                + " and " + path + "ensembleId in :" + ensembles
                + " and (" + path + "visibleFrom is null or " + path + "visibleFrom <= :" + day + ")"
                + " and (" + path + "visibleUntil is null or " + path + "visibleUntil >= :" + day + ")";
    }

    /**
     * JPQL condition limiting a query to the collections this reader may see, or {@code null} when
     * they see all. {@code path} prefixes the fields ({@code "sc."}, or {@code ""} in Panache
     * queries); the parameters it uses are added to {@code params}.
     */
    String condition(final String path, final Map<String, Object> params) {
        if (admin) {
            return null;
        }
        String visibility = path + "visibility";
        String ensemble = path + "ensembleId";
        String createdBy = path + "createdBy";
        List<String> visible = new ArrayList<>();

        if (!releasedOnly || librarian || wholeArchive) {
            params.put("released", CollectionVisibility.WHOLE_ENSEMBLE);
            visible.add(visibility + " = :released");
        } else if (!ensembleIds.isEmpty()) {
            visible.add("(" + releasedWithin(path, ensembleIds, today, params, "reader") + ")");
        }

        if (librarian || !conductorOf.isEmpty()) {
            params.put("notReleased", CollectionVisibility.ADMINS_ONLY);
            if (librarian) {
                visible.add(visibility + " = :notReleased");
            } else {
                params.put("conductedEnsembles", conductorOf);
                visible.add("(" + visibility + " = :notReleased and " + ensemble + " in :conductedEnsembles)");
            }
        }

        if (userId != null || librarian) {
            params.put("draft", CollectionVisibility.PRIVATE);
            if (userId != null) {
                params.put("reader", userId);
                visible.add("(" + visibility + " = :draft and " + createdBy + " = :reader)");
            }
            if (librarian) {
                visible.add("(" + visibility + " = :draft and " + createdBy + " is null)");
            }
        }

        return visible.isEmpty() ? "1 = 0" : "(" + String.join(" or ", visible) + ")";
    }
}
