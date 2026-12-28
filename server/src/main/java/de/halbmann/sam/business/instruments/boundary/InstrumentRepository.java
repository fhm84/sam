package de.halbmann.sam.business.instruments.boundary;

import de.halbmann.sam.api.entity.instruments.InstrumentMatch;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.shared.boundary.EntityRepository;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import de.halbmann.sam.business.shared.boundary.Paging;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.NoResultException;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

@ApplicationScoped
public class InstrumentRepository implements EntityRepository<InstrumentEntity, String> {
    @Override
    public String entityName() {
        return "Instrument";
    }

    private static final Set<String> ALLOWED_SORT_FIELDS = Set.of("id", "name", "displayName", "transposition");

    /**
     * Returns up to {@code limit} instruments whose name, display name or one of whose aliases is
     * similar to {@code name}, ordered by trigram similarity (best match first). The name counts a
     * little more, so an instrument called "Horn" comes before one with the alias "Horn". Only
     * instruments with a similarity score ≥ {@code threshold} are included. Requires the
     * {@code pg_trgm} extension.
     */
    @SuppressWarnings("unchecked")
    public List<InstrumentMatch> findCandidates(String name, double threshold, int limit) {
        List<Object[]> rows = getEntityManager()
                .createNativeQuery("""
                        SELECT i.id, i.name, i.displayname, i.transposition, m.score
                        FROM instruments i
                        CROSS JOIN LATERAL (
                            SELECT greatest(
                                similarity(lower(i.name), lower(:name)),
                                0.95 * similarity(lower(i.displayname), lower(:name)),
                                0.95 * (SELECT max(similarity(lower(a.alias), lower(:name)))
                                        FROM instrument_aliases a WHERE a.instrument_id = i.id)
                            ) AS score
                        ) m
                        WHERE m.score >= :threshold
                        ORDER BY m.score DESC, i.id
                        LIMIT :limit
                        """)
                .setParameter("name", name)
                .setParameter("threshold", threshold)
                .setParameter("limit", limit)
                .getResultList();
        return rows.stream()
                .map(r -> new InstrumentMatch(
                        (String) r[0], (String) r[1], (String) r[2], (String) r[3], ((Number) r[4]).doubleValue()))
                .toList();
    }

    /** The subset of {@code ids} that belong to an existing instrument. */
    public Set<String> findExistingIds(Collection<String> ids) {
        if (ids.isEmpty()) {
            return Set.of();
        }
        return Set.copyOf(getEntityManager()
                .createQuery("SELECT i.id FROM InstrumentEntity i WHERE i.id IN :ids", String.class)
                .setParameter("ids", ids)
                .getResultList());
    }

    public Optional<InstrumentEntity> findByName(String name) {
        try {
            return Optional.ofNullable(
                    find("lower(name) = lower(:name)", Map.of("name", name)).firstResult());
        } catch (NoResultException e) {
            return Optional.empty();
        }
    }

    public PaginatedEntities<InstrumentEntity> findInstrumentEntities(
            final PaginationRequest paginationRequest, final Map<String, Object> parameters) {
        return findPageWhereEqual(
                parameters, Paging.sort(paginationRequest, ALLOWED_SORT_FIELDS, "name"), paginationRequest);
    }
}
