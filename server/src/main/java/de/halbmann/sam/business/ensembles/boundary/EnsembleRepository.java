package de.halbmann.sam.business.ensembles.boundary;

import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.business.ensembles.entity.EnsembleEntity;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import de.halbmann.sam.business.shared.boundary.Paging;
import de.halbmann.sam.business.shared.boundary.UuidRepository;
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
}
