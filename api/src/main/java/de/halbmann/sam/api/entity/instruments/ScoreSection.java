package de.halbmann.sam.api.entity.instruments;

/** The sections of a score, in the order parts are listed in. */
public enum ScoreSection {
    /** Conductor and full score */
    SCORE,
    WOODWIND,
    BRASS,
    PERCUSSION,
    KEYBOARD,
    STRING,
    VOICE,
    /** Instruments SAM knows no place for */
    OTHER
}
