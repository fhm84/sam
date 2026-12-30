package de.halbmann.sam.api.entity.ensembles;

import java.util.UUID;
import lombok.Data;

/** A piece an ensemble could play if it had one more voice. */
@Data
public class NearCompleteSheet {

    private UUID sheetId;
    private String title;
    private String composer;
    private String arranger;

    /** The one required voice that is missing. */
    private UUID voiceId;

    private String voiceLabel;
}
