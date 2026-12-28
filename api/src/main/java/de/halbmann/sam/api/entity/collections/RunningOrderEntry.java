package de.halbmann.sam.api.entity.collections;

import java.time.LocalTime;
import java.util.UUID;
import lombok.Data;
import lombok.EqualsAndHashCode;

/** When an item of a {@link RunningOrder} comes up. */
@Data
@EqualsAndHashCode
public class RunningOrderEntry {

    UUID itemId;

    /** {@code null} when the collection has no start time. */
    LocalTime startsAt;

    /** Whether a piece before this item has no length, so it comes up later than {@code startsAt}. */
    boolean estimated;
}
