package de.halbmann.sam.business.shared.event;

import java.util.UUID;

/**
 * Fired inside the transaction that adds a sheet or adds, changes or removes parts of it, so what is
 * computed from the parts (coverage) can follow without the sheet services depending on it.
 */
public record SheetPartsChanged(UUID sheetId) {}
