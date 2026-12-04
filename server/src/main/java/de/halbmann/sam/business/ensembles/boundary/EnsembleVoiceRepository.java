package de.halbmann.sam.business.ensembles.boundary;

import de.halbmann.sam.business.ensembles.entity.EnsembleVoiceEntity;
import de.halbmann.sam.business.shared.boundary.UuidRepository;
import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.List;
import java.util.UUID;

@ApplicationScoped
public class EnsembleVoiceRepository implements UuidRepository<EnsembleVoiceEntity> {
    @Override
    public String entityName() {
        return "EnsembleVoice";
    }

    /** The ensemble's voices, by label. */
    public List<EnsembleVoiceEntity> findByEnsemble(final UUID ensembleId) {
        return find("ensemble.id = ?1", Sort.ascending("label"), ensembleId).list();
    }
}
