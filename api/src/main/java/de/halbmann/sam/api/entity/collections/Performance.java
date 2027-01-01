package de.halbmann.sam.api.entity.collections;

import java.time.LocalDate;
import java.util.UUID;

/**
 * A concert or other event at which a piece was played.
 *
 * @param collectionId the setlist it is taken from
 * @param name         what the event was called
 * @param date         the day it took place
 * @param venue        where; {@code null} if unknown
 * @param ensembleName who played; {@code null} for a setlist without an ensemble
 * @param times        how often the piece was played there, e.g. 2 with an encore
 */
public record Performance(
        UUID collectionId, String name, LocalDate date, String venue, String ensembleName, long times) {}
