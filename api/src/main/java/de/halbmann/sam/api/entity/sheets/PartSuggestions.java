package de.halbmann.sam.api.entity.sheets;

import de.halbmann.sam.api.entity.instruments.Clef;
import de.halbmann.sam.api.entity.instruments.Instrument;
import de.halbmann.sam.api.entity.instruments.ScoreSection;
import java.util.List;

/**
 * Parts to take over for a sheet, in score order.
 *
 * @param basis      where the parts come from
 * @param sheetCount how many sheets the usual parts were counted in; 0 when the archive has no other
 *                   sheet with parts, 1 for the parts of another sheet, {@code null} for an ensemble
 * @param parts      the suggested parts, including those the sheet already has
 */
public record PartSuggestions(Basis basis, Integer sheetCount, List<Part> parts) {

    public enum Basis {
        /** The parts usual among the sheets of the same publisher */
        PUBLISHER,
        /** The parts usual in the whole archive, when the publisher has too few sheets */
        ARCHIVE,
        /** The parts of another sheet */
        SHEET,
        /** The voices of an ensemble */
        ENSEMBLE
    }

    /**
     * @param partLabel the part's label; {@code null} for a part without one
     * @param clef      the clef the part mostly has in the source, may be {@code null}
     * @param section   the score section to show the part in
     * @param usual     whether to take the part over unless the user says otherwise; the others are
     *                  offered only
     */
    public record Part(Instrument instrument, String partLabel, Clef clef, ScoreSection section, boolean usual) {}
}
