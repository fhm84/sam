package de.halbmann.sam.api.entity.collections;

import lombok.Data;
import lombok.EqualsAndHashCode;

/**
 * A collection released to one of the caller's ensembles, for their home page (access model task
 * 17): the collection with what a member wants to know at a glance.
 */
@Data
@EqualsAndHashCode
public class MyCollection {

    SheetCollection collection;

    /** The name of the ensemble it is released to. */
    String ensembleName;

    /** Whether it is its ensemble's collection for trying out pieces ("Zum Anspielen"). */
    boolean trial;

    /** The number of pieces (sheet items) in it. */
    int pieceCount;

    /** The pieces added within the last 14 days, which members see marked as new. */
    int newPieceCount;
}
