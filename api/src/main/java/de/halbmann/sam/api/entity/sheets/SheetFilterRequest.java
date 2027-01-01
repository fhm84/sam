package de.halbmann.sam.api.entity.sheets;

import de.halbmann.sam.api.entity.shared.PaginationRequest;
import jakarta.ws.rs.QueryParam;
import java.util.List;
import lombok.Getter;
import lombok.Setter;

/**
 * Filter and pagination parameters for the sheet music list endpoint. Extends
 * {@link PaginationRequest} with full-text search ({@code q}), field-specific filters (title,
 * composer, genre, first-letter prefix, tags, difficulty, duration), the caller's favourites, and an
 * optional ensemble context for attaching coverage snapshots to each result and filtering by them.
 */
@Getter
@Setter
public class SheetFilterRequest extends PaginationRequest {

    /**
     * For "generic" search/query
     */
    @QueryParam("q")
    private String query;

    /**
     * Search by title
     */
    @QueryParam("title")
    private String title;

    /**
     * Search by composer
     */
    @QueryParam("composer")
    private String composer;

    /**
     * Filter by genre
     */
    @QueryParam("genre")
    private String genre;

    /**
     * Filter by first letter of title (case-insensitive prefix)
     */
    @QueryParam("titleStartsWith")
    private String titleStartsWith;

    /**
     * Only the caller's own favourites ({@code true}) or only the others ({@code false}).
     */
    @QueryParam("favorite")
    private Boolean favorite;

    /**
     * Ensemble context — when set, coverage snapshots are attached to each result, and {@code
     * coverageStatus} and {@code hasIssues} look at this ensemble's coverage.
     */
    @QueryParam("ensemble")
    private String ensemble;

    /**
     * How well the {@code ensemble} covers the sheet, repeatable (one of these): {@code COMPLETE},
     * {@code PLAYABLE} or {@code INCOMPLETE}. Without an ensemble it fails with 400.
     */
    @QueryParam("coverageStatus")
    private List<String> coverageStatuses;

    /**
     * Only the sheets with ({@code true}) or without ({@code false}) an issue: a part whose printed
     * copy is damaged or lost, or, with an {@code ensemble}, an incomplete coverage.
     */
    @QueryParam("hasIssues")
    private Boolean hasIssues;

    /**
     * Filter to sheets carrying these exact tags, repeatable; see {@code tagMatch}.
     */
    @QueryParam("tag")
    private List<String> tags;

    /**
     * Whether a sheet needs one of the tags ({@code ANY}, the default) or every one ({@code ALL}).
     */
    @QueryParam("tagMatch")
    private String tagMatch;

    /**
     * Difficulty levels, repeatable (one of these), e.g. {@code EASY}.
     */
    @QueryParam("difficulty")
    private List<String> difficulties;

    /**
     * Shortest duration in seconds, included. Sheets without a duration are left out.
     */
    @QueryParam("durationMin")
    private Integer durationMin;

    /**
     * Longest duration in seconds, included. Sheets without a duration are left out.
     */
    @QueryParam("durationMax")
    private Integer durationMax;

    /**
     * Only the sheets not played on this day or later ({@code 2025-01-31}), never played ones
     * included; with an {@code ensemble}, only its concerts count. Past setlists are the concerts.
     */
    @QueryParam("notPlayedSince")
    private String notPlayedSince;

    /**
     * Number of parts a sheet must have for an instrument, repeatable and all ANDed together. Format
     * {@code <instrumentId>:<comparison>:<parts>} with comparison {@code EQ}, {@code NEQ}, {@code LT},
     * {@code LTE}, {@code GT} or {@code GTE}: {@code HORN_F:EQ:4} is "exactly 4 horn parts",
     * {@code OBOE:EQ:0} "no oboe". Values that don't parse or name an unknown instrument fail with 400.
     */
    @QueryParam("partCount")
    private List<String> partCounts;
}
