package de.halbmann.sam.api.entity.documents;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;

/** Request to link several documents to one sheet and its instrumentations: all of them, or none. */
@Getter
@Setter
public class DocumentsAssignRequest {

    private UUID sheetId;

    private List<DocumentAssignment> documents = new ArrayList<>();
}
