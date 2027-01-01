package de.halbmann.sam.assistant.controller;

import de.halbmann.sam.api.entity.ensembles.CoverageSnapshotSummary;
import de.halbmann.sam.api.entity.ensembles.CoverageStatus;
import de.halbmann.sam.api.entity.sheets.Genre;
import de.halbmann.sam.business.collections.boundary.Performances;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository.SheetPerformance;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.ensembles.controller.CoverageSnapshotService;
import de.halbmann.sam.business.sheets.boundary.SheetFilter;
import de.halbmann.sam.business.sheets.boundary.SheetFilter.NotPlayedFilter;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.sam.security.SheetAccessPolicy;
import dev.langchain4j.agent.tool.Tool;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Tool for the AI setlist assistant to search the real repertoire. Only sheets with
 * {@code COMPLETE} or {@code PLAYABLE} coverage for the request's ensemble are returned — the LLM never
 * sees or picks sheets the ensemble cannot actually perform, and it never chooses which ensemble
 * to search against (see {@link SetlistAssistantContext}). Every served sheet ID is recorded in
 * the request context so the final suggestions can be validated against what the tool actually
 * returned.
 */
@ApplicationScoped
public class SetlistCandidateTool {

    private static final int MAX_RESULTS = 20;

    /** How many of a piece's latest concerts the model gets to see. */
    private static final int MAX_PERFORMANCES = 10;

    @Inject
    SetlistAssistantContext context;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    CoverageSnapshotService coverageSnapshotService;

    @Inject
    SheetCollectionService collectionService;

    @Inject
    SheetAccessPolicy sheetAccessPolicy;

    @Tool("""
            Search the archive's repertoire for pieces playable by the ensemble this setlist belongs
            to. All parameters are optional filters — pass an empty string to skip one. genre must
            match a known genre name (e.g. MARCH, OVERTURE, POLKA) or be left empty. maxDurationMinutes
            limits results to pieces no longer than that many minutes. tags is a comma-separated list;
            a sheet matches if it has ANY of the given tags. notPlayedSince is a day like 2025-01-31: only
            pieces this ensemble did not play on that day or later, including pieces never played.
            Returns up to 20 results ordered by title, each with id, title, composer, genre, difficulty,
            duration in minutes, coverage status, and the latest concerts this ensemble played it at (up
            to 10, date and name, the latest first; "never" if no past concert has it).
            Only COMPLETE or PLAYABLE sheets are returned — sheets the ensemble cannot actually perform
            (INCOMPLETE coverage) are excluded automatically, so every result here is a safe pick.
            """)
    public String searchRepertoire(String genre, String maxDurationMinutes, String tags, String notPlayedSince) {
        UUID ensembleId = context.getEnsembleId();
        if (ensembleId == null) {
            return "No ensemble is configured for this setlist; cannot evaluate playability.";
        }

        // As the caller sees them: a concert's name must not reach them through the model (ADR-0025)
        Performances performances = collectionService.performances(ensembleId);
        NotPlayedFilter notPlayed = null;
        if (notPlayedSince != null && !notPlayedSince.isBlank()) {
            try {
                notPlayed = new NotPlayedFilter(LocalDate.parse(notPlayedSince.trim()), performances);
            } catch (DateTimeParseException e) {
                // Left out silently, the model would take played pieces for ones that weren't
                return "notPlayedSince must be a day like 2025-01-31; search again.";
            }
        }
        SheetFilter filter = SheetFilter.builder()
                .ensembleId(ensembleId)
                .coverage(Set.of(CoverageStatus.COMPLETE, CoverageStatus.PLAYABLE))
                .genre(parseGenre(genre))
                .maxDuration(parseMaxDuration(maxDurationMinutes))
                .tags(parseTags(tags))
                .notPlayed(notPlayed)
                .build();

        var playable = sheetRepository.findAiAssistantCandidates(filter, sheetAccessPolicy.reader(), MAX_RESULTS);
        if (playable.isEmpty()) {
            return "No playable sheets matched these filters.";
        }

        List<UUID> sheetIds = playable.stream().map(SheetMusicEntity::getId).toList();
        context.recordServedSheetIds(sheetIds);

        Map<UUID, CoverageSnapshotSummary> coverage = coverageSnapshotService.findSummaries(ensembleId, sheetIds);
        Map<UUID, List<SheetPerformance>> played = collectionService.findPerformances(sheetIds, performances);

        return playable.stream()
                .map(s -> formatCandidate(s, coverage.get(s.getId()), played.getOrDefault(s.getId(), List.of())))
                .collect(Collectors.joining("\n"));
    }

    private String formatCandidate(
            SheetMusicEntity s, CoverageSnapshotSummary coverage, List<SheetPerformance> performances) {
        return String.format(
                "id=%s, title=%s, composer=%s, genre=%s, difficulty=%s, durationMinutes=%s, coverage=%s, played=%s",
                s.getId(),
                s.getTitle(),
                Objects.requireNonNullElse(s.composerName(), "unknown"),
                s.getGenre() != null ? s.getGenre() : "unknown",
                s.getDifficultyLevel() != null ? s.getDifficultyLevel() : "unknown",
                s.getDuration() != null ? s.getDuration().toMinutes() : "unknown",
                coverage != null ? coverage.getStatus() : "unknown",
                formatPerformances(performances));
    }

    private static String formatPerformances(List<SheetPerformance> performances) {
        return performances.isEmpty()
                ? "never"
                : performances.stream()
                        .limit(MAX_PERFORMANCES)
                        .map(performance -> performance.date() + " (" + performance.setlist() + ")")
                        .collect(Collectors.joining("; "));
    }

    private Genre parseGenre(String genre) {
        if (genre == null || genre.isBlank()) {
            return null;
        }
        try {
            return Genre.valueOf(genre.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private Duration parseMaxDuration(String maxDurationMinutes) {
        if (maxDurationMinutes == null || maxDurationMinutes.isBlank()) {
            return null;
        }
        try {
            return Duration.ofMinutes(Long.parseLong(maxDurationMinutes.trim()));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private Set<String> parseTags(String tags) {
        if (tags == null || tags.isBlank()) {
            return Set.of();
        }
        // not Set.of(split(...)): the LLM may emit duplicates ("march,march"), which Set.of rejects
        return Arrays.stream(tags.split(","))
                .map(String::trim)
                .filter(t -> !t.isEmpty())
                .collect(Collectors.toSet());
    }
}
