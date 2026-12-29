package de.halbmann.sam.api.entity.collections;

import de.halbmann.sam.api.entity.sheets.DurationJsonbAdapter;
import jakarta.json.bind.annotation.JsonbTypeAdapter;
import java.time.Duration;
import java.time.LocalTime;
import lombok.Data;
import lombok.EqualsAndHashCode;

/** The caller's next concert, for the start page: the setlist and what to know about it at a glance. */
@Data
@EqualsAndHashCode
public class NextConcert {

    /** The setlist, without its items. */
    SheetCollection collection;

    /** The name of the ensemble that plays it; {@code null} for a setlist without one. */
    String ensembleName;

    /** The number of pieces (sheet items) in it. */
    int pieceCount;

    /** Everything together as in the {@link RunningOrder}: pieces, texts, time between the pieces. */
    @JsonbTypeAdapter(DurationJsonbAdapter.class)
    Duration duration;

    /** {@code null} without a start time. */
    LocalTime endsAt;

    /** Pieces without a length: the duration and the end are only a guess. */
    int piecesWithoutDuration;

    /**
     * The pieces with a required voice missing. Only for those who manage the ensemble's collections,
     * and only when the coverage of every piece is known; {@code null} otherwise.
     */
    Integer incompletePieces;
}
