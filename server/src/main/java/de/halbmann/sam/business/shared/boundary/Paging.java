package de.halbmann.sam.business.shared.boundary;

import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.api.entity.shared.SortOrder;
import de.halbmann.sam.core.controller.SortFieldValidator;
import de.halbmann.sam.core.entity.PaginatedEntities;
import io.quarkus.hibernate.orm.panache.PanacheQuery;
import io.quarkus.panache.common.Sort;
import java.util.Set;

/** Sorting and paging as every list endpoint does it. */
public final class Paging {

    private Paging() {}

    /**
     * The requested sort (each field checked against {@code allowed}), else {@code defaultField}
     * ascending; then {@code id} in the same direction. Without that unique tiebreaker, LIMIT/OFFSET
     * paging repeats or skips rows whose sort values are equal (two persons of the same name).
     */
    public static Sort sort(final PaginationRequest request, final Set<String> allowed, final String defaultField) {
        if (request.getSortBy() == null) {
            return Sort.ascending(defaultField).and("id", Sort.Direction.Ascending);
        }
        SortFieldValidator.validate(request.getSortBy(), allowed);
        final Sort.Direction direction =
                request.getSortOrder() == SortOrder.DESC ? Sort.Direction.Descending : Sort.Direction.Ascending;
        Sort sort = Sort.by(request.getSortBy()[0], direction);
        for (int i = 1; i < request.getSortBy().length; i++) {
            sort = sort.and(request.getSortBy()[i], direction);
        }
        return sort.and("id", direction);
    }

    /** The requested page of {@code query} and the number of all its rows. */
    public static <E> PaginatedEntities<E> page(final PanacheQuery<E> query, final PaginationRequest request) {
        return new PaginatedEntities<>(
                query.page(request.getPage(), request.getSize()).list(), query.count());
    }
}
