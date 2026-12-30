package de.halbmann.sam.api.entity.ensembles;

import java.util.UUID;
import lombok.Data;

/** In how many pieces of the archive a voice of an ensemble is missing. */
@Data
public class VoiceGap {

    private UUID voiceId;
    private String voiceLabel;
    private boolean required;

    /** No instrument is set for the voice, so no part can cover it: a gap in the setup, not in the archive. */
    private boolean withoutOptions;

    /** Pieces without a part for the voice, or for a required one with less than its minimum. */
    private long missingCount;

    /** Pieces that would be playable with this voice: no other required one is missing. */
    private long onlyGapCount;
}
