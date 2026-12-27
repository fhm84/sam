package de.halbmann.sam.api.entity.documents;

import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;

/** Where one document of a {@link DocumentsAssignRequest} goes; at least one place is needed. */
@Getter
@Setter
public class DocumentAssignment {

    /** A document's ID, or that of an attachment of the sheet itself, which moves to its targets. */
    private UUID documentId;

    /** Whether to link the document to the sheet itself. */
    private boolean sheetLevel;

    /** Instrumentations of the sheet to link the document to. */
    private List<UUID> instrumentationIds = new ArrayList<>();

    /**
     * An instrumentation the sheet doesn't have yet, to create and link the document to. Documents
     * of one request that name the same one share it.
     */
    private CreateInstrumentation newInstrumentation;

    /** Type of the new links, {@code UNSPECIFIED} if none is given. */
    private AttachmentType attachmentType;
}
