package de.halbmann.sam.business.ensembles.controller;

import com.fasterxml.jackson.core.type.TypeReference;
import de.halbmann.sam.api.entity.ensembles.CoverageResult;
import de.halbmann.sam.api.entity.ensembles.CoverageSnapshotSummary;
import de.halbmann.sam.api.entity.ensembles.EnsembleCoverageStatus;
import de.halbmann.sam.api.entity.ensembles.VoiceCoverageDetail;
import de.halbmann.sam.business.ensembles.boundary.CoverageSnapshotRepository;
import de.halbmann.sam.business.ensembles.boundary.EnsembleRepository;
import de.halbmann.sam.business.ensembles.entity.CoverageSnapshotEntity;
import de.halbmann.sam.business.ensembles.entity.EnsembleEntity;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import io.quarkus.narayana.jta.QuarkusTransaction;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.json.bind.Jsonb;
import jakarta.transaction.Transactional;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.Callable;
import java.util.concurrent.locks.ReentrantLock;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@ApplicationScoped
@Transactional
public class CoverageSnapshotService {

    @Inject
    EnsembleRepository ensembleRepository;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    CoverageEvaluationService coverageEvaluationService;

    @Inject
    CoverageSnapshotRepository coverageSnapshotRepository;

    @Inject
    Jsonb jsonb;

    /** Sheets evaluated in one transaction; a sheet being saved waits for one such batch at most. */
    private static final int BATCH_SIZE = 10;

    /**
     * Held from reading the sheets and voices until their snapshots are committed. Without it, an
     * evaluation that has read the old parts could overwrite the result of one that read the new ones.
     */
    private final ReentrantLock writing = new ReentrantLock(true);

    /**
     * Evaluates every sheet for the ensemble. {@link CoverageUpdates} does it after each change, so
     * calling it by hand only rebuilds what should be there already.
     */
    @Transactional(Transactional.TxType.NOT_SUPPORTED)
    public EnsembleCoverageStatus compute(final String ensembleId) {
        final UUID id = UUID.fromString(ensembleId);
        QuarkusTransaction.requiringNew().run(() -> ensembleRepository.require(id));
        return computeIfPresent(id);
    }

    /**
     * As {@link #compute}, but an ensemble that is gone is no error. One without voices has no
     * coverage: what is left from before its last voice was removed goes.
     */
    @Transactional(Transactional.TxType.NOT_SUPPORTED)
    EnsembleCoverageStatus computeIfPresent(final UUID ensembleId) {
        // Every sheet: coverage answers "can the ensemble play it" for the whole archive
        final List<UUID> sheetIds = QuarkusTransaction.requiringNew().call(sheetRepository::findAllIds);
        int computed = 0;
        for (int from = 0; from < sheetIds.size(); from += BATCH_SIZE) {
            final List<UUID> batch = sheetIds.subList(from, Math.min(from + BATCH_SIZE, sheetIds.size()));
            computed += write(() -> computeBatch(ensembleId, batch));
        }

        final int sheetCount = computed;
        log.atInfo().log(() -> "computed coverage of " + sheetCount + " sheets for ensemble " + ensembleId);
        EnsembleCoverageStatus status = new EnsembleCoverageStatus();
        status.setSheetCount(sheetCount);
        status.setComputedAt(Instant.now());
        return status;
    }

    private int computeBatch(final UUID ensembleId, final List<UUID> sheetIds) {
        final EnsembleEntity ensemble =
                ensembleRepository.findByIdOptional(ensembleId).orElse(null);
        if (ensemble == null || ensemble.getVoices().isEmpty()) {
            coverageSnapshotRepository.deleteByEnsemble(ensembleId);
            return 0;
        }
        final List<SheetMusicEntity> sheets = sheetRepository.findInOrder(sheetIds, SheetMusicEntity::getId);
        sheets.forEach(sheet -> store(sheet, ensemble));
        return sheets.size();
    }

    /** Evaluates the sheet for every ensemble that has voices; nothing when it is gone. */
    @Transactional(Transactional.TxType.NOT_SUPPORTED)
    void computeForSheet(final UUID sheetId) {
        write(() -> {
            final SheetMusicEntity sheet =
                    sheetRepository.findByIdOptional(sheetId).orElse(null);
            if (sheet == null) {
                return 0;
            }
            final List<EnsembleEntity> ensembles = ensembleRepository.listAll().stream()
                    .filter(ensemble -> !ensemble.getVoices().isEmpty())
                    .toList();
            ensembles.forEach(ensemble -> store(sheet, ensemble));
            return ensembles.size();
        });
    }

    private int write(final Callable<Integer> evaluation) {
        writing.lock();
        try {
            return QuarkusTransaction.requiringNew().call(evaluation);
        } finally {
            writing.unlock();
        }
    }

    private void store(final SheetMusicEntity sheet, final EnsembleEntity ensemble) {
        final CoverageResult result = coverageEvaluationService.evaluate(sheet, ensemble);
        coverageSnapshotRepository.upsert(ensemble, sheet, result, serializeDetails(result.getDetails()));
    }

    public Optional<EnsembleCoverageStatus> getStatus(final String ensembleId) {
        final List<CoverageSnapshotEntity> snapshots =
                coverageSnapshotRepository.findByEnsemble(UUID.fromString(ensembleId));
        if (snapshots.isEmpty()) {
            return Optional.empty();
        }
        EnsembleCoverageStatus status = new EnsembleCoverageStatus();
        status.setSheetCount(snapshots.size());
        status.setComputedAt(snapshots.stream()
                .map(CoverageSnapshotEntity::getLastUpdate)
                .map(lastUpdate -> lastUpdate.toInstant(ZoneOffset.UTC))
                .filter(Objects::nonNull)
                .max(Comparator.naturalOrder())
                .orElse(null));
        return Optional.of(status);
    }

    /**
     * Sheets whose coverage for the ensemble is {@code INCOMPLETE}, worst score first. Empty when
     * no snapshot has been computed yet.
     */
    public List<SheetMusicEntity> findIncompleteSheets(UUID ensembleId, int limit) {
        return coverageSnapshotRepository.findIncompleteByEnsemble(ensembleId, limit).stream()
                .map(CoverageSnapshotEntity::getSheet)
                .toList();
    }

    public Map<UUID, CoverageSnapshotSummary> findSummaries(UUID ensembleId, List<UUID> sheetIds) {
        return coverageSnapshotRepository.findByEnsembleAndSheets(ensembleId, sheetIds).stream()
                .collect(Collectors.toMap(e -> e.getSheet().getId(), this::toSummary));
    }

    private CoverageSnapshotSummary toSummary(CoverageSnapshotEntity entity) {
        CoverageSnapshotSummary summary = new CoverageSnapshotSummary();
        summary.setCoverageScore(entity.getScore());
        summary.setStatus(entity.getStatus());
        summary.setMissingRequired(entity.isMissingRequired());
        summary.setComputedAt(entity.getLastUpdate().toInstant(ZoneOffset.UTC));
        summary.setDetails(deserializeDetails(entity.getDetails()));
        return summary;
    }

    private String serializeDetails(List<VoiceCoverageDetail> details) {
        return jsonb.toJson(details);
    }

    private List<VoiceCoverageDetail> deserializeDetails(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        return jsonb.fromJson(json, new TypeReference<List<VoiceCoverageDetail>>() {}.getType());
    }
}
