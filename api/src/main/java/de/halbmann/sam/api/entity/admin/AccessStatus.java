package de.halbmann.sam.api.entity.admin;

/**
 * How reading is restricted on this server (ADR-0021), so that the admin notices when it isn't.
 *
 * @param releasedOnly whether members read only what is released to their ensembles ({@code
 *                     sam.access.released-only}); {@code false}: every login reads the whole archive
 */
public record AccessStatus(boolean releasedOnly) {}
