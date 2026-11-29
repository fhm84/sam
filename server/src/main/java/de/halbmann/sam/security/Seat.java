package de.halbmann.sam.security;

import de.halbmann.sam.api.entity.ensembles.EnsembleRole;
import java.util.UUID;

/**
 * One ensemble seat of the caller's member profile, as far as access to the music needs it.
 *
 * @param instrumentId {@code null} for a seat without an instrument (e.g. the conductor's)
 */
public record Seat(UUID ensembleId, EnsembleRole role, String instrumentId) {}
