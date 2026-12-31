package de.halbmann.sam.api.entity.admin;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * The virus scan of the files that are already stored: how far it is, and what it found. The server
 * keeps the last one until it restarts.
 *
 * @param startedAt  {@code null} if there was none since the server started
 * @param finishedAt when it was through or gave up; {@code null} until then
 * @param files      how many files there were at the start
 * @param scanned    how many it is through with, whatever the result
 * @param infected   files with malware, without those deleted since; nothing deletes them by itself
 * @param unscanned  files without a result. Not the same as clean
 */
public record StoredFilesScan(
        State state,
        Instant startedAt,
        Instant finishedAt,
        int files,
        int scanned,
        List<InfectedFile> infected,
        List<UnscannedFile> unscanned) {

    public enum State {
        /** Not since the server started. */
        NONE,
        RUNNING,
        FINISHED,
        /** Given up before the end, as the scanner no longer answered. */
        STOPPED
    }

    /**
     * @param signature the name of what the scanner found
     * @param uses      where the file is linked now; empty for an upload nobody has assigned
     */
    public record InfectedFile(UUID documentId, String filename, String signature, List<Use> uses) {}

    /**
     * A piece ({@code sheetId}), one of its parts ({@code sheetId} and {@code part}), or a text item
     * of a collection ({@code collectionId}).
     *
     * @param title the piece's title or the collection's name
     */
    public record Use(UUID sheetId, UUID collectionId, String title, String part) {}

    public record UnscannedFile(UUID documentId, String filename, Reason reason) {}

    public enum Reason {
        /** Too large for the scanner, or nested too deeply. */
        SCAN_INCOMPLETE,
        /** The scanner answers, but not for this file. */
        NO_RESULT,
        /** The file is missing or can't be opened; the integrity check says more. */
        UNREADABLE
    }
}
