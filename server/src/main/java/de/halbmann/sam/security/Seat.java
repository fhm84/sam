package de.halbmann.sam.security;

import de.halbmann.sam.api.entity.ensembles.EnsembleRole;
import java.util.List;
import java.util.UUID;

/**
 * One ensemble seat of the caller's member profile, as far as the music needs it: who may read what,
 * and which parts are the caller's.
 *
 * @param instrumentId {@code null} for a seat without an instrument (e.g. the conductor's)
 * @param preferredParts the part numbers the seat plays, best first; empty without a preference
 */
public record Seat(UUID ensembleId, EnsembleRole role, String instrumentId, List<Integer> preferredParts) {}
