package de.halbmann.sam.business.ensembles.controller;

import de.halbmann.sam.api.entity.ensembles.CreateEnsembleVoice;
import de.halbmann.sam.api.entity.ensembles.EnsembleVoice;
import de.halbmann.sam.business.ensembles.boundary.EnsembleRepository;
import de.halbmann.sam.business.ensembles.boundary.EnsembleVoiceRepository;
import de.halbmann.sam.business.ensembles.entity.EnsembleEntity;
import de.halbmann.sam.business.ensembles.entity.EnsembleVoiceEntity;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.List;
import java.util.UUID;

@ApplicationScoped
@Transactional
public class EnsembleVoiceService {

    @Inject
    EnsembleVoiceRepository ensembleVoiceRepository;

    @Inject
    EnsembleVoiceMapper ensembleVoiceMapper;

    @Inject
    EnsembleRepository ensembleRepository;

    @Inject
    Event<EnsembleVoicesChanged> voicesChanged;

    public List<EnsembleVoice> getVoices(final String ensembleId) {
        return ensembleVoiceRepository.findByEnsemble(UUID.fromString(ensembleId)).stream()
                .map(ensembleVoiceMapper::toDto)
                .toList();
    }

    public EnsembleVoice getVoice(final String voiceId) {
        final EnsembleVoiceEntity entity = ensembleVoiceRepository.require(voiceId);
        return ensembleVoiceMapper.toDto(entity);
    }

    public EnsembleVoice addVoice(final String ensembleId, final CreateEnsembleVoice voice) {
        final EnsembleEntity ensemble = ensembleRepository.require(ensembleId);
        final EnsembleVoiceEntity entity = ensembleVoiceMapper.fromDto(voice);
        entity.setEnsemble(ensemble);
        ensembleVoiceRepository.persistAndFlush(entity);
        voicesChanged.fire(new EnsembleVoicesChanged(ensemble.getId()));
        return ensembleVoiceMapper.toDto(entity);
    }

    public void updateVoice(final String voiceId, final EnsembleVoice voice) {
        final EnsembleVoiceEntity entity = ensembleVoiceRepository.require(voiceId);
        ensembleVoiceMapper.update(entity, voice);
        voicesChanged.fire(new EnsembleVoicesChanged(entity.getEnsemble().getId()));
    }

    public void deleteVoice(final String voiceId) {
        final EnsembleVoiceEntity entity = ensembleVoiceRepository.require(voiceId);
        voicesChanged.fire(new EnsembleVoicesChanged(entity.getEnsemble().getId()));
        ensembleVoiceRepository.delete(entity);
    }
}
