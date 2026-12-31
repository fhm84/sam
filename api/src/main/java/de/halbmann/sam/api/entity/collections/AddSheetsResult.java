package de.halbmann.sam.api.entity.collections;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** What became of the sheets of an {@link AddSheetsRequest}. */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class AddSheetsResult {

    /** Sheets added to the collection. */
    int added;

    /** Sheets left out because the collection already has them. */
    int alreadyThere;
}
