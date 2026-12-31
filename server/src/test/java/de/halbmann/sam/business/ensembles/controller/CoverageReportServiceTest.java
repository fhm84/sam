package de.halbmann.sam.business.ensembles.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.api.entity.ensembles.VoiceRecommendation;
import de.halbmann.sam.api.entity.ensembles.VoiceRecommendation.Voice;
import de.halbmann.sam.business.ensembles.boundary.CoverageSnapshotRepository.BlockedSheets;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

class CoverageReportServiceTest {

    private static final Voice BASS = voice("Bass");
    private static final Voice FLUTE = voice("Flute");
    private static final Voice HORN = voice("Horn");
    private static final Voice OBOE = voice("Oboe");
    private static final Voice TUBA = voice("Tuba");
    private static final List<Voice> VOICES = List.of(TUBA, OBOE, HORN, FLUTE, BASS);

    @Test
    void pairCountsWhatEachVoiceDoesAlone_andWhatTheyDoTogether() {
        assertEquals(
                List.of("Tuba 5", "Bass 2", "Bass+Tuba 11", "Horn+Tuba 6"),
                recommend(blocked(5, TUBA), blocked(2, BASS), blocked(4, BASS, TUBA), blocked(1, HORN, TUBA)));
    }

    @Test
    void pairThatHelpsNoMoreThanOneOfItsVoices_isLeftOut() {
        // Flute only helps together with the oboe, never with the tuba
        assertEquals(List.of("Tuba 5", "Flute+Oboe 1"), recommend(blocked(5, TUBA), blocked(1, FLUTE, OBOE)));
    }

    @Test
    void atMostThreeOfEach_theBestFirst() {
        assertEquals(
                List.of("Tuba 5", "Oboe 4", "Horn 3", "Oboe+Tuba 9", "Horn+Tuba 8", "Flute+Tuba 7"),
                recommend(blocked(1, BASS), blocked(2, FLUTE), blocked(3, HORN), blocked(4, OBOE), blocked(5, TUBA)));
    }

    @Test
    void voiceThatNoPartCanCover_neitherCountsNorHelps() {
        Voice withoutInstrument = voice("Drums");

        assertEquals(
                List.of("Tuba 1"),
                recommend(blocked(9, withoutInstrument), blocked(9, withoutInstrument, TUBA), blocked(1, TUBA)));
    }

    @Test
    void nothingMissing_nothingToRecommend() {
        assertEquals(List.of(), recommend());
    }

    private static List<String> recommend(BlockedSheets... blocked) {
        return CoverageReportService.recommend(VOICES, List.of(blocked)).stream()
                .map(CoverageReportServiceTest::describe)
                .toList();
    }

    private static String describe(VoiceRecommendation recommendation) {
        return recommendation.getVoices().stream().map(Voice::getVoiceLabel).collect(Collectors.joining("+")) + " "
                + recommendation.getPlayableCount();
    }

    private static Voice voice(String label) {
        return new Voice(UUID.randomUUID(), label);
    }

    private static BlockedSheets blocked(long sheets, Voice... voices) {
        return new BlockedSheets(
                Set.copyOf(Stream.of(voices).map(Voice::getVoiceId).toList()), sheets);
    }
}
