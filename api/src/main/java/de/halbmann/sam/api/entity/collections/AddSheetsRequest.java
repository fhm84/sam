package de.halbmann.sam.api.entity.collections;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import lombok.Data;

/** Several sheets to add to a collection at once, in this order, at its end. */
@Data
public class AddSheetsRequest {

    public static final int MAX_SHEETS = 200;

    @NotEmpty
    @Size(max = MAX_SHEETS)
    List<@NotNull UUID> sheetIds;
}
