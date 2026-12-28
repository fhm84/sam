package de.halbmann.sam.business.downloads.controller;

import java.time.LocalDate;
import java.util.List;

/**
 * What the contents page in front of "my parts as one PDF" lists: every piece of the collection the
 * caller reads, in setlist order, also those without a file for them. Plain values, as the page is
 * rendered while the download is written, after the transaction.
 */
public record PartsContents(String collectionName, LocalDate collectionDate, List<Piece> pieces) {

    /** A piece; without {@code parts} when it has none for the caller. */
    public record Piece(String position, String title, String composer, List<Part> parts) {}

    /**
     * One of the caller's parts of a piece.
     *
     * @param entry the index of its first file among the merged entries; {@code null} without a file
     * @param lost whether the printed part is lost
     */
    public record Part(String label, Integer entry, boolean lost) {}
}
