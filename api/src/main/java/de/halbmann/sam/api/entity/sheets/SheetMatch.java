package de.halbmann.sam.api.entity.sheets;

import java.util.UUID;

/**
 * A piece of the archive whose title resembles the one read from a document.
 *
 * @param id       the sheet's UUID
 * @param title    the sheet's title
 * @param composer the composer's name (may be null)
 * @param arranger the arranger's name (may be null)
 * @param score    trigram similarity of the titles in [0.0, 1.0]; higher is a better match
 */
public record SheetMatch(UUID id, String title, String composer, String arranger, double score) {}
