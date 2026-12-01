package de.halbmann.sam.api.entity.members;

import java.util.UUID;
import lombok.Data;

/** One of the caller's own favourite sheets (personal, ADR-0021). */
@Data
public class OwnFavorite {

    UUID sheetId;

    String title;
}
