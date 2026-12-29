package de.halbmann.sam.business.ensembles.controller;

import de.halbmann.sam.api.entity.instruments.CreateVoiceOption;
import de.halbmann.sam.api.entity.instruments.VoiceOption;
import de.halbmann.sam.business.ensembles.boundary.EnsembleVoiceRepository;
import de.halbmann.sam.business.ensembles.boundary.VoiceOptionRepository;
import de.halbmann.sam.business.ensembles.entity.EnsembleVoiceEntity;
import de.halbmann.sam.business.ensembles.entity.VoiceOptionEntity;
import de.halbmann.sam.business.instruments.boundary.InstrumentRepository;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.shared.event.InstrumentUses;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.List;
import java.util.UUID;

@ApplicationScoped
@Transactional
public class VoiceOptionService {

    @Inject
    VoiceOptionRepository voiceOptionRepository;

    @Inject
    VoiceOptionMapper voiceOptionMapper;

    @Inject
    EnsembleVoiceRepository ensembleVoiceRepository;

    @Inject
    InstrumentRepository instrumentRepository;

    @Inject
    Event<EnsembleVoicesChanged> voicesChanged;

    public List<VoiceOption> getOptions(final String voiceId) {
        return voiceOptionRepository.findByVoice(UUID.fromString(voiceId)).stream()
                .map(voiceOptionMapper::toDto)
                .toList();
    }

    public VoiceOption addOption(final String voiceId, final CreateVoiceOption option) {
        final EnsembleVoiceEntity voice = ensembleVoiceRepository.require(voiceId);
        final InstrumentEntity instrument = instrumentRepository.require(option.getInstrumentId());
        final VoiceOptionEntity entity = voiceOptionMapper.fromDto(option);
        entity.setVoice(voice);
        entity.setInstrument(instrument);
        voiceOptionRepository.persistAndFlush(entity);
        voicesChanged.fire(new EnsembleVoicesChanged(voice.getEnsemble().getId()));
        return voiceOptionMapper.toDto(entity);
    }

    public void updateOption(final String optionId, final VoiceOption option) {
        final VoiceOptionEntity entity = voiceOptionRepository.require(optionId);
        voiceOptionMapper.update(entity, option);
        if (option.getInstrumentId() != null) {
            final InstrumentEntity instrument = instrumentRepository.require(option.getInstrumentId());
            entity.setInstrument(instrument);
        }
        voicesChanged.fire(
                new EnsembleVoicesChanged(entity.getVoice().getEnsemble().getId()));
    }

    public void deleteOption(final String optionId) {
        final VoiceOptionEntity entity = voiceOptionRepository.require(optionId);
        voicesChanged.fire(
                new EnsembleVoicesChanged(entity.getVoice().getEnsemble().getId()));
        voiceOptionRepository.delete(entity);
    }

    /** Counts what still uses an instrument about to be deleted (see {@link InstrumentUses}). */
    void onInstrumentUses(@Observes final InstrumentUses uses) {
        uses.add(voiceOptionRepository.countByInstrument(uses.instrumentId()), "voice option(s)");
    }
}
