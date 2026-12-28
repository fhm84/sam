package de.halbmann.sam.business.downloads.exporter;

import de.halbmann.sam.business.shared.controller.FileContent;
import java.time.LocalDate;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The caller's parts of a collection, as a {@link PartsExporter} gets them: every piece they read,
 * in setlist order, also those without a file for them. Plain values, as the download is written
 * after the transaction.
 *
 * @param name the collection's name
 * @param date the collection's date; {@code null} without one
 * @param baseName the download's file name without its extension
 */
public record PartsExport(String name, LocalDate date, String baseName, List<Piece> pieces) {

    public PartsExport withBaseName(final String newBaseName) {
        return new PartsExport(name, date, newBaseName, pieces);
    }

    /** All files in setlist order, see {@link Piece#files()}. */
    public List<PartFile> files() {
        return pieces.stream().flatMap(piece -> piece.files().stream()).toList();
    }

    /**
     * A piece of the collection.
     *
     * @param position its identifier in the setlist, or its number among the pieces
     * @param composer {@code null} when unknown
     * @param parts the caller's parts in part order; empty when there is none for them
     */
    public record Piece(String position, String title, String composer, List<Part> parts) {

        /** The piece's files, each once: one filed under several parts has the name of the first. */
        public Collection<PartFile> files() {
            Map<UUID, PartFile> byDocument = new LinkedHashMap<>();
            parts.stream()
                    .flatMap(part -> part.files().stream())
                    .forEach(file -> byDocument.putIfAbsent(file.documentId(), file));
            return byDocument.values();
        }
    }

    /**
     * One of the caller's parts of a piece.
     *
     * @param label instrument and part, e.g. "Trumpet 1"
     * @param lost whether the printed part is lost
     * @param files the part's files; empty when it exists on paper only
     */
    public record Part(String label, boolean lost, List<PartFile> files) {}

    /**
     * A stored file of a part.
     *
     * @param documentId the same for a file filed under several parts (a "Trumpet 1+2" scan)
     * @param fileName a readable name with extension, safe for file systems; not unique
     */
    public record PartFile(UUID documentId, String fileName, String mimeType, FileContent content) {

        public boolean isPdf() {
            return PdfMerger.PDF.equals(mimeType);
        }
    }
}
