package de.halbmann.sam.classification.controller;

import static org.junit.jupiter.api.Assertions.*;

import de.halbmann.sam.api.entity.instruments.InstrumentMatch;
import de.halbmann.sam.api.entity.instruments.InstrumentTransposing;
import de.halbmann.sam.classification.entity.SheetAnalyzerResult.InstrumentationAnalyzerResult;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

class InstrumentCandidatesTest {

    private static final InstrumentMatch HORN_BB = new InstrumentMatch("horn-bb", "Horn", null, "Bb", 1.0);
    private static final InstrumentMatch HORN_EB = new InstrumentMatch("horn-eb", "Horn", null, "Eb", 1.0);
    private static final InstrumentMatch HORN_F = new InstrumentMatch("horn-f", "Horn", null, "F", 1.0);
    private static final InstrumentMatch ALTHORN = new InstrumentMatch("althorn", "Althorn", null, "Eb", 0.6);

    @ParameterizedTest
    @CsvSource({
        "F, F",
        "in F, F",
        "Bb, Bb",
        "B, Bb",
        "in B, Bb",
        "B♭, Bb",
        "Bb Major, Bb",
        "B-Dur, Bb",
        "Es, Eb",
        "in Es, Eb",
        "E flat, Eb",
        "E-flat, Eb",
        "As, Ab",
        "Des, Db",
        "C major, C"
    })
    void parse_readsGermanAndEnglishSpellings(String text, InstrumentTransposing expected) {
        assertEquals(expected, InstrumentCandidates.parse(text));
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"H", "E", "Horn", "Solo"})
    void parse_unknownIsNull(String text) {
        assertNull(InstrumentCandidates.parse(text));
    }

    @Test
    void detect_fromTheTranspositionField_first() {
        assertEquals(InstrumentTransposing.F, InstrumentCandidates.detect(part("Horn", "Horn in Es", "F")));
    }

    @Test
    void detect_fromAnInKeyInTheLabelOrName() {
        assertEquals(InstrumentTransposing.F, InstrumentCandidates.detect(part("Horn", "Horn in F 2", null)));
        assertEquals(InstrumentTransposing.Eb, InstrumentCandidates.detect(part("Horn in Es", null, null)));
        assertEquals(InstrumentTransposing.Bb, InstrumentCandidates.detect(part("Trompete", "1. Trompete in B", null)));
    }

    @Test
    void detect_noKey_isNull() {
        assertNull(InstrumentCandidates.detect(part("Violin", "Violin 2", null)));
        assertNull(InstrumentCandidates.detect(null));
    }

    @Test
    void rank_sameNameThreeKeys_theDetectedKeyComesFirst() {
        var ranked = InstrumentCandidates.rank(List.of(HORN_BB, HORN_EB, HORN_F, ALTHORN), InstrumentTransposing.F);

        assertFalse(ranked.ambiguous());
        assertEquals(HORN_F, ranked.candidates().getFirst());
        assertEquals(1.0, ranked.candidates().getFirst().score());
    }

    @Test
    void rank_sameNameNoKey_isAmbiguous_andSplitsTheScore() {
        var ranked = InstrumentCandidates.rank(List.of(HORN_BB, HORN_EB, HORN_F, ALTHORN), null);

        assertTrue(ranked.ambiguous());
        assertEquals(
                List.of(1.0 / 3, 1.0 / 3, 1.0 / 3, 0.6),
                ranked.candidates().stream().map(InstrumentMatch::score).toList());
    }

    @Test
    void rank_aKeyNoneOfTheBestHas_isAmbiguous() {
        var ranked = InstrumentCandidates.rank(List.of(HORN_BB, HORN_F), InstrumentTransposing.C);

        assertTrue(ranked.ambiguous());
        assertEquals(0.5, ranked.candidates().getFirst().score());
    }

    @Test
    void rank_oneBestMatch_staysAsItIs() {
        var ranked = InstrumentCandidates.rank(List.of(ALTHORN), null);

        assertFalse(ranked.ambiguous());
        assertEquals(List.of(ALTHORN), ranked.candidates());
    }

    private static InstrumentationAnalyzerResult part(String name, String label, String transposition) {
        return new InstrumentationAnalyzerResult(name, label, null, transposition, null, null);
    }
}
