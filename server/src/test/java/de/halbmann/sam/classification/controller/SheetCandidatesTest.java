package de.halbmann.sam.classification.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import de.halbmann.sam.api.entity.sheets.SheetMatch;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class SheetCandidatesTest {

    private static final SheetMatch KOMZAK = sheet("Festmarsch", "Karl Komzák", "Ernst Mosch", 1.0);
    private static final SheetMatch FUCIK = sheet("Festmarsch", "Julius Fučík", null, 1.0);
    private static final SheetMatch SIMILAR = sheet("Festlicher Marsch", "Karl Komzák", null, 0.5);

    private static SheetMatch sheet(String title, String composer, String arranger, double score) {
        return new SheetMatch(UUID.randomUUID(), title, composer, arranger, score);
    }

    @Test
    void theSameTitle_isTheMatch_whateverTheCase() {
        SheetCandidates.Ranked ranked = SheetCandidates.rank(List.of(FUCIK, SIMILAR), " FESTMARSCH ", null, null);

        assertEquals(FUCIK, ranked.match());
        assertEquals(List.of(FUCIK, SIMILAR), ranked.candidates());
    }

    @Test
    void aSimilarTitle_isOnlyACandidate() {
        SheetCandidates.Ranked ranked = SheetCandidates.rank(List.of(SIMILAR), "Festmarsch", "Karl Komzák", null);

        assertNull(ranked.match());
        assertEquals(List.of(SIMILAR), ranked.candidates());
    }

    @Test
    void amongEqualTitles_composerOrArrangerDecide_inAnySpelling() {
        for (String composer : List.of("Komzák, Karl", "K. Komzak", "KARL KOMZÁK")) {
            SheetCandidates.Ranked ranked = SheetCandidates.rank(List.of(FUCIK, KOMZAK), "Festmarsch", composer, null);
            assertEquals(KOMZAK, ranked.match(), composer);
            assertEquals(List.of(KOMZAK, FUCIK), ranked.candidates());
        }
        assertEquals(
                KOMZAK,
                SheetCandidates.rank(List.of(FUCIK, KOMZAK), "Festmarsch", null, "E. Mosch")
                        .match());
    }

    @Test
    void equalTitlesNothingDecides_matchNone() {
        assertNull(SheetCandidates.rank(List.of(FUCIK, KOMZAK), "Festmarsch", null, null)
                .match());
        assertNull(SheetCandidates.rank(List.of(FUCIK, KOMZAK), "Festmarsch", "Sepp Tanzer", null)
                .match());
    }

    @Test
    void offersOnlyAFew() {
        assertEquals(
                SheetCandidates.LIMIT,
                SheetCandidates.rank(Collections.nCopies(12, SIMILAR), "Festmarsch", null, null)
                        .candidates()
                        .size());
        assertEquals(
                List.of(), SheetCandidates.rank(List.of(), null, null, null).candidates());
    }
}
