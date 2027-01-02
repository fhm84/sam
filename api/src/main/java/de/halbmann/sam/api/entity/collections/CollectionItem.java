package de.halbmann.sam.api.entity.collections;

import de.halbmann.sam.api.entity.documents.Attachment;
import de.halbmann.sam.api.entity.sheets.DurationJsonbAdapter;
import de.halbmann.sam.api.entity.sheets.Genre;
import de.halbmann.sam.api.entity.sheets.Instrumentation;
import de.halbmann.sam.api.entity.sheets.Style;
import jakarta.json.bind.annotation.JsonbTypeAdapter;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.Data;
import lombok.EqualsAndHashCode;

/**
 * An item within a collection — either a sheet reference (SHEET) or a free-text block (TEXT).
 */
@Data
@EqualsAndHashCode
public class CollectionItem {

    UUID id;

    /** Read-only: when the item was added to the collection, for the members' "new" badge. */
    LocalDateTime addedAt;

    /** Read-only: added within the last 14 days, so new to the members ("neu" badge). */
    boolean recentlyAdded;

    @NotNull
    CollectionItemType type;

    @NotBlank
    String identifier;

    /**
     * 0-based position of this item within the collection's item list. Read-only — reorder via
     * {@code PUT .../items/order}.
     */
    Integer orderNumber;

    // ── SHEET fields (populated when type = SHEET) ────────────────────────────

    UUID sheetId;
    String title;
    String subtitle;
    Genre genre;
    Style style;

    /**
     * How long the item takes: the piece's length (SHEET, read-only here), or the minutes set for a
     * TEXT item, e.g. a speech or an interval.
     */
    @JsonbTypeAdapter(DurationJsonbAdapter.class)
    Duration duration;

    /** Read-only: the piece's parts for the caller's own instruments (empty without a seat). */
    List<Instrumentation> myInstrumentations = new ArrayList<>();

    /**
     * Read-only: which of {@link #myInstrumentations} the caller's seat prefers ("the 2nd, else the
     * 3rd"). Empty when that is all of them, also without a preference.
     */
    List<UUID> preferredPartIds = new ArrayList<>();

    /** Read-only: the piece's parts that can stand in for the caller's own, highlighted more weakly. */
    List<Instrumentation> standInInstrumentations = new ArrayList<>();

    // ── TEXT fields (populated when type = TEXT) ──────────────────────────────

    String textContent;

    Attachment attachment;
}
