package de.halbmann.sam.api.entity.ensembles;

import de.halbmann.sam.api.entity.instruments.VoiceOptionType;
import de.halbmann.sam.api.entity.sheets.PhysicalCondition;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** A part of the piece that covers an ensemble voice. Clients put it into words, in the user's language. */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class VoiceMatch {

    /** The instrumentation. */
    private UUID partId;

    /** The part's instrument as shown to users, e.g. "Klarinette (Bb)". */
    private String instrument;

    /** The part's label, e.g. "1."; none for an instrument's only part. */
    private String partLabel;

    /** Whether the voice's own instrument plays it, or a stand-in. */
    private VoiceOptionType optionType;

    /** What the part counts on this instrument, from the voice option: 1.0 for the ideal one, less for a stand-in. */
    private double substituteFactor;

    /** What its clef and notation take off, e.g. 0.7 for tablature; 1.0 for nothing. */
    private double notationFactor;

    /** The state of the printed copy, if known. Only information: the score doesn't depend on it. */
    private PhysicalCondition condition;
}
