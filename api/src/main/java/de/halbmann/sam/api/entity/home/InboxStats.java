package de.halbmann.sam.api.entity.home;

import lombok.Data;

/** What waits for the music librarian, and what is new. */
@Data
public class InboxStats {

    /** Uploaded documents that belong to no sheet or part yet. */
    private long unassignedDocuments;

    /** Sheets added in the last seven days. */
    private long newSheets;

    /**
     * Parts without a physical location, or {@code null} while no part in the archive has one: a band
     * that doesn't record locations isn't told that all of them are missing.
     */
    private Long partsWithoutLocation;
}
