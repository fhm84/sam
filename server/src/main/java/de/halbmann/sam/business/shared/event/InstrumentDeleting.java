package de.halbmann.sam.business.shared.event;

/**
 * Fired synchronously (inside the deleting transaction) just before an instrument is deleted, so
 * features referencing it — share links limited to instruments — can refuse the delete or clean up
 * without the instrument service depending on them.
 */
public record InstrumentDeleting(String instrumentId) {}
