package de.halbmann.sam.business.sheets.boundary;

import de.halbmann.sam.api.entity.ensembles.CoverageStatus;
import de.halbmann.sam.api.entity.sheets.DifficultyLevel;
import de.halbmann.sam.api.entity.sheets.Genre;
import de.halbmann.sam.api.entity.sheets.PhysicalCondition;
import de.halbmann.sam.business.collections.boundary.Performances;
import de.halbmann.sam.business.shared.boundary.LikePatterns;
import de.halbmann.sam.business.sheets.entity.PartCountFilter;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import lombok.Builder;

/**
 * What a sheet has to meet to be in the list; all of it applies. The same for the plain list (JPQL)
 * and the full-text search (native SQL), so both narrow alike. A {@code null}, blank or empty value
 * restricts nothing.
 *
 * @param tags with {@code everyTag} the sheet carries all of them, otherwise at least one
 * @param minDuration shortest duration, included; sheets without a duration are out
 * @param maxDuration longest duration, included; sheets without a duration are out
 * @param ensembleId the ensemble that {@code coverage} and {@code hasIssues} look at
 * @param coverage how well that ensemble covers the sheet, one of these; needs {@code ensembleId}
 * @param hasIssues only the sheets with ({@code true}) or without ({@code false}) an issue: a damaged
 *     or lost part among those the reader reads, or, with an ensemble, a coverage that is incomplete
 */
@Builder
public record SheetFilter(
        String title,
        String composer,
        Genre genre,
        String titleStartsWith,
        Set<String> tags,
        boolean everyTag,
        Set<DifficultyLevel> difficulties,
        Duration minDuration,
        Duration maxDuration,
        UUID ensembleId,
        Set<CoverageStatus> coverage,
        Boolean hasIssues,
        FavoriteFilter favorites,
        NotPlayedFilter notPlayed,
        List<PartCountFilter> partCounts) {

    private static final Set<PhysicalCondition> BAD_CONDITIONS =
            Set.of(PhysicalCondition.DAMAGED, PhysicalCondition.LOST);

    public SheetFilter {
        tags = tags == null ? Set.of() : Set.copyOf(tags);
        difficulties = difficulties == null ? Set.of() : Set.copyOf(difficulties);
        coverage = coverage == null ? Set.of() : Set.copyOf(coverage);
        partCounts = partCounts == null ? List.of() : List.copyOf(partCounts);
        if (!coverage.isEmpty() && ensembleId == null) {
            throw new IllegalArgumentException("A coverage filter needs an ensemble");
        }
    }

    /**
     * Only the sheets that are ({@code favorite}) or aren't the favourites of the login {@code userId}.
     * Without a login, nothing is a favourite.
     */
    public record FavoriteFilter(String userId, boolean favorite) {}

    /**
     * Only the sheets without one of these performances on this day or later: never played ones, too.
     * With {@code null} for the day, only never played ones.
     */
    public record NotPlayedFilter(LocalDate since, Performances performances) {}

    /**
     * Where the two query languages differ: the names of what a condition reads, and the form of a
     * parameter's value. The rest of every condition is the same text.
     */
    private record Language(
            String composerName,
            String tags,
            String tag,
            String favorites,
            String parts,
            String partInstrument,
            String coverage,
            String coverageEnsemble,
            String setlistsWithSheet,
            Function<Object, Object> value) {}

    private static final Language JPQL = new Language(
            "s.composerName",
            "s.tags t",
            "t",
            "FavoriteEntity f",
            "InstrumentationEntity p WHERE p.sheet = s",
            "p.instrument.id",
            "CoverageSnapshotEntity c WHERE c.sheet = s",
            "c.ensemble.id",
            "SheetCollectionEntity sc JOIN sc.items i WHERE TREAT(i AS SheetCollectionItemEntity).sheet = s",
            Function.identity());

    private static final Language SQL = new Language(
            "s.composer_name",
            "sheet_music_tags t WHERE t.sheetMusicEntity_id = s.id",
            "t.tag",
            "user_favorites f",
            "instrumentations p WHERE p.sheet_id = s.id",
            "p.instrument_id",
            "coverage_snapshots c WHERE c.sheet_id = s.id",
            "c.ensemble_id",
            "sheet_collections sc JOIN sheet_collections_items si ON si.sheet_collections_id = sc.id"
                    + " JOIN collection_items i ON i.id = si.items_id WHERE i.sheet_id = s.id",
            SheetFilter::columnValue);

    /** The conditions in JPQL, for a query whose sheet is {@code s}; values go into {@code params}. */
    List<String> jpql(final SheetReader reader, final Map<String, Object> params) {
        return conditions(JPQL, reader, params);
    }

    /** {@link #jpql} in native SQL, for a query whose {@code sheets} row is {@code s}. */
    List<String> sql(final SheetReader reader, final Map<String, Object> params) {
        return conditions(SQL, reader, params);
    }

    /** Builds the conditions from fixed fragments; every value goes in as a bound parameter. */
    private List<String> conditions(
            final Language language, final SheetReader reader, final Map<String, Object> params) {
        final Conditions conditions = new Conditions(language, params);
        if (hasText(title)) {
            conditions.add("s.title = :title", "title", title);
        }
        if (hasText(composer)) {
            conditions.add(language.composerName() + " = :composer", "composer", composer);
        }
        if (genre != null) {
            conditions.add("s.genre = :genre", "genre", genre);
        }
        if (hasText(titleStartsWith)) {
            conditions.add(
                    "lower(s.title) LIKE :titlePrefix" + LikePatterns.ESCAPE_CLAUSE,
                    "titlePrefix",
                    LikePatterns.startsWith(titleStartsWith.toLowerCase(Locale.ROOT)));
        }
        if (!tags.isEmpty()) {
            addTags(conditions);
        }
        if (!difficulties.isEmpty()) {
            conditions.add("s.difficultyLevel IN (:difficulties)", "difficulties", difficulties);
        }
        if (minDuration != null) {
            conditions.add("s.duration >= :minDuration", "minDuration", minDuration);
        }
        if (maxDuration != null) {
            conditions.add("s.duration <= :maxDuration", "maxDuration", maxDuration);
        }
        if (!coverage.isEmpty()) {
            conditions.add(coverageIn(language, "coverage"), "coverage", coverage);
            conditions.bind("coverageEnsemble", ensembleId);
        }
        if (hasIssues != null) {
            conditions.add((hasIssues ? "" : "NOT ") + "(" + issues(conditions, reader) + ")");
        }
        if (favorites != null) {
            addFavorites(conditions);
        }
        if (notPlayed != null) {
            final Map<String, Object> performed = new HashMap<>();
            final String performance = notPlayed.performances().condition("sc.", performed);
            performed.forEach(conditions::bind);
            String since = "";
            if (notPlayed.since() != null) {
                since = " AND sc.date >= :notPlayedSince";
                conditions.bind("notPlayedSince", notPlayed.since());
            }
            conditions.add(
                    "NOT EXISTS (SELECT 1 FROM " + language.setlistsWithSheet() + since + " AND " + performance + ")");
        }
        addPartCounts(conditions);
        return conditions.texts;
    }

    private void addTags(final Conditions conditions) {
        final Language language = conditions.language;
        final String tagged = language.tags() + (language == SQL ? " AND " : " WHERE ") + language.tag();
        // Distinct: nothing in the schema keeps a tag from being on a sheet twice
        conditions.add(
                "(SELECT COUNT(DISTINCT " + language.tag() + ") FROM " + tagged + " IN (:tags)) >= :taggedWith",
                "tags",
                tags);
        conditions.bind("taggedWith", everyTag ? (long) tags.size() : 1L);
    }

    private String issues(final Conditions conditions, final SheetReader reader) {
        final List<String> issues = new ArrayList<>();
        // Substitutes and guests: of the parts they don't read, the filter tells nothing
        if (reader.readsAllParts() || !reader.partInstruments().isEmpty()) {
            conditions.bind("badConditions", BAD_CONDITIONS);
            String badParts = "p.physicalCondition IN (:badConditions)";
            if (!reader.readsAllParts()) {
                conditions.bind("readInstruments", reader.partInstruments());
                badParts += " AND " + conditions.language.partInstrument() + " IN (:readInstruments)";
            }
            issues.add("EXISTS (SELECT 1 FROM " + conditions.language.parts() + " AND " + badParts + ")");
        }
        if (ensembleId != null) {
            conditions.bind("coverageEnsemble", ensembleId);
            conditions.bind("incomplete", Set.of(CoverageStatus.INCOMPLETE));
            issues.add(coverageIn(conditions.language, "incomplete"));
        }
        return issues.isEmpty() ? "1 = 0" : String.join(" OR ", issues);
    }

    private static String coverageIn(final Language language, final String statuses) {
        return "EXISTS (SELECT 1 FROM " + language.coverage() + " AND " + language.coverageEnsemble()
                + " = :coverageEnsemble AND c.status IN (:" + statuses + "))";
    }

    private void addFavorites(final Conditions conditions) {
        if (favorites.userId() == null) {
            if (favorites.favorite()) {
                conditions.add("1 = 0");
            }
            return;
        }
        conditions.add(
                "s.id " + (favorites.favorite() ? "IN" : "NOT IN") + " (SELECT f.sheetId FROM "
                        + conditions.language.favorites() + " WHERE f.userId = :favoriteUser)",
                "favoriteUser",
                favorites.userId());
    }

    /**
     * One condition per filter: the number of the sheet's parts for the instrument, compared with the
     * filter's. {@code COUNT(*)}, not {@code COUNT(p)}: counting the id column would rule out an
     * index-only scan.
     */
    private void addPartCounts(final Conditions conditions) {
        int n = 0;
        for (PartCountFilter filter : partCounts) {
            final String instrument = "partInstrument" + n;
            final String parts = "partNumber" + n;
            n++;
            conditions.bind(instrument, filter.instrumentId());
            conditions.bind(parts, filter.parts());
            conditions.add("(SELECT COUNT(*) FROM " + conditions.language.parts() + " AND "
                    + conditions.language.partInstrument() + " = :" + instrument + ") "
                    + filter.comparison().operator() + " :" + parts);
        }
    }

    private static boolean hasText(final String value) {
        return value != null && !value.isBlank();
    }

    /** What a column holds for this value: native queries know none of the entities' converters. */
    private static Object columnValue(final Object value) {
        return switch (value) {
            case DifficultyLevel level -> (short) level.getGrade();
            case Enum<?> constant -> constant.name();
            case Duration duration -> duration.getSeconds();
            case Collection<?> values ->
                values.stream().map(SheetFilter::columnValue).toList();
            default -> value;
        };
    }

    /** The conditions collected so far, their parameters in the form {@code language} takes. */
    private record Conditions(Language language, Map<String, Object> params, List<String> texts) {

        Conditions(final Language language, final Map<String, Object> params) {
            this(language, params, new ArrayList<>());
        }

        void add(final String condition) {
            texts.add(condition);
        }

        void add(final String condition, final String param, final Object value) {
            texts.add(condition);
            bind(param, value);
        }

        void bind(final String param, final Object value) {
            params.put(param, language.value().apply(value));
        }
    }
}
