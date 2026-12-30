package de.halbmann.sam.business.ensembles.boundary;

import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.api.entity.ensembles.CoverageResult;
import de.halbmann.sam.business.ensembles.entity.CoverageSnapshotEntity;
import de.halbmann.sam.business.ensembles.entity.EnsembleEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import io.quarkus.test.TestTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * The driver hands the server's time zone to each database session, and {@code now()} follows it.
 * The columns have no time zone and are read as UTC, so the query has to write UTC in any session.
 */
@QuarkusTest
class CoverageSnapshotTimeZoneTest {

    @Inject
    EntityManager em;

    @Inject
    CoverageSnapshotRepository repository;

    @Test
    @TestTransaction
    void writesUtcWhateverTheSessionsTimeZone() {
        em.createNativeQuery("SET LOCAL TIME ZONE 'Asia/Tokyo'").executeUpdate();
        EnsembleEntity ensemble = new EnsembleEntity();
        ensemble.setName("Time zone " + UUID.randomUUID());
        em.persist(ensemble);
        SheetMusicEntity sheet = new SheetMusicEntity();
        sheet.setTitle("Time zone " + UUID.randomUUID());
        sheet.refreshFingerprint();
        em.persist(sheet);
        em.flush();

        CoverageResult result = new CoverageResult();
        result.setCoverageScore(1.0);
        repository.upsert(ensemble, sheet, result, "[]");
        CoverageSnapshotEntity inserted = read(ensemble, sheet);
        assertIsNow(inserted.getCreated());
        assertIsNow(inserted.getLastUpdate());

        em.clear();
        repository.upsert(ensemble, sheet, result, "[]");
        assertIsNow(read(ensemble, sheet).getLastUpdate());
    }

    private CoverageSnapshotEntity read(final EnsembleEntity ensemble, final SheetMusicEntity sheet) {
        return repository
                .findByEnsembleAndSheet(ensemble.getId(), sheet.getId())
                .orElseThrow();
    }

    private static void assertIsNow(final LocalDateTime utc) {
        Duration off = Duration.between(utc, LocalDateTime.now(ZoneOffset.UTC)).abs();
        assertTrue(off.compareTo(Duration.ofMinutes(5)) < 0, () -> utc + " is off by " + off);
    }
}
