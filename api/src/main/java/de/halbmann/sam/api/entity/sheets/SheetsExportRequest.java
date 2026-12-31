package de.halbmann.sam.api.entity.sheets;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import lombok.Data;

/** Several sheets to export into one file, in this order. */
@Data
public class SheetsExportRequest {

    public static final int MAX_SHEETS = 200;

    @NotEmpty
    @Size(max = MAX_SHEETS)
    List<@NotNull UUID> sheetIds;

    /** The ZIP (a folder with the files per sheet) unless given. */
    ExportFormat format = ExportFormat.ZIP;
}
