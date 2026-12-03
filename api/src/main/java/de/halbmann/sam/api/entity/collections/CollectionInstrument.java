package de.halbmann.sam.api.entity.collections;

import de.halbmann.sam.api.entity.instruments.Instrument;
import lombok.Data;

/** An instrument with parts in a collection, and in how many of its pieces it has them. */
@Data
public class CollectionInstrument {

    Instrument instrument;

    /** The collection's pieces with at least one part for the instrument. */
    long pieceCount;
}
