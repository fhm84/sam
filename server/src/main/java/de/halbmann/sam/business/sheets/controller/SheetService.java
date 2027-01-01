package de.halbmann.sam.business.sheets.controller;

import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.ensembles.CoverageSnapshotSummary;
import de.halbmann.sam.api.entity.ensembles.CoverageStatus;
import de.halbmann.sam.api.entity.persons.Person;
import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.shared.SearchResultMetrics;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.api.entity.sheets.DifficultyLevel;
import de.halbmann.sam.api.entity.sheets.ExploreShelves;
import de.halbmann.sam.api.entity.sheets.Genre;
import de.halbmann.sam.api.entity.sheets.SheetFilterRequest;
import de.halbmann.sam.api.entity.sheets.SheetMusic;
import de.halbmann.sam.api.entity.sheets.SheetMusicSearchResult;
import de.halbmann.sam.api.entity.sheets.TagCount;
import de.halbmann.sam.business.collections.boundary.Performances;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.ensembles.controller.CoverageSnapshotService;
import de.halbmann.sam.business.instruments.boundary.InstrumentRepository;
import de.halbmann.sam.business.persons.controller.PersonService;
import de.halbmann.sam.business.persons.entity.PersonEntity;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import de.halbmann.sam.business.shared.event.ResourcesDeleted;
import de.halbmann.sam.business.shared.event.SheetPartsChanged;
import de.halbmann.sam.business.shared.exception.ConflictException;
import de.halbmann.sam.business.shared.exception.EntityNotFoundException;
import de.halbmann.sam.business.shared.exception.ValidationException;
import de.halbmann.sam.business.sheets.boundary.InstrumentationRepository;
import de.halbmann.sam.business.sheets.boundary.SheetFilter;
import de.halbmann.sam.business.sheets.boundary.SheetFilter.NotPlayedFilter;
import de.halbmann.sam.business.sheets.boundary.SheetReader;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.PartCountFilter;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.sam.security.SheetAccessPolicy;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.function.Predicate;
import java.util.stream.Collectors;

@ApplicationScoped
@Transactional
public class SheetService {

    @Inject
    SheetRepository sheetRepository;

    @Inject
    PersonService personService;

    @Inject
    InstrumentRepository instrumentRepository;

    @Inject
    SheetMusicMapper sheetMusicMapper;

    @Inject
    CoverageSnapshotService coverageSnapshotService;

    @Inject
    AttachmentLinkService attachmentLinkService;

    @Inject
    SheetCollectionService sheetCollectionService;

    @Inject
    Event<ResourcesDeleted> resourcesDeleted;

    @Inject
    Event<SheetPartsChanged> sheetPartsChanged;

    @Inject
    SheetAccessPolicy sheetAccessPolicy;

    @Inject
    InstrumentationRepository instrumentationRepository;

    @Inject
    FavoriteService favoriteService;

    /**
     * Most part count filters one request may carry. Each is a correlated subquery, run by both the
     * page and the count query.
     */
    public static final int MAX_PART_COUNT_FILTERS = 20;

    public PaginatedResponse<SheetMusicSearchResult> findSheets(final SheetFilterRequest filterRequest) {
        final SheetReader reader = sheetAccessPolicy.reader();
        PaginatedResponse<SheetMusicSearchResult> response;
        // Substitutes and guests: counted over the parts they read only, so the filter doesn't tell
        // which other instruments a sheet has parts for
        final Optional<List<PartCountFilter>> limitedPartCounts =
                reader.limit(toPartCountFilters(filterRequest.getPartCounts()));
        if (limitedPartCounts.isEmpty()) {
            return PaginatedResponse.of(List.of(), filterRequest.getPage(), 0);
        }
        final Performances performances = sheetCollectionService.performances(
                filterRequest.getEnsemble() == null ? null : UUID.fromString(filterRequest.getEnsemble()));
        final SheetFilter filter = toFilter(filterRequest, limitedPartCounts.get(), performances);

        if (filterRequest.getQuery() != null) {
            List<Object[]> results = sheetRepository.searchSheets(
                    filterRequest.getQuery(), filter, reader, filterRequest.getPage(), filterRequest.getSize());

            response = PaginatedResponse.of(
                    results.stream().map(this::toSearchResult).toList(),
                    filterRequest.getPage(),
                    sheetRepository.countSearchResults(filterRequest.getQuery(), filter, reader));
        } else {
            PaginatedEntities<SheetMusicEntity> sheets =
                    sheetRepository.findSheetEntities(filterRequest, filter, performances, reader);
            response = PaginatedResponse.of(
                    mapToSearchResults(sheets.data()), filterRequest.getPage(), sheets.totalCount());
        }

        if (filterRequest.getEnsemble() != null) {
            attachCoverage(response, filterRequest.getEnsemble());
        }
        attachLastPlayed(response.getData(), performances);
        forCaller(response.getData());

        return response;
    }

    /** A row of {@link SheetRepository#searchSheets}: the sheet, then its ranking signals. */
    private SheetMusicSearchResult toSearchResult(final Object[] row) {
        return new SheetMusicSearchResult(
                sheetMusicMapper.toDto((SheetMusicEntity) row[0]),
                new SearchResultMetrics(score(row[1]), score(row[2]), score(row[3]), (Boolean) row[4], score(row[5])));
    }

    private static double score(final Object value) {
        return value == null ? 0.0 : ((Number) value).doubleValue();
    }

    private void attachCoverage(PaginatedResponse<SheetMusicSearchResult> response, String ensembleId) {
        attachCoverage(response.getData(), ensembleId);
    }

    private void attachCoverage(List<SheetMusicSearchResult> results, String ensembleId) {
        if (results.isEmpty()) {
            return;
        }
        List<UUID> sheetIds = results.stream().map(SheetMusic::getId).toList();
        Map<UUID, CoverageSnapshotSummary> coverageMap =
                coverageSnapshotService.findSummaries(UUID.fromString(ensembleId), sheetIds);
        results.forEach(r -> r.setCoverage(coverageMap.get(r.getId())));
    }

    private void attachLastPlayed(final List<SheetMusicSearchResult> results, final Performances performances) {
        final Map<UUID, LocalDate> lastPlayed = sheetCollectionService.findLastPlayed(
                results.stream().map(SheetMusic::getId).toList(), performances);
        results.forEach(result -> result.setLastPlayed(lastPlayed.get(result.getId())));
    }

    private static final int EXPLORE_SHELF_LIMIT = 12;

    private static final int EXPLORE_TAG_CLOUD_LIMIT = 30;

    /**
     * Curated shelves for the Sheets Overview's Explore view. When {@code ensembleId} is given,
     * coverage snapshots are attached so shelves can show ensemble-relative coverage badges, and
     * only this ensemble's concerts count as played.
     */
    public ExploreShelves getExploreShelves(final String ensembleId) {
        final SheetReader reader = sheetAccessPolicy.reader();
        final Performances performances =
                sheetCollectionService.performances(ensembleId == null ? null : UUID.fromString(ensembleId));
        List<SheetMusicSearchResult> quickFillers =
                mapToSearchResults(sheetRepository.findQuickFillers(EXPLORE_SHELF_LIMIT, reader));
        List<SheetMusicSearchResult> bigFinishes =
                mapToSearchResults(sheetRepository.findBigFinishes(EXPLORE_SHELF_LIMIT, reader));
        List<SheetMusicSearchResult> recentlyAdded =
                mapToSearchResults(sheetRepository.findRecentlyAdded(EXPLORE_SHELF_LIMIT, reader));
        List<SheetMusicSearchResult> crowdPleasers =
                mapToSearchResults(sheetRepository.findCrowdPleasers(EXPLORE_SHELF_LIMIT, performances, reader));
        List<SheetMusicSearchResult> hiddenGems =
                mapToSearchResults(sheetRepository.findHiddenGems(EXPLORE_SHELF_LIMIT, performances, reader));
        List<SheetMusicSearchResult> needsAttention = ensembleId == null
                ? List.of()
                : mapToSearchResults(readable(
                        coverageSnapshotService.findIncompleteSheets(UUID.fromString(ensembleId), EXPLORE_SHELF_LIMIT),
                        reader));
        List<TagCount> tagCloud = sheetRepository.findTopTags(EXPLORE_TAG_CLOUD_LIMIT, reader);

        List<SheetMusicSearchResult> all = new ArrayList<>();
        all.addAll(quickFillers);
        all.addAll(bigFinishes);
        all.addAll(recentlyAdded);
        all.addAll(crowdPleasers);
        all.addAll(hiddenGems);
        all.addAll(needsAttention);
        if (ensembleId != null) {
            attachCoverage(all, ensembleId);
        }
        forCaller(all);

        return new ExploreShelves(
                quickFillers, bigFinishes, recentlyAdded, crowdPleasers, hiddenGems, needsAttention, tagCloud);
    }

    /**
     * A single random sheet for the Explore view's "surprise pick", or empty if the archive has
     * no sheets yet.
     */
    public Optional<SheetMusicSearchResult> getSurprisePick(final String ensembleId) {
        Optional<SheetMusicSearchResult> pick = sheetRepository
                .findRandomSheet(sheetAccessPolicy.reader())
                .map(sheetMusicMapper::toDto)
                .map(SheetMusicSearchResult::new);
        pick.ifPresent(result -> {
            if (ensembleId != null) {
                attachCoverage(List.of(result), ensembleId);
            }
            forCaller(result);
        });
        return pick;
    }

    /** The sheets {@code reader} may read, in their order. */
    private List<SheetMusicEntity> readable(final List<SheetMusicEntity> sheets, final SheetReader reader) {
        return sheetRepository.readableOnly(sheets, SheetMusicEntity::getId, reader);
    }

    private List<SheetMusicSearchResult> mapToSearchResults(List<SheetMusicEntity> entities) {
        return entities.stream()
                .map(sheetMusicMapper::toDto)
                .map(SheetMusicSearchResult::new)
                .toList();
    }

    private SheetFilter toFilter(
            final SheetFilterRequest request, final List<PartCountFilter> partCounts, final Performances performances) {
        final Set<CoverageStatus> coverage =
                parseAll(CoverageStatus.class, "coverageStatus", request.getCoverageStatuses());
        if (!coverage.isEmpty() && request.getEnsemble() == null) {
            throw new ValidationException("coverageStatus needs an ensemble");
        }
        return SheetFilter.builder()
                .title(request.getTitle())
                .composer(request.getComposer())
                .genre(parse(Genre.class, "genre", request.getGenre()))
                .titleStartsWith(request.getTitleStartsWith())
                .tags(withoutBlanks(request.getTags()))
                .everyTag(parse(TagMatch.class, "tagMatch", request.getTagMatch()) == TagMatch.ALL)
                .difficulties(parseAll(DifficultyLevel.class, "difficulty", request.getDifficulties()))
                .minDuration(seconds(request.getDurationMin()))
                .maxDuration(seconds(request.getDurationMax()))
                .ensembleId(performances.ensembleId())
                .coverage(coverage)
                .hasIssues(request.getHasIssues())
                .favorites(favoriteService.filter(request.getFavorite()))
                .notPlayed(notPlayed(request.getNotPlayedSince(), performances))
                .partCounts(partCounts)
                .build();
    }

    private static NotPlayedFilter notPlayed(final String since, final Performances performances) {
        if (since == null || since.isBlank()) {
            return null;
        }
        try {
            return new NotPlayedFilter(LocalDate.parse(since.trim()), performances);
        } catch (DateTimeParseException e) {
            throw new ValidationException("notPlayedSince is no date like 2025-01-31: " + since, e);
        }
    }

    /** What the {@code tagMatch} query value says about several tags. */
    private enum TagMatch {
        ANY,
        ALL
    }

    private static Duration seconds(final Integer seconds) {
        return seconds == null ? null : Duration.ofSeconds(seconds);
    }

    private static Set<String> withoutBlanks(final List<String> values) {
        return values == null
                ? Set.of()
                : values.stream().filter(value -> !value.isBlank()).collect(Collectors.toSet());
    }

    private static <E extends Enum<E>> Set<E> parseAll(
            final Class<E> type, final String parameter, final List<String> values) {
        return withoutBlanks(values).stream()
                .map(value -> parse(type, parameter, value))
                .collect(Collectors.toSet());
    }

    /** The constant a query value names, in any case; {@code null} for none, 400 for an unknown one. */
    private static <E extends Enum<E>> E parse(final Class<E> type, final String parameter, final String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return Enum.valueOf(type, value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new ValidationException("Unknown " + parameter + ": " + value, e);
        }
    }

    /**
     * Parses and checks the {@code partCount} query values: at most {@link #MAX_PART_COUNT_FILTERS},
     * each well-formed and naming an existing instrument.
     */
    private List<PartCountFilter> toPartCountFilters(final List<String> values) {
        if (values == null) {
            return List.of();
        }
        if (values.size() > MAX_PART_COUNT_FILTERS) {
            throw new ValidationException(
                    "Too many partCount filters: " + values.size() + ", the limit is " + MAX_PART_COUNT_FILTERS);
        }
        List<PartCountFilter> filters = new ArrayList<>(values.size());
        for (String value : values) {
            filters.add(PartCountFilter.fromParam(value));
        }
        // An instrument nobody plays has 0 parts on every sheet, so a typo like "HRON:LT:1" would
        // silently match everything instead of failing
        Set<String> instrumentIds = new TreeSet<>();
        filters.forEach(filter -> instrumentIds.add(filter.instrumentId()));
        instrumentIds.removeAll(instrumentRepository.findExistingIds(instrumentIds));
        if (!instrumentIds.isEmpty()) {
            throw new ValidationException("partCount names unknown instrument(s): " + instrumentIds);
        }
        return filters;
    }

    /**
     * Fails with 404, as if the sheet didn't exist, when the caller may not read it (ADR-0021). For
     * the logged-in endpoints that read a sheet, its parts or its files, before they load anything.
     */
    public void requireReadable(final String sheetId) {
        SheetReader reader = sheetAccessPolicy.reader();
        // Whole-archive readers (everyone, while released-only reading is off) aren't checked here:
        // whether the sheet exists stays the endpoint's own answer, after its role check
        if (!reader.wholeArchive() && !sheetRepository.isReadable(UUID.fromString(sheetId), reader)) {
            throw new EntityNotFoundException("SheetMusic", sheetId);
        }
    }

    /**
     * Whether the caller may read this attachment as far as sheets go (ADR-0021): empty when it
     * belongs to no sheet or part, otherwise whether that sheet is readable and, for substitutes
     * and guests, the part is theirs (and the file no full score) or the sheet's document one they read.
     */
    public Optional<Boolean> mayReadSheetAttachment(final UUID attachmentId) {
        SheetReader reader = sheetAccessPolicy.reader();
        Optional<InstrumentationEntity> part = instrumentationRepository.findByAttachment(attachmentId);
        if (part.isPresent()) {
            return Optional.of(readable(part.get().getSheet().getId(), reader)
                    && part.get().getAttachments().stream()
                            .anyMatch(document -> document.getId().equals(attachmentId)
                                    && reader.readsDocument(part.get(), document.getType())));
        }
        return sheetRepository
                .findByAttachment(attachmentId)
                .map(sheet -> readable(sheet.getId(), reader)
                        && sheet.getAttachments().stream()
                                .anyMatch(document -> document.getId().equals(attachmentId)
                                        && reader.readsDocument(null, document.getType())));
    }

    /** Whether the caller may read the sheet (ADR-0021); {@code false} also when it doesn't exist. */
    public boolean mayRead(final UUID sheetId) {
        return readable(sheetId, sheetAccessPolicy.reader());
    }

    private boolean readable(final UUID sheetId, final SheetReader reader) {
        return reader.wholeArchive() || sheetRepository.isReadable(sheetId, reader);
    }

    /**
     * Which of the sheet's attachments (its own and its parts') the caller reads, for a sheet they
     * may read: all of them, or for substitutes and guests their parts' documents (no full score)
     * and the sheet's documents of the types they read ({@link SheetReader#SUBSTITUTE_SHEET_DOCUMENTS}).
     */
    public Predicate<UUID> readableAttachmentsOf(final String sheetId) {
        SheetReader reader = sheetAccessPolicy.reader();
        if (reader.readsAllParts()) {
            return attachmentId -> true;
        }
        Set<UUID> readable = new HashSet<>();
        sheetRepository.findByIdOptional(UUID.fromString(sheetId)).ifPresent(sheet -> {
            sheet.getAttachments().stream()
                    .filter(document -> reader.readsDocument(null, document.getType()))
                    .forEach(document -> readable.add(document.getId()));
            sheet.getInstrumentations()
                    .forEach(part -> part.getAttachments().stream()
                            .filter(document -> reader.readsDocument(part, document.getType()))
                            .forEach(document -> readable.add(document.getId())));
        });
        return readable::contains;
    }

    /** Whether the caller reads the whole archive (everyone, while released-only reading is off). */
    public boolean callerReadsWholeArchive() {
        return sheetAccessPolicy.reader().wholeArchive();
    }

    /**
     * The sheets as the caller sees them: their own favourites marked, and without the parts and
     * documents they don't read (substitutes, guests). Every sheet handed out to a caller goes
     * through here.
     */
    public void forCaller(final Collection<? extends SheetMusic> sheets) {
        favoriteService.mark(sheets);
        sheetAccessPolicy.limitParts(sheets);
    }

    /** {@link #forCaller(Collection)} for one sheet. */
    public <T extends SheetMusic> T forCaller(final T sheet) {
        forCaller(List.of(sheet));
        return sheet;
    }

    /**
     * The ones of these sheets the caller reads, in this order and as they see them ({@link
     * #forCaller}); the others are left out. Two queries, however many sheets.
     */
    public List<SheetMusic> getReadableSheetsForCaller(final List<UUID> sheetIds) {
        final List<SheetMusicEntity> sheets =
                readable(sheetRepository.findInOrder(sheetIds, SheetMusicEntity::getId), sheetAccessPolicy.reader());
        final List<SheetMusic> dtos =
                sheets.stream().map(sheetMusicMapper::toDto).toList();
        forCaller(dtos);
        return dtos;
    }

    /** The sheet as the caller sees it ({@link #forCaller}); the caller checks that they may read it. */
    public SheetMusic getSheetForCaller(final String sheetId) {
        return forCaller(getSheet(sheetId));
    }

    public SheetMusic getSheet(final String sheetId) {
        final SheetMusicEntity entity = sheetRepository.require(sheetId);
        return sheetMusicMapper.toDto(entity);
    }

    public SheetMusic addSheet(final CreateSheetMusic sheetMusic) {
        final SheetMusicEntity entity = sheetMusicMapper.fromDto(sheetMusic);
        entity.setComposer(resolveOrCreatePerson(sheetMusic.getComposer()));
        entity.setArranger(resolveOrCreatePerson(sheetMusic.getArranger()));
        persistNew(entity);
        if (sheetMusic.getCollectionId() != null) {
            final CreateCollectionItem item = new CreateCollectionItem();
            item.setType(CollectionItemType.SHEET);
            item.setSheetId(entity.getId());
            sheetCollectionService.addItem(sheetMusic.getCollectionId().toString(), item);
        }
        return sheetMusicMapper.toDto(entity);
    }

    /**
     * Saves a new sheet. One the archive already has (same title, publisher, composer and arranger) is
     * refused as a conflict, before the unique constraint on the fingerprint would fail.
     */
    public void persistNew(final SheetMusicEntity sheet) {
        requireUnique(sheet);
        sheetRepository.persistAndFlush(sheet);
        sheetPartsChanged.fire(new SheetPartsChanged(sheet.getId()));
    }

    private void requireUnique(final SheetMusicEntity sheet) {
        final String fingerprint = FingerprintFactory.forSheet(sheet).getHashValue();
        sheetRepository.findByFingerprint(fingerprint).ifPresent(present -> {
            throw new ConflictException("The archive already has the piece '" + present.getTitle()
                    + "' with this publisher, composer and arranger");
        });
    }

    /** Refused as a conflict when the change makes the sheet one the archive already has. */
    public void updateSheet(final String sheetId, final SheetMusic sheetMusic) {
        final SheetMusicEntity entity = sheetRepository.require(sheetId);
        sheetMusicMapper.update(entity, sheetMusic);
        entity.setComposer(resolveOrCreatePerson(sheetMusic.getComposer()));
        entity.setArranger(resolveOrCreatePerson(sheetMusic.getArranger()));
        if (entity.isFingerprintOutdated()) {
            requireUnique(entity);
            entity.refreshFingerprint();
        }
    }

    private PersonEntity resolveOrCreatePerson(final Person dto) {
        return dto == null ? null : personService.resolveOrCreate(dto.getId(), dto.getName());
    }

    public List<String> getDistinctGenres() {
        return sheetRepository.listDistinctGenres();
    }

    /** The most tags {@link #getTags} hands out: more than anyone picks a filter from. */
    private static final int MAX_TAGS = 500;

    /** The tags of the sheets the caller reads, most used first. */
    public List<TagCount> getTags() {
        return sheetRepository.findTopTags(MAX_TAGS, sheetAccessPolicy.reader());
    }

    public List<String> getAvailableLetters(String genre) {
        return sheetRepository.listAvailableFirstLetters(
                parse(Genre.class, "genre", genre), sheetAccessPolicy.reader());
    }

    public void deleteSheet(final String sheetId) {
        final SheetMusicEntity entity = sheetRepository.require(sheetId);
        // Unlink sheet-level attachments
        if (entity.getAttachments() != null) {
            attachmentLinkService.unlinkAttachments(new ArrayList<>(entity.getAttachments()));
        }
        // Unlink instrumentation-level attachments (instrumentations are cascade-deleted next)
        for (final var instr : entity.getInstrumentations()) {
            if (instr.getAttachments() != null) {
                attachmentLinkService.unlinkAttachments(new ArrayList<>(instr.getAttachments()));
            }
        }
        // Share links to the sheet or its parts and its places in collections go with it
        // (observers of ResourcesDeleted; a collection item would block the delete)
        Set<UUID> deletedIds = new HashSet<>();
        deletedIds.add(entity.getId());
        entity.getInstrumentations().forEach(instr -> deletedIds.add(instr.getId()));
        resourcesDeleted.fire(new ResourcesDeleted(deletedIds));
        sheetRepository.delete(entity);
    }

    public void addTags(String sheetId, Set<String> newTags) {
        final SheetMusicEntity entity = sheetRepository.require(sheetId);
        entity.getTags().addAll(newTags);
        sheetRepository.persistAndFlush(entity);
    }

    public void removeTags(String sheetId, Set<String> tagsToRemove) {
        final SheetMusicEntity entity = sheetRepository.require(sheetId);
        entity.getTags().removeAll(tagsToRemove);
        sheetRepository.persistAndFlush(entity);
    }
}
