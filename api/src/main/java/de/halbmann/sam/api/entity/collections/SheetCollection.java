package de.halbmann.sam.api.entity.collections;

import de.halbmann.sam.api.entity.sheets.DurationJsonbAdapter;
import jakarta.json.bind.annotation.JsonbTypeAdapter;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.Data;
import lombok.EqualsAndHashCode;

/**
 * Groups multiple pieces of sheet music.
 */
@Data
@EqualsAndHashCode
public class SheetCollection {

    UUID id;

    @NotBlank
    String name;

    String description;

    CollectionType type;

    LocalDate date;

    /** Where the performance takes place, as the band calls it (e.g. "Town hall"). */
    String venue;

    /** When the performance starts; the items' clock times ({@link RunningOrder}) count from it. */
    LocalTime startTime;

    /**
     * The time between two pieces (applause, getting the next sheets ready), counted in the running
     * order; {@code null} for none.
     */
    @JsonbTypeAdapter(DurationJsonbAdapter.class)
    Duration changeover;

    /**
     * Who can see this collection.
     */
    CollectionVisibility visibility;

    /**
     * Hex color string used as the collection cover background (e.g. "#3b82f6").
     */
    String coverColor;

    /**
     * Optional FK to a document used as the collection cover image.
     */
    UUID coverImageId;

    /**
     * Which ensemble this setlist/collection belongs to, or null if not tied to one.
     */
    UUID ensembleId;

    /**
     * First day a released collection is visible to the ensemble's members (with released-only
     * reading on); {@code null}: from the release. The music librarian and conductors always see it.
     */
    LocalDate visibleFrom;

    /** Last day (inclusive) it is visible to them; {@code null}: until the release is withdrawn. */
    LocalDate visibleUntil;

    /**
     * Put aside, e.g. after the concert: left out of lists unless asked for. Doesn't change who may
     * see it. Set with {@code POST} / {@code DELETE …/{id}/archive}; ignored when creating or updating.
     */
    boolean archived;

    /**
     * The ordered list of items in the collection (sheet references and/or free-text blocks).
     */
    List<@Valid CollectionItem> items = new ArrayList<>();
}
