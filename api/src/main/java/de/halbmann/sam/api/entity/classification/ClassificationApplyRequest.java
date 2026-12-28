package de.halbmann.sam.api.entity.classification;

import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.api.entity.instruments.Clef;
import de.halbmann.sam.api.entity.sheets.Genre;
import de.halbmann.sam.api.entity.sheets.NotationType;
import java.util.List;
import java.util.UUID;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Request to apply a reviewed classification result: resolves or creates related entities and
 * links the document as an attachment.
 */
@Data
@NoArgsConstructor
public class ClassificationApplyRequest {

    // Sheet: provide existing sheetId OR fill in data to create a new sheet
    UUID sheetId;
    String title;
    String subtitle;
    String publisher;
    Genre genre;
    Integer yearOfComposition;
    String edition;
    String iswc;

    // Composer: provide existing composerId OR name to find/create
    UUID composerId;
    String composerName;

    // Arranger: provide existing arrangerId OR name to find/create
    UUID arrangerId;
    String arrangerName;

    /**
     * A part the existing sheet {@code sheetId} already has: the document is attached to it, and the
     * fields of a new part below are ignored.
     */
    UUID instrumentationId;

    // New instrumentation (optional; without one the document attaches directly to the sheet)
    String instrumentId;
    String instrumentName;
    String partLabel;
    Clef clef;
    NotationType notationType;

    /** Added to the tags of the sheet, new or existing. */
    List<String> tags;

    /** Added to the notes of the sheet, new or existing, as a line of its own. */
    String notes;

    // Attachment metadata
    AttachmentType attachmentType;
}
