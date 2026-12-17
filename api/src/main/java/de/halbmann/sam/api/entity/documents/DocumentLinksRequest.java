package de.halbmann.sam.api.entity.documents;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;

/**
 * Request to link a document to several places of one sheet at once: the sheet itself and/or some
 * of its instrumentations. Adds links and moves none; a place that already has the document is
 * skipped.
 */
@Getter
@Setter
public class DocumentLinksRequest {

    /** The sheet the targets belong to. */
    private UUID sheetId;

    /** Whether to link the document to the sheet itself. */
    private boolean sheetLevel;

    /** Instrumentations of the sheet to link the document to. */
    private List<UUID> instrumentationIds = new ArrayList<>();

    /**
     * Type of the new links; without one, they take the type of the attachment given in the path,
     * or {@code UNSPECIFIED} for a bare document.
     */
    private AttachmentType attachmentType;
}
