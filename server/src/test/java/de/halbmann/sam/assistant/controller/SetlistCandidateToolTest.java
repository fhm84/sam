package de.halbmann.sam.assistant.controller;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import de.halbmann.sam.api.entity.ensembles.CoverageSnapshotSummary;
import de.halbmann.sam.api.entity.ensembles.CoverageStatus;
import de.halbmann.sam.api.entity.sheets.Genre;
import de.halbmann.sam.business.collections.boundary.CollectionReader;
import de.halbmann.sam.business.collections.boundary.Performances;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository.SheetPerformance;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.ensembles.controller.CoverageSnapshotService;
import de.halbmann.sam.business.persons.entity.PersonEntity;
import de.halbmann.sam.business.sheets.boundary.SheetFilter;
import de.halbmann.sam.business.sheets.boundary.SheetReader;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.sam.security.SheetAccessPolicy;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.UnaryOperator;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class SetlistCandidateToolTest {

    @Mock
    SheetRepository sheetRepository;

    @Mock
    CoverageSnapshotService coverageSnapshotService;

    @Mock
    SetlistAssistantContext context;

    @Mock
    SheetCollectionService collectionService;

    @Mock
    SheetAccessPolicy sheetAccessPolicy;

    @InjectMocks
    SetlistCandidateTool tool;

    final UUID ensembleId = UUID.randomUUID();

    final Performances performances = new Performances(
            new CollectionReader(true, false, null, true, true, Set.of(), Set.of(), LocalDate.now()), ensembleId);

    private void anEnsemble() {
        when(context.getEnsembleId()).thenReturn(ensembleId);
        when(collectionService.performances(ensembleId)).thenReturn(performances);
    }

    /** What the tool looks for with these filters set; always what the ensemble can play. */
    private void verifySearch(UnaryOperator<SheetFilter.SheetFilterBuilder> filters) {
        SheetFilter expected = filters.apply(SheetFilter.builder()
                        .ensembleId(ensembleId)
                        .coverage(Set.of(CoverageStatus.COMPLETE, CoverageStatus.PLAYABLE)))
                .build();
        verify(sheetRepository).findAiAssistantCandidates(expected, SheetReader.WHOLE_ARCHIVE, 20);
    }

    private void found(SheetMusicEntity... sheets) {
        when(sheetAccessPolicy.reader()).thenReturn(SheetReader.WHOLE_ARCHIVE);
        when(sheetRepository.findAiAssistantCandidates(any(), any(), anyInt())).thenReturn(List.of(sheets));
    }

    @Test
    void noEnsembleConfigured_returnsMessage_withoutQueryingRepositories() {
        when(context.getEnsembleId()).thenReturn(null);

        String result = tool.searchRepertoire("", "", "", "");

        assertTrue(result.contains("No ensemble"));
        verifyNoInteractions(sheetRepository, coverageSnapshotService);
    }

    @Test
    void formatsCandidates_andRecordsServedSheetIds() {
        anEnsemble();
        SheetMusicEntity alpha = sheet("Alpha March");
        SheetMusicEntity beta = sheet("Beta Overture");
        found(alpha, beta);
        when(coverageSnapshotService.findSummaries(eq(ensembleId), anyList()))
                .thenReturn(Map.of(
                        alpha.getId(), summary(CoverageStatus.COMPLETE),
                        beta.getId(), summary(CoverageStatus.PLAYABLE)));
        when(collectionService.findPerformances(List.of(alpha.getId(), beta.getId()), performances))
                .thenReturn(Map.of(
                        alpha.getId(),
                        List.of(
                                new SheetPerformance(alpha.getId(), LocalDate.of(2026, 12, 6), "Advent"),
                                new SheetPerformance(alpha.getId(), LocalDate.of(2026, 7, 18), "Summer"))));

        String result = tool.searchRepertoire("", "", "", "");

        String[] lines = result.split("\n");
        assertTrue(lines[0].contains("Alpha March"));
        assertTrue(lines[0].endsWith("played=2026-12-06 (Advent); 2026-07-18 (Summer)"), lines[0]);
        assertTrue(lines[1].contains("Beta Overture"));
        assertTrue(lines[1].endsWith("played=never"), lines[1]);
        verifySearch(filter -> filter);
        verify(context).recordServedSheetIds(List.of(alpha.getId(), beta.getId()));
    }

    @Test
    void noMatches_returnsFriendlyMessage_andRecordsNothing() {
        anEnsemble();
        found();

        String result = tool.searchRepertoire("", "", "", "");

        assertEquals("No playable sheets matched these filters.", result);
        verify(context, never()).recordServedSheetIds(anyList());
        verifyNoInteractions(coverageSnapshotService);
    }

    @Test
    void duplicateAndEmptyTagSegments_areDedupedAndDropped_withoutCrashing() {
        anEnsemble();
        found();

        assertDoesNotThrow(() -> tool.searchRepertoire("", "", "march, march,,christmas", ""));

        verifySearch(filter -> filter.tags(Set.of("march", "christmas")));
    }

    @Test
    void genreAndDurationFilters_areParsedAndPassedToTheQuery() {
        anEnsemble();
        found();

        tool.searchRepertoire("march", "10", "", "");

        verifySearch(filter -> filter.genre(Genre.MARCH).maxDuration(Duration.ofMinutes(10)));
    }

    @Test
    void notPlayedSince_isTheEnsemblesOwn() {
        anEnsemble();
        found();

        tool.searchRepertoire("", "", "", " 2025-01-31 ");

        verifySearch(
                filter -> filter.notPlayed(new SheetFilter.NotPlayedFilter(LocalDate.of(2025, 1, 31), performances)));
    }

    @Test
    void aDayThatIsNone_isSaid_insteadOfSearchingWithoutIt() {
        anEnsemble();

        assertTrue(tool.searchRepertoire("", "", "", "last year").contains("2025-01-31"));

        verifyNoInteractions(sheetRepository);
    }

    private SheetMusicEntity sheet(String title) {
        SheetMusicEntity s = new SheetMusicEntity();
        s.setId(UUID.randomUUID());
        s.setTitle(title);
        PersonEntity composer = new PersonEntity();
        composer.setName("Test Composer");
        s.setComposer(composer);
        s.setDuration(Duration.ofMinutes(4));
        return s;
    }

    private CoverageSnapshotSummary summary(CoverageStatus status) {
        CoverageSnapshotSummary summary = new CoverageSnapshotSummary();
        summary.setStatus(status);
        return summary;
    }
}
