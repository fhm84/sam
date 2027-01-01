package de.halbmann.sam.business.sheets.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.sheets.controller.PreferredParts.Preference;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class PreferredPartsTest {

    private static final String TRUMPET = "TRUMPET_BB";
    private static final String FLUGELHORN = "FLUGELHORN_BB";

    @ParameterizedTest
    @CsvSource(
            nullValues = "null",
            value = {
                "2., 2",
                "2, 2",
                "2nd, 2",
                "2nd Trumpet, 2",
                "Trumpet 2, 2",
                "1. Solo, 1",
                "1./2., 1 2",
                "1+2, 1 2",
                "Solo, ''",
                "'', ''",
                "null, ''",
                "12., ''",
                "0, ''",
            })
    void partNumbers_areTheNumbersInTheLabel(String label, String expected) {
        Set<Integer> numbers = Arrays.stream(expected.split(" "))
                .filter(number -> !number.isEmpty())
                .map(Integer::valueOf)
                .collect(Collectors.toSet());
        assertEquals(numbers, PreferredParts.numbersIn(label));
    }

    @Test
    void firstNumberThePieceHas_isChosen() {
        assertEquals(List.of("2."), trumpets(List.of("1.", "2.", "3."), List.of(2, 3, 1)));
        assertEquals(List.of("3."), trumpets(List.of("1.", "3."), List.of(2, 3, 1)));
        assertEquals(List.of("1."), trumpets(List.of("1.", "4."), List.of(2, 3, 1)));
    }

    @Test
    void noNumberFits_allPartsAreChosen() {
        assertEquals(List.of("1.", "2."), trumpets(List.of("1.", "2."), List.of(4)));
        assertEquals(List.of("Solo", ""), trumpets(List.of("Solo", ""), List.of(2)));
    }

    @Test
    void onlyPartOfTheInstrument_isChosen() {
        assertEquals(List.of(""), trumpets(List.of(""), List.of(2)));
        assertEquals(List.of("1."), trumpets(List.of("1."), List.of(2)));
    }

    @Test
    void severalPartsWithTheNumber_areAllChosen() {
        assertEquals(List.of("1.", "1. Solo"), trumpets(List.of("1.", "1. Solo", "2."), List.of(1)));
        assertEquals(List.of("1./2."), trumpets(List.of("1./2.", "3."), List.of(2)));
    }

    @Test
    void noPreference_allPartsAreChosen() {
        assertEquals(List.of("1.", "2."), trumpets(List.of("1.", "2."), List.of()));
        List<InstrumentationEntity> parts = parts(TRUMPET, "1.", "2.");
        assertEquals(parts, PreferredParts.choose(parts, List.of()));
    }

    @Test
    void severalSeatsOfAnInstrument_eachChoosesItsPart() {
        // One without a preference, and one whose number the piece doesn't have, don't bring all back
        assertEquals(
                List.of("1.", "2."),
                trumpets(List.of("1.", "2.", "3."), List.of(2), List.of(1, 3), List.of(), List.of(5)));
    }

    @Test
    void preference_countsForItsInstrumentOnly() {
        List<InstrumentationEntity> parts = IntStream.range(0, 2)
                .boxed()
                .flatMap(i -> parts(i == 0 ? TRUMPET : FLUGELHORN, "1.", "2.").stream())
                .toList();

        List<InstrumentationEntity> chosen = PreferredParts.choose(
                parts, List.of(new Preference(TRUMPET, List.of(2)), new Preference(FLUGELHORN, List.of())));

        assertEquals(List.of(parts.get(1), parts.get(2), parts.get(3)), chosen);
    }

    /** The labels of the chosen trumpet parts, for one seat per list of numbers. */
    @SafeVarargs
    private static List<String> trumpets(List<String> labels, List<Integer>... seats) {
        List<Preference> preferences = Arrays.stream(seats)
                .map(numbers -> new Preference(TRUMPET, numbers))
                .toList();
        return PreferredParts.choose(parts(TRUMPET, labels.toArray(String[]::new)), preferences).stream()
                .map(InstrumentationEntity::getPartLabel)
                .toList();
    }

    private static List<InstrumentationEntity> parts(String instrumentId, String... labels) {
        InstrumentEntity instrument = new InstrumentEntity();
        instrument.setId(instrumentId);
        return Arrays.stream(labels)
                .map(label -> {
                    InstrumentationEntity part = new InstrumentationEntity();
                    part.setInstrument(instrument);
                    part.setPartLabel(label);
                    return part;
                })
                .toList();
    }
}
