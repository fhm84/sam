package de.halbmann.sam.api.entity.documents;

import de.halbmann.sam.api.entity.shared.PaginationRequest;
import jakarta.ws.rs.QueryParam;
import lombok.Getter;
import lombok.Setter;

/** Query parameters for the document lists. {@code query} and the sort apply to unlinked documents only. */
@Getter
@Setter
public class DocumentFilterRequest extends PaginationRequest {

    /** Part of the file name, case-insensitive. */
    @QueryParam("q")
    private String query;
}
