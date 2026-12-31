package de.halbmann.sam.business.ensembles.boundary;

import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.business.ensembles.entity.EnsembleEntity;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import de.halbmann.sam.business.shared.boundary.Paging;
import de.halbmann.sam.business.shared.boundary.UuidRepository;
import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@ApplicationScoped
public class EnsembleRepository implements UuidRepository<EnsembleEntity> {
    @Override
    public String entityName() {
        return "Ensemble";
    }

    private static final Set<String> ALLOWED_SORT_FIELDS = Set.of("name", "description");

    public PaginatedEntities<EnsembleEntity> findEnsembleEntities(
            final PaginationRequest paginationRequest, final Map<String, Object> parameters) {
        return findPageWhereEqual(
                parameters, Paging.sort(paginationRequest, ALLOWED_SORT_FIELDS, "name"), paginationRequest);
    }

    /** The ensembles that use this collection for trying out pieces. */
    public List<EnsembleEntity> findByIds(final Collection<UUID> ids) {
        return ids.isEmpty() ? List.of() : list("id in ?1", ids);
    }

    public List<EnsembleEntity> findByTrialCollection(final UUID collectionId) {
        return list("trialCollectionId", collectionId);
    }

    /** The ensembles that can have coverage, by name. */
    public List<EnsembleEntity> findWithVoices() {
        return list("voices is not empty", Sort.by("name").and("id"));
    }

    public List<UUID> findAllIds() {
        return getEntityManager()
                .createQuery("SELECT e.id FROM EnsembleEntity e ORDER BY e.name, e.id", UUID.class)
                .getResultList();
    }

    /** The ensembles with a voice that can be played on this instrument. */
    public List<UUID> findIdsByInstrument(final String instrumentId) {
        return getEntityManager()
                .createQuery(
                        "SELECT DISTINCT o.voice.ensemble.id FROM VoiceOptionEntity o WHERE o.instrument.id = :instrumentId",
                        UUID.class)
                .setParameter("instrumentId", instrumentId)
                .getResultList();
    }
}
