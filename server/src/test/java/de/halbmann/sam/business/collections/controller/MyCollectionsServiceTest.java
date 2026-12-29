package de.halbmann.sam.business.collections.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import de.halbmann.sam.api.entity.ensembles.CoverageSnapshotSummary;
import de.halbmann.sam.api.entity.ensembles.CoverageStatus;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** How many pieces of the next concert lack a required voice: a number only when all are known. */
class MyCollectionsServiceTest {

    private static final UUID FIRST = UUID.randomUUID();
    private static final UUID SECOND = UUID.randomUUID();

    @Test
    void countsTheIncompletePieces() {
        Map<UUID, CoverageSnapshotSummary> coverage =
                Map.of(FIRST, summary(CoverageStatus.INCOMPLETE), SECOND, summary(CoverageStatus.COMPLETE));

        assertEquals(1, MyCollectionsService.incompletePieces(List.of(FIRST, SECOND), coverage));
    }

    @Test
    void aPieceWithoutCoverage_doesNotCountAsComplete() {
        Map<UUID, CoverageSnapshotSummary> coverage = Map.of(FIRST, summary(CoverageStatus.COMPLETE));

        assertNull(MyCollectionsService.incompletePieces(List.of(FIRST, SECOND), coverage));
    }

    @Test
    void aPiecePlayedTwice_isKnownOnce() {
        Map<UUID, CoverageSnapshotSummary> coverage = Map.of(FIRST, summary(CoverageStatus.COMPLETE));

        assertEquals(0, MyCollectionsService.incompletePieces(List.of(FIRST, FIRST), coverage));
    }

    @Test
    void unknownWithoutCoverageOrPieces() {
        assertNull(MyCollectionsService.incompletePieces(List.of(FIRST), Map.of()));
        assertNull(MyCollectionsService.incompletePieces(List.of(), Map.of()));
    }

    private static CoverageSnapshotSummary summary(CoverageStatus status) {
        CoverageSnapshotSummary summary = new CoverageSnapshotSummary();
        summary.setStatus(status);
        return summary;
    }
}
