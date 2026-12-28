package de.halbmann.sam.api.entity.collections;

import de.halbmann.sam.api.entity.sheets.DurationJsonbAdapter;
import jakarta.json.bind.annotation.JsonbTypeAdapter;
import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import java.util.UUID;
import lombok.Data;
import lombok.EqualsAndHashCode;

/**
 * DTO for adding an item to a collection — either a sheet reference or a free-text block.
 */
@Data
@EqualsAndHashCode
public class CreateCollectionItem {

    @NotNull
    CollectionItemType type;

    String identifier;

    /** Required when type = SHEET. */
    UUID sheetId;

    /** Required when type = TEXT. */
    String textContent;

    /** Optional, only for type = TEXT: how long the speech or interval takes. A piece has its own length. */
    @JsonbTypeAdapter(DurationJsonbAdapter.class)
    Duration duration;
}
