package de.halbmann.sam.business.ensembles.controller;

import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.ensembles.Ensemble;
import de.halbmann.sam.api.entity.ensembles.EnsembleFilterRequest;
import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.ensembles.boundary.EnsembleRepository;
import de.halbmann.sam.business.ensembles.entity.EnsembleEntity;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import de.halbmann.sam.business.shared.exception.ValidationException;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

@ApplicationScoped
@Transactional
public class EnsembleService {

    @Inject
    SheetCollectionService collectionService;

    @Inject
    EnsembleRepository ensembleRepository;

    @Inject
    EnsembleMapper ensembleMapper;

    public PaginatedResponse<Ensemble> findEnsembles(final EnsembleFilterRequest filterRequest) {
        if (filterRequest.getName() != null && !filterRequest.getName().isEmpty()) {
            final Map<String, Object> parameters = new HashMap<>();
            parameters.put("name", filterRequest.getName());
            return findEnsembles(filterRequest, parameters);
        } else {
            return findEnsembles(filterRequest, Map.of());
        }
    }

    private PaginatedResponse<Ensemble> findEnsembles(
            final PaginationRequest paginationRequest, final Map<String, Object> parameters) {
        PaginatedEntities<EnsembleEntity> result =
                ensembleRepository.findEnsembleEntities(paginationRequest, parameters);

        return PaginatedResponse.of(
                result.data().stream().map(ensembleMapper::toDto).toList(),
                paginationRequest.getPage(),
                result.totalCount());
    }

    public Ensemble getEnsemble(final String ensembleId) {
        EnsembleEntity entity = ensembleRepository.require(ensembleId);
        return ensembleMapper.toDto(entity);
    }

    public Ensemble addEnsemble(final CreateEnsemble ensemble) {
        EnsembleEntity entity = ensembleMapper.fromDto(ensemble);
        ensembleRepository.persistAndFlush(entity);
        return ensembleMapper.toDto(entity);
    }

    public void updateEnsemble(final String ensembleId, final Ensemble ensemble) {
        final EnsembleEntity entity = ensembleRepository.require(ensembleId);
        ensembleMapper.update(entity, ensemble);
        checkTrialCollection(entity);
    }

    /** The trial collection must be one of the ensemble's own collections, and not archived. */
    private void checkTrialCollection(final EnsembleEntity entity) {
        UUID trial = entity.getTrialCollectionId();
        if (trial != null && !collectionService.mayBeTrialOf(trial, entity.getId())) {
            throw new ValidationException(
                    "The collection for trying out pieces must belong to this ensemble and not be archived");
        }
    }

    public void deleteEnsemble(final String ensembleId) {
        final EnsembleEntity entity = ensembleRepository.require(ensembleId);
        // Its collections stay without the ensemble: released ones can't stay released
        collectionService.withdrawReleases(entity.getId());
        ensembleRepository.delete(entity);
    }
}
