package de.halbmann.sam.business.sheets.boundary;

import static de.halbmann.sam.business.shared.boundary.QueryConditions.and;
import static de.halbmann.sam.business.shared.boundary.QueryConditions.where;

import de.halbmann.sam.api.entity.collections.CollectionType;
import de.halbmann.sam.api.entity.ensembles.CoverageStatus;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.api.entity.sheets.Genre;
import de.halbmann.sam.api.entity.sheets.SheetMatch;
import de.halbmann.sam.api.entity.sheets.TagCount;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.persons.entity.PersonEntity;
import de.halbmann.sam.business.shared.boundary.LikePatterns;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import de.halbmann.sam.business.shared.boundary.Paging;
import de.halbmann.sam.business.shared.boundary.UuidRepository;
import de.halbmann.sam.business.sheets.entity.PartCountFilter;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import jakarta.enterprise.context.ApplicationScoped;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.function.Function;

@ApplicationScoped
public class SheetRepository implements UuidRepository<SheetMusicEntity> {
    @Override
    public String entityName() {
        return "SheetMusic";
    }

    private static final Set<String> ALLOWED_SORT_FIELDS = Set.of(
            "title",
            "subtitle",
            "publisher",
            "publisherIpi",
            "originalBy",
            "genre",
            "style",
            "difficultyLevel",
            "duration",
            "yearOfComposition",
            "edition",
            "copyright",
            "rating",
            "iswc",
            "gemaWorkNumber",
            "additionalNotes");

    /** Explore view shelf thresholds. */
    private static final Duration QUICK_FILLER_MAX_DURATION =
            Duration.ofMinutes(3).plusSeconds(30);

    private static final Duration BIG_FINISH_MIN_DURATION = Duration.ofMinutes(5);

    private static final int RECENTLY_ADDED_WINDOW_DAYS = 30;

    private static final int CROWD_PLEASER_WINDOW_MONTHS = 12;

    /**
     * Optional filters that narrow a full-text search, mirroring the non-search list filters.
     * A {@code null} / blank value (or an empty criteria list) means "no restriction".
     */
    public record SearchFilters(
            Genre genre,
            String titleStartsWith,
            String tag,
            FavoriteFilter favorites,
            String composer,
            List<PartCountFilter> partCounts) {

        public SearchFilters {
            partCounts = partCounts == null ? List.of() : partCounts;
        }
    }

    /**
     * Only the sheets that are ({@code favorite}) or aren't the favourites of the login {@code userId}.
     * Without a login, nothing is a favourite.
     */
    public record FavoriteFilter(String userId, boolean favorite) {

        /** The condition on {@code sheetId} (a JPQL path or SQL column), or {@code null} for no restriction. */
        String condition(final String sheetId, final String favorites, final Map<String, Object> params) {
            if (userId == null) {
                return favorite ? "1 = 0" : null;
            }
            params.put("favoriteUser", userId);
            return sheetId + (favorite ? " IN " : " NOT IN ") + "(" + favorites + ")";
        }

        String jpql(final String sheetId, final Map<String, Object> params) {
            return condition(sheetId, "SELECT f.sheetId FROM FavoriteEntity f WHERE f.userId = :favoriteUser", params);
        }

        String sql(final String sheetId, final Map<String, Object> params) {
            return condition(sheetId, "SELECT f.sheetId FROM user_favorites f WHERE f.userId = :favoriteUser", params);
        }
    }

    /**
     * Number of parts the sheet {@code s} has for the instrument in the named parameter, in JPQL.
     * {@code COUNT(*)}, not {@code COUNT(p)}: counting the id column would rule out an index-only scan.
     */
    private static final String PART_COUNT_JPQL =
            "(SELECT COUNT(*) FROM InstrumentationEntity p WHERE p.sheet = s AND p.instrument.id = :%s)";

    /** {@link #PART_COUNT_JPQL} as native SQL, for the full-text search query. */
    private static final String PART_COUNT_SQL =
            "(SELECT count(*) FROM instrumentations p WHERE p.sheet_id = s.id AND p.instrument_id = :%s)";

    private static final String SEARCH_CTE = """
            WITH q AS (
                SELECT
                    plainto_tsquery('simple', :query) AS tsq,
                    :query AS raw,
                    dmetaphone(:query) AS phonetic
            )
            """;

    private static final String SEARCH_MATCH = """
            (
                  s.search_vector @@ q.tsq
               OR s.title % q.raw
               OR s.composer_name % q.raw
               OR s.composer_phonetic = q.phonetic
            )""";

    private static final String SEARCH_RANK = """
            (
                ts_rank(s.search_vector, q.tsq) * 0.70
              + similarity(s.title, q.raw) * 0.20
              + similarity(s.composer_name, q.raw) * 0.10
              + CASE
                    WHEN s.composer_phonetic = q.phonetic THEN 0.05
                    ELSE 0
                END
            )""";

    @SuppressWarnings("unchecked")
    public List<Object[]> searchSheets(
            final String query, final SearchFilters filters, final SheetReader reader, final int page, final int size) {
        Map<String, Object> params = new HashMap<>();
        String sql = SEARCH_CTE
                + """
                SELECT s.*,
                       -- metrics
                       ts_rank(s.search_vector, q.tsq)    AS fts_rank,
                       similarity(s.title, q.raw)         AS title_similarity,
                       similarity(s.composer_name, q.raw) AS composer_similarity,
                       (s.composer_phonetic = q.phonetic) AS phonetic_match,
                       -- final score
                """
                + SEARCH_RANK + " AS final_rank\n"
                + "FROM sheets s, q\n"
                + searchWhere(filters, reader, params)
                + "\nORDER BY " + SEARCH_RANK + " DESC, s.title, s.id";

        var nativeQuery = getEntityManager()
                .createNativeQuery(sql, "SheetWithMetrics")
                .setParameter("query", query)
                .setFirstResult(page * size)
                .setMaxResults(size);
        params.forEach(nativeQuery::setParameter);
        return nativeQuery.getResultList();
    }

    /** Total number of matches for {@link #searchSheets} with the same query and filters. */
    public long countSearchResults(final String query, final SearchFilters filters, final SheetReader reader) {
        Map<String, Object> params = new HashMap<>();
        String sql = SEARCH_CTE + "SELECT count(*) FROM sheets s, q\n" + searchWhere(filters, reader, params);
        var nativeQuery = getEntityManager().createNativeQuery(sql).setParameter("query", query);
        params.forEach(nativeQuery::setParameter);
        return ((Number) nativeQuery.getSingleResult()).longValue();
    }

    /** Builds the WHERE clause from fixed SQL fragments; every value goes in as a bound parameter. */
    private static String searchWhere(
            final SearchFilters filters, final SheetReader reader, final Map<String, Object> params) {
        List<String> conditions = new ArrayList<>();
        conditions.add(SEARCH_MATCH);
        if (filters.genre() != null) {
            conditions.add("s.genre = :genre");
            params.put("genre", filters.genre().name());
        }
        if (filters.titleStartsWith() != null && !filters.titleStartsWith().isBlank()) {
            conditions.add("lower(s.title) LIKE :titlePrefix" + LikePatterns.ESCAPE_CLAUSE);
            params.put(
                    "titlePrefix",
                    LikePatterns.startsWith(filters.titleStartsWith().toLowerCase(Locale.ROOT)));
        }
        if (filters.tag() != null && !filters.tag().isBlank()) {
            conditions.add(
                    "EXISTS (SELECT 1 FROM sheet_music_tags t WHERE t.sheetMusicEntity_id = s.id AND t.tag = :tag)");
            params.put("tag", filters.tag());
        }
        if (filters.favorites() != null) {
            String favorites = filters.favorites().sql("s.id", params);
            if (favorites != null) {
                conditions.add(favorites);
            }
        }
        if (filters.composer() != null && !filters.composer().isBlank()) {
            // composer_name is kept in sync with persons.name by a trigger (V1.0.1)
            conditions.add("s.composer_name = :composer");
            params.put("composer", filters.composer());
        }
        conditions.addAll(partCountConditions(filters.partCounts(), PART_COUNT_SQL, params));
        String readable = reader.sqlCondition("s.id", params);
        if (readable != null) {
            conditions.add(readable);
        }
        return "WHERE " + String.join("\n  AND ", conditions);
    }

    /**
     * One condition per filter: the correlated subquery {@code countTemplate} (with {@code %s} for
     * the instrument parameter's name) compared with the filter's number of parts. Instrument and
     * number go into {@code params}; only the operator, a fixed string, ends up in the query text.
     */
    private static List<String> partCountConditions(
            final List<PartCountFilter> filters, final String countTemplate, final Map<String, Object> params) {
        List<String> conditions = new ArrayList<>(filters.size());
        int n = 0;
        for (PartCountFilter filter : filters) {
            String instrument = "partInstrument" + n;
            String parts = "partNumber" + n;
            n++;
            params.put(instrument, filter.instrumentId());
            params.put(parts, filter.parts());
            conditions.add(countTemplate.formatted(instrument) + " "
                    + filter.comparison().operator() + " :" + parts);
        }
        return conditions;
    }

    /** Whether {@code reader} may read the sheet; {@code false} also when it doesn't exist. */
    public boolean isReadable(final UUID sheetId, final SheetReader reader) {
        Map<String, Object> params = new HashMap<>();
        params.put("sheetId", sheetId);
        String readable = reader.condition("", params);
        return count("id = :sheetId" + and(readable), params) > 0;
    }

    /** The IDs of all sheets, for work that goes through the whole archive in batches. */
    public List<UUID> findAllIds() {
        return getEntityManager()
                .createQuery("SELECT s.id FROM SheetMusicEntity s ORDER BY s.id", UUID.class)
                .getResultList();
    }

    /** The sheet saved with this fingerprint; it is unique. */
    public Optional<SheetMusicEntity> findByFingerprint(final String hashValue) {
        return find("fingerprint.hashValue", hashValue).firstResultOptional();
    }

    /** The sheets saved with one of these fingerprints. */
    public List<SheetMusicEntity> findByFingerprints(final Collection<String> hashValues) {
        return hashValues.isEmpty() ? List.of() : list("fingerprint.hashValue in ?1", hashValues);
    }

    /**
     * Up to {@code limit} sheets whose title is similar to {@code title}, best match first, by
     * trigram similarity. Requires the {@code pg_trgm} extension.
     */
    public List<SheetMatch> findMatches(final String title, final double threshold, final int limit) {
        return getEntityManager()
                .createQuery("""
                        SELECT s.id, s.title, c.name, a.name,
                               FUNCTION('similarity', LOWER(s.title), LOWER(:title))
                        FROM SheetMusicEntity s LEFT JOIN s.composer c LEFT JOIN s.arranger a
                        WHERE FUNCTION('similarity', LOWER(s.title), LOWER(:title)) >= :threshold
                        ORDER BY FUNCTION('similarity', LOWER(s.title), LOWER(:title)) DESC, s.id
                        """, Object[].class)
                .setParameter("title", title)
                .setParameter("threshold", threshold)
                .setMaxResults(limit)
                .getResultStream()
                .map(r -> new SheetMatch(
                        (UUID) r[0], (String) r[1], (String) r[2], (String) r[3], ((Number) r[4]).doubleValue()))
                .toList();
    }

    public List<String> listAvailableFirstLetters(final Genre genre, final SheetReader reader) {
        List<String> where = new ArrayList<>();
        Map<String, Object> params = new HashMap<>();
        if (genre != null) {
            where.add("s.genre = :genre");
            params.put("genre", genre);
        }
        String readable = reader.condition("s.", params);
        if (readable != null) {
            where.add(readable);
        }
        String jpql = "SELECT DISTINCT UPPER(SUBSTRING(s.title, 1, 1)) FROM SheetMusicEntity s"
                + (where.isEmpty() ? "" : " WHERE " + String.join(" AND ", where));
        var query = getEntityManager().createQuery(jpql, String.class);
        params.forEach(query::setParameter);
        return query.getResultList().stream().sorted().toList();
    }

    public List<String> listDistinctGenres() {
        return Arrays.stream(Genre.values()).map(Genre::name).toList();
    }

    /**
     * One page of sheets that match every given restriction: the non-null entries of
     * {@code fieldValues} (entity path → required value), a title prefix, a tag, the part counts and
     * the favourites ({@code null}: any). The query's root alias is {@code s}, which the part count
     * subqueries refer to.
     */
    public PaginatedEntities<SheetMusicEntity> findSheetEntities(
            final PaginationRequest paginationRequest,
            final Map<String, Object> fieldValues,
            final String titleStartsWith,
            final String tag,
            final List<PartCountFilter> partCounts,
            final FavoriteFilter favorites,
            final SheetReader reader) {
        List<String> where = new ArrayList<>();
        Map<String, Object> params = new HashMap<>();

        for (Map.Entry<String, Object> field : fieldValues.entrySet()) {
            if (field.getValue() == null) {
                continue;
            }
            // Paths such as composer.name aren't valid parameter names
            String param = "field_" + field.getKey().replace('.', '_');
            where.add("s." + field.getKey() + " = :" + param);
            params.put(param, field.getValue());
        }
        if (titleStartsWith != null && !titleStartsWith.isBlank()) {
            where.add("lower(s.title) like :titlePrefix" + LikePatterns.ESCAPE_CLAUSE);
            params.put("titlePrefix", LikePatterns.startsWith(titleStartsWith.toLowerCase(Locale.ROOT)));
        }
        if (tag != null && !tag.isBlank()) {
            where.add(":tag member of s.tags");
            params.put("tag", tag);
        }
        if (partCounts != null) {
            where.addAll(partCountConditions(partCounts, PART_COUNT_JPQL, params));
        }
        if (favorites != null) {
            String favorite = favorites.jpql("s.id", params);
            if (favorite != null) {
                where.add(favorite);
            }
        }
        String readable = reader.condition("s.", params);
        if (readable != null) {
            where.add(readable);
        }

        String jpql = where.isEmpty()
                ? "FROM SheetMusicEntity s"
                : "FROM SheetMusicEntity s WHERE " + String.join(" AND ", where);
        return Paging.page(
                find(jpql, Paging.sort(paginationRequest, ALLOWED_SORT_FIELDS, "title"), params), paginationRequest);
    }

    /**
     * Sheets short enough to use as warm-ups, encores, or to fit one more piece into a program.
     */
    public List<SheetMusicEntity> findQuickFillers(final int limit, final SheetReader reader) {
        return shelf(
                "duration is not null and duration < :maxDuration",
                "duration",
                Map.of("maxDuration", QUICK_FILLER_MAX_DURATION),
                limit,
                reader);
    }

    /**
     * Sheets long enough to serve as closers, overtures, or medleys.
     */
    public List<SheetMusicEntity> findBigFinishes(final int limit, final SheetReader reader) {
        return shelf(
                "duration is not null and duration >= :minDuration",
                "duration desc",
                Map.of("minDuration", BIG_FINISH_MIN_DURATION),
                limit,
                reader);
    }

    /**
     * Sheets added within the last {@value #RECENTLY_ADDED_WINDOW_DAYS} days.
     */
    public List<SheetMusicEntity> findRecentlyAdded(final int limit, final SheetReader reader) {
        LocalDateTime since = LocalDateTime.now(ZoneOffset.UTC).minusDays(RECENTLY_ADDED_WINDOW_DAYS);
        return shelf("created >= :since", "created desc", Map.of("since", since), limit, reader);
    }

    /** A sheet and when it was added ({@code created} is in UTC). */
    public record AddedSheet(UUID id, LocalDateTime created) {}

    /** The sheets added since then that {@code reader} may read, in no particular order. */
    public List<AddedSheet> findAddedSince(final OffsetDateTime since, final SheetReader reader) {
        Map<String, Object> params = new HashMap<>();
        params.put("since", since.withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime());
        String readable = reader.condition("s.", params);
        var query = getEntityManager()
                .createQuery(
                        "SELECT s.id, s.created FROM SheetMusicEntity s WHERE s.created >= :since" + and(readable),
                        AddedSheet.class);
        params.forEach(query::setParameter);
        return query.getResultList();
    }

    /** The sheet's title, if it exists and {@code reader} may read it. */
    public Optional<String> findTitle(final UUID sheetId, final SheetReader reader) {
        return isReadable(sheetId, reader)
                ? findByIdOptional(sheetId).map(SheetMusicEntity::getTitle)
                : Optional.empty();
    }

    /** Up to {@code limit} sheets matching {@code where} that {@code reader} may read, in {@code orderBy}. */
    private List<SheetMusicEntity> shelf(
            final String where,
            final String orderBy,
            final Map<String, Object> whereParams,
            final int limit,
            final SheetReader reader) {
        Map<String, Object> params = new HashMap<>(whereParams);
        String readable = reader.condition("", params);
        String query = where + and(readable) + " order by " + orderBy;
        return find(query, params).page(0, limit).list();
    }

    /**
     * Sheets with the most setlist appearances within the last
     * {@value #CROWD_PLEASER_WINDOW_MONTHS} months (rolling). Only collections of type
     * {@link CollectionType#SETLIST} with a date count as a "pull"; folders don't.
     */
    public List<SheetMusicEntity> findCrowdPleasers(final int limit, final SheetReader reader) {
        LocalDate since = LocalDate.now(ZoneOffset.UTC).minusMonths(CROWD_PLEASER_WINDOW_MONTHS);
        Map<String, Object> params = new HashMap<>();
        params.put("type", CollectionType.SETLIST);
        params.put("since", since);
        String readable = reader.condition("i.sheet.", params);
        var query = getEntityManager()
                .createQuery(
                        "SELECT i.sheet.id FROM SheetCollectionEntity c"
                                + " JOIN TREAT(c.items AS SheetCollectionItemEntity) i"
                                + " WHERE c.type = :type AND c.date >= :since"
                                + and(readable)
                                + " GROUP BY i.sheet.id ORDER BY COUNT(c.id) DESC",
                        UUID.class)
                .setMaxResults(limit);
        params.forEach(query::setParameter);
        return findInOrder(query.getResultList());
    }

    /**
     * Sheets that have never appeared in any setlist, longest-neglected (oldest {@code created})
     * first.
     */
    public List<SheetMusicEntity> findHiddenGems(final int limit, final SheetReader reader) {
        Map<String, Object> params = new HashMap<>();
        params.put("type", CollectionType.SETLIST);
        String readable = reader.condition("s.", params);
        var query = getEntityManager()
                .createQuery(
                        "SELECT s FROM SheetMusicEntity s WHERE NOT EXISTS ("
                                + " SELECT 1 FROM SheetCollectionEntity c"
                                + " JOIN TREAT(c.items AS SheetCollectionItemEntity) i"
                                + " WHERE i.sheet = s AND c.type = :type)"
                                + and(readable)
                                + " ORDER BY s.created",
                        SheetMusicEntity.class)
                .setMaxResults(limit);
        params.forEach(query::setParameter);
        return query.getResultList();
    }

    /** Fetches the given sheets, preserving the order of {@code sheetIds}. */
    private List<SheetMusicEntity> findInOrder(List<UUID> sheetIds) {
        return findInOrder(sheetIds, SheetMusicEntity::getId);
    }

    /**
     * The most frequently used tags across all sheets, for the Explore view's tag cloud.
     */
    @SuppressWarnings("unchecked")
    public List<TagCount> findTopTags(final int limit, final SheetReader reader) {
        Map<String, Object> params = new HashMap<>();
        params.put("limit", limit);
        String readable = reader.sqlCondition("t.sheetMusicEntity_id", params);
        var query = getEntityManager()
                .createNativeQuery("select t.tag, count(*) as cnt from sheet_music_tags t"
                        + where(readable)
                        + " group by t.tag order by cnt desc limit :limit");
        params.forEach(query::setParameter);
        List<Object[]> rows = query.getResultList();
        return rows.stream()
                .map(row -> new TagCount((String) row[0], ((Number) row[1]).longValue()))
                .toList();
    }

    /**
     * A single random sheet, for the Explore view's "surprise pick".
     */
    @SuppressWarnings("unchecked")
    public Optional<SheetMusicEntity> findRandomSheet(final SheetReader reader) {
        Map<String, Object> params = new HashMap<>();
        String readable = reader.sqlCondition("s.id", params);
        var query = getEntityManager()
                .createNativeQuery(
                        "select s.id from sheets s" + where(readable) + " order by random() limit 1", UUID.class);
        params.forEach(query::setParameter);
        List<UUID> ids = query.getResultList();
        return ids.isEmpty() ? Optional.empty() : findByIdOptional(ids.get(0));
    }

    /**
     * Returns sheets that contain at least one instrumentation whose instrument matches any of the
     * given IDs. Results are ordered alphabetically by title. Uses a two-step ID-then-fetch
     * approach to avoid Hibernate's HHH90003004 warning about DISTINCT + JOIN FETCH pagination.
     */
    public PaginatedEntities<SheetMusicEntity> findSheetsForInstruments(
            final List<String> instrumentIds, final SheetReader reader, final int page, final int size) {
        if (instrumentIds.isEmpty()) {
            return new PaginatedEntities<>(List.of(), 0);
        }

        Map<String, Object> params = new HashMap<>();
        params.put("ids", instrumentIds);
        String readable = reader.condition("s.", params);
        String where = "EXISTS (SELECT 1 FROM InstrumentationEntity i WHERE i.sheet = s AND i.instrument.id IN :ids)"
                + and(readable);

        var countQuery = getEntityManager().createQuery("SELECT COUNT(s) FROM SheetMusicEntity s WHERE " + where);
        params.forEach(countQuery::setParameter);
        long count = ((Number) countQuery.getSingleResult()).longValue();

        var idQuery = getEntityManager()
                .createQuery("SELECT s.id FROM SheetMusicEntity s WHERE " + where + " ORDER BY s.title ASC", UUID.class)
                .setFirstResult(page * size)
                .setMaxResults(size);
        params.forEach(idQuery::setParameter);
        List<UUID> sheetIds = idQuery.getResultList();
        return new PaginatedEntities<>(findInOrder(sheetIds), count);
    }

    /**
     * Sheets matching the given optional filters, for the AI setlist assistant's candidate
     * search. All filters are ANDed; a {@code null}/empty filter is skipped. Only sheets with a
     * {@code COMPLETE} or {@code PLAYABLE} coverage snapshot for the given ensemble are returned,
     * and the result is capped at {@code limit} rows in SQL — the LLM tool may probe several
     * times per request, so this must never hydrate the whole sheets table.
     */
    public List<SheetMusicEntity> findAiAssistantCandidates(
            UUID ensembleId, Genre genre, Duration maxDuration, Set<String> tags, int limit) {
        StringBuilder jpql = new StringBuilder("SELECT DISTINCT s FROM CoverageSnapshotEntity c JOIN c.sheet s");
        Map<String, Object> params = new HashMap<>();
        if (tags != null && !tags.isEmpty()) {
            jpql.append(" JOIN s.tags t");
        }
        jpql.append(" WHERE c.ensemble.id = :ensembleId AND c.status IN :playableStatuses");
        params.put("ensembleId", ensembleId);
        params.put("playableStatuses", List.of(CoverageStatus.COMPLETE, CoverageStatus.PLAYABLE));
        if (tags != null && !tags.isEmpty()) {
            jpql.append(" AND t IN :tags");
            params.put("tags", tags);
        }
        if (genre != null) {
            jpql.append(" AND s.genre = :genre");
            params.put("genre", genre);
        }
        if (maxDuration != null) {
            jpql.append(" AND s.duration IS NOT NULL AND s.duration <= :maxDuration");
            params.put("maxDuration", maxDuration);
        }
        jpql.append(" ORDER BY s.title");
        var query = getEntityManager().createQuery(jpql.toString(), SheetMusicEntity.class);
        params.forEach(query::setParameter);
        return query.setMaxResults(limit).getResultList();
    }

    public void removeAttachment(AttachmentEntity attachment) {
        find("SELECT s FROM SheetMusicEntity s JOIN s.attachments a WHERE a.id = :id", Map.of("id", attachment.getId()))
                .list()
                .forEach(s -> s.getAttachments().remove(attachment));
    }

    /** The sheet this attachment is linked to directly (not through a part), if any. */
    public Optional<SheetMusicEntity> findByAttachment(final UUID attachmentId) {
        return find("select s from SheetMusicEntity s join s.attachments a where a.id = ?1", attachmentId)
                .firstResultOptional();
    }

    /** The sheets crediting the person as composer or arranger, by title. */
    public List<SheetMusicEntity> findCrediting(final PersonEntity person) {
        return list("composer = ?1 or arranger = ?1 order by title", person);
    }

    /** The sheets crediting the person that {@code reader} may read, by title. */
    public List<SheetMusicEntity> findCrediting(final PersonEntity person, final SheetReader reader) {
        Map<String, Object> params = new HashMap<>();
        params.put("person", person);
        String readable = reader.condition("", params);
        return list("(composer = :person or arranger = :person)" + and(readable) + " order by title", params);
    }

    /** Of these items, those whose sheet ({@code sheetId}) {@code reader} may read, in their order. */
    public <T> List<T> readableOnly(final List<T> items, final Function<T, UUID> sheetId, final SheetReader reader) {
        if (reader.wholeArchive() || items.isEmpty()) {
            return items;
        }
        Set<UUID> readable = readableIds(items.stream().map(sheetId).toList(), reader);
        return items.stream()
                .filter(item -> readable.contains(sheetId.apply(item)))
                .toList();
    }

    /** Which of the given sheets {@code reader} may read. */
    public Set<UUID> readableIds(final Collection<UUID> sheetIds, final SheetReader reader) {
        if (sheetIds.isEmpty()) {
            return Set.of();
        }
        Map<String, Object> params = new HashMap<>();
        params.put("sheetIds", sheetIds);
        String readable = reader.condition("s.", params);
        var query = getEntityManager()
                .createQuery("SELECT s.id FROM SheetMusicEntity s WHERE s.id IN :sheetIds" + and(readable), UUID.class);
        params.forEach(query::setParameter);
        return Set.copyOf(query.getResultList());
    }

    /** Number of sheets crediting the person as composer or arranger. */
    public long countCrediting(final PersonEntity person) {
        return count("composer = ?1 or arranger = ?1", person);
    }
}
