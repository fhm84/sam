package de.halbmann.sam.api.entity.members;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.Data;
import lombok.EqualsAndHashCode;

/**
 * What the caller may read (ADR-0021), so the UI can show what is there and explain what isn't.
 * The server enforces it on every endpoint regardless.
 */
@Data
@EqualsAndHashCode
public class MyAccess {

    /**
     * Reads every sheet: admin, music librarian, conductor, a member with full archive access, or
     * everyone while released-only reading is switched off.
     */
    boolean wholeArchive;

    /**
     * Has an active seat in an ensemble. Without one, and without the whole archive, nothing is
     * released to the caller: they see only their own data.
     */
    boolean activeSeat;

    /** The ensembles the caller conducts: they write those ensembles' collections. */
    List<UUID> conductorOf = new ArrayList<>();

    /** The instruments of the caller's active seats: their parts are highlighted as the caller's own. */
    List<String> ownInstrumentIds = new ArrayList<>();

    /**
     * Instruments whose parts can stand in for the caller's own ({@code ALTERNATE} / {@code
     * FALLBACK} options of their seats' voices), highlighted more weakly. Empty for substitutes.
     */
    List<String> standInInstrumentIds = new ArrayList<>();
}
