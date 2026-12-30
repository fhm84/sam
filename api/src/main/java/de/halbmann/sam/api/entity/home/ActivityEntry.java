package de.halbmann.sam.api.entity.home;

import java.time.LocalDate;
import java.util.UUID;
import lombok.Data;

/**
 * What happened in the archive on one day: the same kind of thing is one entry with a count, so an
 * import of 700 sheets is one line. It doesn't say who did it, since the event log is the admin's.
 */
@Data
public class ActivityEntry {

    private ActivityType type;

    /** The day in the server's time zone. */
    private LocalDate day;

    /** How many sheets, documents or members. */
    private long count;

    /** The sheet or member if there is only one and it still exists, else {@code null}. */
    private UUID entityId;

    /** The title or name of {@link #entityId}. */
    private String name;

    /** The ensemble members joined or left, {@code null} for other entries. */
    private UUID ensembleId;

    /** The ensemble's name; {@code null} if it was deleted since. */
    private String ensembleName;
}
