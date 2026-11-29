package de.halbmann.sam.business.ensembles.boundary;

import de.halbmann.sam.business.ensembles.entity.EnsembleVoiceEntity;
import io.quarkus.hibernate.orm.panache.PanacheRepositoryBase;
import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.List;
import java.util.UUID;

@ApplicationScoped
public class EnsembleVoiceRepository implements PanacheRepositoryBase<EnsembleVoiceEntity, UUID> {

    /** The ensemble's voices, by label. */
    public List<EnsembleVoiceEntity> findByEnsemble(final UUID ensembleId) {
        return find("ensemble.id = ?1", Sort.ascending("label"), ensembleId).list();
    }
}
