package de.halbmann.sam.business.ensembles.controller;

import de.halbmann.sam.api.entity.ensembles.CoverageCounts;
import de.halbmann.sam.api.entity.ensembles.CoverageStatus;
import de.halbmann.sam.api.entity.ensembles.NearCompleteSheet;
import de.halbmann.sam.api.entity.ensembles.VoiceGap;
import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.business.ensembles.boundary.CoverageSnapshotRepository;
import de.halbmann.sam.business.ensembles.boundary.CoverageSnapshotRepository.VoiceGapCount;
import de.halbmann.sam.business.ensembles.boundary.EnsembleRepository;
import de.halbmann.sam.business.ensembles.entity.EnsembleVoiceEntity;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** What the coverage snapshots say about an ensemble's whole archive: how much it can play, and what is missing. */
@ApplicationScoped
@Transactional
public class CoverageReportService {

    @Inject
    EnsembleRepository ensembleRepository;

    @Inject
    CoverageSnapshotRepository snapshotRepository;

    public CoverageCounts counts(final String ensembleId) {
        Map<CoverageStatus, Long> byStatus = snapshotRepository.countByStatus(
                ensembleRepository.require(ensembleId).getId());
        CoverageCounts counts = new CoverageCounts();
        counts.setComplete(byStatus.getOrDefault(CoverageStatus.COMPLETE, 0L));
        counts.setPlayable(byStatus.getOrDefault(CoverageStatus.PLAYABLE, 0L));
        counts.setIncomplete(byStatus.getOrDefault(CoverageStatus.INCOMPLETE, 0L));
        counts.setTotal(byStatus.values().stream().mapToLong(Long::longValue).sum());
        return counts;
    }

    /** Every voice, the most often missing first; among equals the one that would help most. */
    public List<VoiceGap> gaps(final String ensembleId) {
        var ensemble = ensembleRepository.require(ensembleId);
        Map<UUID, VoiceGapCount> counts = snapshotRepository.countVoiceGaps(ensemble.getId());
        return ensemble.getVoices().stream()
                .map(voice -> toGap(voice, counts.getOrDefault(voice.getId(), VoiceGapCount.NONE)))
                .sorted(Comparator.comparingLong(VoiceGap::getMissingCount)
                        .thenComparingLong(VoiceGap::getOnlyGapCount)
                        .reversed()
                        .thenComparing(VoiceGap::getVoiceLabel))
                .toList();
    }

    /** The pieces that lack one required voice; with {@code voiceId} those that lack this one. */
    public PaginatedResponse<NearCompleteSheet> nearComplete(
            final String ensembleId, final UUID voiceId, final PaginationRequest pagination) {
        UUID id = ensembleRepository.require(ensembleId).getId();
        PaginatedEntities<NearCompleteSheet> sheets =
                snapshotRepository.findNearComplete(id, voiceId, pagination.getPage(), pagination.getSize());
        return PaginatedResponse.of(sheets.data(), pagination.getPage(), sheets.totalCount());
    }

    private static VoiceGap toGap(final EnsembleVoiceEntity voice, final VoiceGapCount count) {
        VoiceGap gap = new VoiceGap();
        gap.setVoiceId(voice.getId());
        gap.setVoiceLabel(voice.getLabel());
        gap.setRequired(voice.isRequired());
        gap.setWithoutOptions(voice.getOptions().isEmpty());
        gap.setMissingCount(count.missing());
        gap.setOnlyGapCount(count.onlyGap());
        return gap;
    }
}
