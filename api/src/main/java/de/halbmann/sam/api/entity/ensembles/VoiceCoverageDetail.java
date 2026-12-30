package de.halbmann.sam.api.entity.ensembles;

import java.util.ArrayList;
import java.util.List;
import lombok.Data;

/**
 * Detailed coverage information for a single ensemble voice: which parts cover it (if any) and how
 * well.
 */
@Data
public class VoiceCoverageDetail {

    /** Anzeige / Referenz */
    private String voiceId;

    private String voiceLabel;

    /** Fachliche Regeln */
    private boolean required;

    private int minCount;
    private int targetCount;

    /** Bewertung */
    private double weight;

    /** Ergebnis */
    private double effectiveCount; // z.B. 2.85

    private double score; // 0..1 (nach Baseline & Normalisierung)

    /** The parts that cover the voice, also when they are too few for a required one. */
    private List<VoiceMatch> matches = new ArrayList<>();

    /** No instrument is set for the voice, so no part can cover it: a gap in the setup, not in the piece. */
    private boolean withoutOptions;

    // --------------------
    // Derived helpers
    // --------------------

    public boolean isMissingRequired() {
        return required && effectiveCount < minCount;
    }

    public boolean isPresent() {
        return effectiveCount >= 1.0;
    }
}
