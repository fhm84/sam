package de.halbmann.sam.business.ensembles.controller;

import de.halbmann.sam.api.entity.ensembles.CoverageCounts;
import de.halbmann.sam.api.entity.ensembles.CoverageStatus;
import de.halbmann.sam.api.entity.ensembles.NearCompleteSheet;
import de.halbmann.sam.api.entity.ensembles.VoiceGap;
import de.halbmann.sam.api.entity.ensembles.VoiceRecommendation;
import de.halbmann.sam.api.entity.ensembles.VoiceRecommendation.Voice;
import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.business.ensembles.boundary.CoverageSnapshotRepository;
import de.halbmann.sam.business.ensembles.boundary.CoverageSnapshotRepository.BlockedSheets;
import de.halbmann.sam.business.ensembles.boundary.CoverageSnapshotRepository.VoiceGapCount;
import de.halbmann.sam.business.ensembles.boundary.EnsembleRepository;
import de.halbmann.sam.business.ensembles.entity.EnsembleVoiceEntity;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** What the coverage snapshots say about an ensemble's whole archive: how much it can play, and what is missing. */
@ApplicationScoped
@Transactional
public class CoverageReportService {

    /** Of single voices and of pairs, each. */
    private static final int RECOMMENDATIONS = 3;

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

    /**
     * The voices that would make the most pieces playable: the best single ones, then the best pairs.
     * One without an instrument is left out, as no part could cover it.
     */
    public List<VoiceRecommendation> recommendations(final String ensembleId) {
        var ensemble = ensembleRepository.require(ensembleId);
        return recommend(
                ensemble.getVoices().stream()
                        .filter(voice -> !voice.getOptions().isEmpty())
                        .map(voice -> new Voice(voice.getId(), voice.getLabel()))
                        .toList(),
                snapshotRepository.countBlockedByUpToTwo(ensemble.getId()));
    }

    static List<VoiceRecommendation> recommend(final List<Voice> voices, final List<BlockedSheets> blocked) {
        List<Voice> missing = voices.stream()
                .filter(voice ->
                        blocked.stream().anyMatch(sheets -> sheets.voiceIds().contains(voice.getVoiceId())))
                .sorted(Comparator.comparing(Voice::getVoiceLabel))
                .toList();
        List<VoiceRecommendation> singles = new ArrayList<>();
        List<VoiceRecommendation> pairs = new ArrayList<>();
        for (int i = 0; i < missing.size(); i++) {
            VoiceRecommendation first = recommendation(blocked, missing.get(i));
            singles.add(first);
            for (int j = i + 1; j < missing.size(); j++) {
                VoiceRecommendation second = recommendation(blocked, missing.get(j));
                VoiceRecommendation pair = recommendation(blocked, missing.get(i), missing.get(j));
                // Otherwise one of the two does it alone
                if (pair.getPlayableCount() > Math.max(first.getPlayableCount(), second.getPlayableCount())) {
                    pairs.add(pair);
                }
            }
        }
        return Stream.concat(best(singles), best(pairs)).toList();
    }

    /** The voices, with the pieces that lack no required voice but these. */
    private static VoiceRecommendation recommendation(final List<BlockedSheets> blocked, final Voice... voices) {
        Set<UUID> ids = Stream.of(voices).map(Voice::getVoiceId).collect(Collectors.toSet());
        long playable = blocked.stream()
                .filter(sheets -> ids.containsAll(sheets.voiceIds()))
                .mapToLong(BlockedSheets::sheets)
                .sum();
        return new VoiceRecommendation(List.of(voices), playable);
    }

    private static Stream<VoiceRecommendation> best(final List<VoiceRecommendation> recommendations) {
        return recommendations.stream()
                .filter(recommendation -> recommendation.getPlayableCount() > 0)
                .sorted(Comparator.comparingLong(VoiceRecommendation::getPlayableCount)
                        .reversed())
                .limit(RECOMMENDATIONS);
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
