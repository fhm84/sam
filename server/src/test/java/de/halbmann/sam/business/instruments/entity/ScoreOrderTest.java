package de.halbmann.sam.business.instruments.entity;

import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.api.entity.instruments.InstrumentFamily;
import de.halbmann.sam.api.entity.instruments.InstrumentTransposing;
import de.halbmann.sam.api.entity.instruments.ScoreSection;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class ScoreOrderTest {

    @Test
    void aWindBandStandsInScoreOrder() {
        assertOrder(
                instrument("Direktion", "C"),
                instrument("Piccolo-Flöte", "C"),
                instrument("Flöte", "C"),
                instrument("Oboe", "C"),
                instrument("Fagott", "C"),
                instrument("Klarinette", "Eb"),
                instrument("Klarinette", "Bb"),
                instrument("Bass-Klarinette", "Bb"),
                instrument("Alt-Saxophon", "Eb"),
                instrument("Tenor-Saxophon", "Bb"),
                instrument("Bariton-Saxophon", "Eb"),
                instrument("Flügelhorn", "Bb"),
                instrument("Trompete", "Bb"),
                instrument("Horn", "F"),
                instrument("Horn", "Eb"),
                instrument("Tenorhorn", "Bb"),
                instrument("Bariton", "C"),
                instrument("Bariton", "Bb"),
                instrument("Posaune", "C"),
                instrument("Posaune", "Bb"),
                instrument("Bass", "C"),
                instrument("Pauken", "C"),
                instrument("Schlagzeug", "C"),
                instrument("Akkordeon", "C"),
                instrument("E-Bass", "C"),
                instrument("Gesang", "C"),
                instrument("Alphorn", "F"),
                instrument("Zither", null));
    }

    @Test
    void theCataloguePositionPutsAnInstrumentBetweenOthersOfItsSection() {
        InstrumentEntity alphorn = instrument("Alphorn", "F");
        alphorn.setFamily(InstrumentFamily.BRASS);
        // Between flugelhorn (20) and cornet (30)
        alphorn.setCatalogPosition(25);
        assertOrder(
                instrument("Fagott", "C"),
                instrument("Flügelhorn", "Bb"),
                alphorn,
                instrument("Kornett", "Bb"),
                instrument("Pauken", "C"));
    }

    @Test
    void anUnknownInstrumentStandsAtTheEndOfItsFamily() {
        InstrumentEntity alphorn = instrument("Alphorn", "F");
        alphorn.setFamily(InstrumentFamily.BRASS);
        assertOrder(instrument("Bass", "C"), alphorn, instrument("Pauken", "C"));
    }

    @ParameterizedTest
    @CsvSource({
        "Trombone,,BRASS",
        "Alto Saxophone,,WOODWIND",
        "Bass,,BRASS",
        "Bass,STRING,STRING",
        "Partitur,OTHER,SCORE",
        "Theremin,,OTHER",
        "Theremin,OTHER,OTHER",
        "Theremin,KEYBOARD,KEYBOARD"
    })
    void theSectionIsTheFamilysElseTheOneTheNameIsKnownFor(
            final String name, final InstrumentFamily family, final ScoreSection expected) {
        InstrumentEntity instrument = instrument(name, null);
        instrument.setFamily(family);
        assertEquals(expected, ScoreOrder.section(instrument));
    }

    private static void assertOrder(final InstrumentEntity... expected) {
        List<InstrumentEntity> instruments = new ArrayList<>(List.of(expected));
        Collections.shuffle(instruments, new Random(7));
        instruments.sort(ScoreOrder.comparator());
        assertEquals(labels(List.of(expected)), labels(instruments));
    }

    private static List<String> labels(final List<InstrumentEntity> instruments) {
        return instruments.stream().map(InstrumentEntity::label).toList();
    }

    private static InstrumentEntity instrument(final String name, final String transposition) {
        InstrumentEntity instrument = new InstrumentEntity();
        instrument.setId((name + "_" + transposition).toUpperCase(java.util.Locale.ROOT));
        instrument.setName(name);
        instrument.setTransposition(InstrumentTransposing.fromString(transposition));
        return instrument;
    }
}
