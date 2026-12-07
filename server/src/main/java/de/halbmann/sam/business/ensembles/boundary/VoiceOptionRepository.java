package de.halbmann.sam.business.ensembles.boundary;

import de.halbmann.sam.business.ensembles.entity.VoiceOptionEntity;
import de.halbmann.sam.business.shared.boundary.UuidRepository;
import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.List;
import java.util.UUID;

@ApplicationScoped
public class VoiceOptionRepository implements UuidRepository<VoiceOptionEntity> {
    @Override
    public String entityName() {
        return "VoiceOption";
    }

    /** The voice's instrument options, by instrument name. */
    public List<VoiceOptionEntity> findByVoice(final UUID voiceId) {
        return find("voice.id = ?1", Sort.ascending("instrument.name"), voiceId).list();
    }

    /** How many voice options use the instrument. */
    public long countByInstrument(final String instrumentId) {
        return count("instrument.id = ?1", instrumentId);
    }
}
