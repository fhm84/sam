package de.halbmann.sam.business.shared.boundary;

import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.core.entity.PaginatedEntities;
import de.halbmann.sam.core.exception.EntityNotFoundException;
import io.quarkus.hibernate.orm.panache.PanacheRepositoryBase;
import io.quarkus.panache.common.Sort;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * A Panache repository with the lookups every service needs: one entity or 404, and a list of IDs
 * (from a ranked or native query) loaded in that order.
 */
public interface EntityRepository<E, I> extends PanacheRepositoryBase<E, I> {

    /** The entity's name in the 404 message ("Ensemble with id '…' not found"). */
    String entityName();

    /** The entity with this ID; {@link EntityNotFoundException} (404) when there is none. */
    default E require(final I id) {
        return findByIdOptional(id).orElseThrow(() -> new EntityNotFoundException(entityName(), id));
    }

    /**
     * A page of the entities whose fields equal the given values; {@code null} values don't filter.
     * Field names come from the services, never from a request.
     */
    default PaginatedEntities<E> findPageWhereEqual(
            final Map<String, Object> equalTo, final Sort sort, final PaginationRequest request) {
        final Map<String, Object> params = new HashMap<>();
        equalTo.forEach((field, value) -> {
            if (value != null) {
                params.put(field, value);
            }
        });
        final String where =
                params.keySet().stream().map(field -> field + " = :" + field).collect(Collectors.joining(" and "));
        return Paging.page(params.isEmpty() ? findAll(sort) : find(where, sort, params), request);
    }

    /** The entities with these IDs in the IDs' order; IDs without an entity are left out. */
    default List<E> findInOrder(final List<I> ids, final Function<E, I> idOf) {
        if (ids.isEmpty()) {
            return List.of();
        }
        final Map<I, E> byId = list("id in ?1", ids).stream().collect(Collectors.toMap(idOf, e -> e));
        return ids.stream().map(byId::get).filter(Objects::nonNull).toList();
    }
}
