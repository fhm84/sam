package de.halbmann.sam.classification.entity;

import de.halbmann.sam.api.entity.instruments.Clef;
import de.halbmann.sam.api.entity.sheets.NotationType;
import dev.langchain4j.model.output.structured.Description;
import java.util.List;

/**
 * Sheet metadata detected by the AI analyzer from an uploaded document.
 *
 * @param title             The title of the music sheet/piece.
 * @param subtitle          (Optional) Subtitle of the piece.
 * @param publisher         The publisher of the music sheet.
 * @param composer          The composer of the music sheet.
 * @param arranger          The arranger of the music sheet.
 * @param genre             Classification (e.g., Classical, Jazz)
 * @param yearOfComposition Year of composition.
 * @param edition           Edition name.
 * @param iswc              International Standard Musical Work Code
 * @param instrumentation   The instrument part detected on the sheet.
 * @param documentType      Whether the sheet is a part or a score; {@code null} if it can't be told.
 * @param uncertainFields   Names of the fields the model wasn't sure about ({@code ClassifiedField}).
 *                          Plain text, so that an unknown name is ignored instead of failing the analysis.
 */
public record SheetAnalyzerResult(
        String title,
        String subtitle,
        String publisher,
        String composer,
        String arranger,
        String genre,
        Integer yearOfComposition,
        String edition,
        String iswc,
        InstrumentationAnalyzerResult instrumentation,

        @Description("PART for a single instrument or voice, SCORE for a full, condensed or conductor's score")
        DocumentType documentType,

        @Description("Fields filled in without being sure. Any of TITLE, SUBTITLE, PUBLISHER, COMPOSER, ARRANGER,"
                + " GENRE, YEAR_OF_COMPOSITION, EDITION, INSTRUMENT, PART_LABEL")
        List<String> uncertainFields) {

    /** What kind of music the sheet holds. */
    public enum DocumentType {
        PART,
        SCORE
    }

    /**
     * Instrument part detected on the sheet.
     *
     * @param instrumentName Instrument name (e.g. Trumpet, Violin, Bass)
     * @param partLabel      The part label (for example: '2. Bass in C', or 'Solo Trumpet in Bb')
     * @param partNumber     The part number/label (for example: '2' for 2. Bass, or even '3rd' or 'Solo')
     * @param transposition  Specific key signature for this instrument (e.g., Bb Major, C Major)
     * @param clef           Clef type (e.g., Treble, Bass, Alto, Tenor)
     * @param notationType   Type of notation (Standard, Tablature, Percussion)
     */
    public record InstrumentationAnalyzerResult(
            String instrumentName,
            String partLabel,
            String partNumber,
            String transposition,
            Clef clef,
            NotationType notationType) {}
}
