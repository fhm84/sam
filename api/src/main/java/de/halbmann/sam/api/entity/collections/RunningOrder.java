package de.halbmann.sam.api.entity.collections;

import de.halbmann.sam.api.entity.sheets.DurationJsonbAdapter;
import jakarta.json.bind.annotation.JsonbTypeAdapter;
import java.time.Duration;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import lombok.Data;
import lombok.EqualsAndHashCode;

/**
 * When each item of a collection comes up, and how long it all takes. Computed from the start time,
 * the pieces' lengths, the time between them and the text items' minutes; the clock times are
 * {@code null} without a start time. Clock times are in whole minutes and start over at midnight.
 */
@Data
@EqualsAndHashCode
public class RunningOrder {

    LocalTime startTime;

    LocalTime endsAt;

    /** The pieces' lengths added up, as far as they are known. */
    @JsonbTypeAdapter(DurationJsonbAdapter.class)
    Duration music;

    /** The text items' minutes added up: speeches, intervals. */
    @JsonbTypeAdapter(DurationJsonbAdapter.class)
    Duration texts;

    /** The times between two pieces added up. */
    @JsonbTypeAdapter(DurationJsonbAdapter.class)
    Duration changeovers;

    /** Pieces without a length: everything after the first of them, and the end, is only a guess. */
    int piecesWithoutDuration;

    /** One per item, in the collection's order. */
    List<RunningOrderEntry> entries = new ArrayList<>();
}
