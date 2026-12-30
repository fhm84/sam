package de.halbmann.sam.api.entity.home;

/** What happened in an {@link ActivityEntry}. */
public enum ActivityType {

    /** Sheets were added to the archive. */
    SHEETS_ADDED,

    /** Reviewed AI classifications were applied: documents were assigned to a sheet. */
    DOCUMENTS_CLASSIFIED,

    /** Members joined an ensemble. */
    MEMBERS_JOINED,

    /** Members left an ensemble. */
    MEMBERS_LEFT,
}
