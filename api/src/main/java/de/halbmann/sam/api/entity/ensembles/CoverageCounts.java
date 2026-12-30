package de.halbmann.sam.api.entity.ensembles;

import lombok.Data;

/** How many pieces of the archive an ensemble can play; all 0 for one without voices. */
@Data
public class CoverageCounts {

    /** The pieces evaluated for the ensemble: the whole archive. */
    private long total;

    private long complete;
    private long playable;
    private long incomplete;
}
