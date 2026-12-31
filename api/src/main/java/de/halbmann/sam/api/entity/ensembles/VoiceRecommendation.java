package de.halbmann.sam.api.entity.ensembles;

import java.util.List;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** One voice, or two together, that would make pieces playable for an ensemble if they had parts for it. */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class VoiceRecommendation {

    private List<Voice> voices;

    /** Pieces that would become playable: they lack no other required voice. */
    private long playableCount;

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Voice {
        private UUID voiceId;
        private String voiceLabel;
    }
}
