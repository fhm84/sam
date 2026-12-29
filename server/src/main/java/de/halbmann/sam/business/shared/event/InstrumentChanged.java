package de.halbmann.sam.business.shared.event;

/** Fired inside the transaction that changes an instrument. */
public record InstrumentChanged(String instrumentId) {}
