package de.halbmann.sam.business.collections.controller;

import de.halbmann.sam.api.entity.collections.AddSheetsResult;
import de.halbmann.sam.api.entity.collections.CollectionInstrument;
import de.halbmann.sam.api.entity.collections.CollectionItem;
import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CopyCollection;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.Performance;
import de.halbmann.sam.api.entity.collections.RunningOrder;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.collections.SheetCollectionFilterRequest;
import de.halbmann.sam.api.entity.documents.Attachment;
import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.api.entity.documents.DocumentUpload;
import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.api.entity.sheets.Instrumentation;
import de.halbmann.sam.business.collections.boundary.CollectionItemRepository;
import de.halbmann.sam.business.collections.boundary.CollectionReader;
import de.halbmann.sam.business.collections.boundary.Performances;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository.InstrumentPieces;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository.SheetPerformance;
import de.halbmann.sam.business.collections.entity.CollectionItemEntity;
import de.halbmann.sam.business.collections.entity.SheetCollectionEntity;
import de.halbmann.sam.business.collections.entity.SheetCollectionItemEntity;
import de.halbmann.sam.business.collections.entity.TextCollectionItemEntity;
import de.halbmann.sam.business.documents.boundary.AttachmentRepository;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.documents.controller.DocumentStore;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.ensembles.boundary.EnsembleRepository;
import de.halbmann.sam.business.ensembles.entity.EnsembleEntity;
import de.halbmann.sam.business.instruments.controller.InstrumentMapper;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import de.halbmann.sam.business.shared.event.ResourcesDeleted;
import de.halbmann.sam.business.shared.exception.ConflictException;
import de.halbmann.sam.business.shared.exception.EntityNotFoundException;
import de.halbmann.sam.business.shared.exception.ValidationException;
import de.halbmann.sam.business.sheets.boundary.SheetReader;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.controller.InstrumentationMapper;
import de.halbmann.sam.business.sheets.controller.PreferredParts;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.sam.security.AccessContext;
import de.halbmann.sam.security.CurrentUserService;
import de.halbmann.sam.security.SheetAccessPolicy;
import io.quarkus.security.ForbiddenException;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.io.IOException;
import java.io.InputStream;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@ApplicationScoped
@Transactional
public class SheetCollectionService {

    private static final int MAX_VENUE_LENGTH = 255;

    @Inject
    InstrumentMapper instrumentMapper;

    @Inject
    SheetCollectionRepository repository;

    @Inject
    CollectionItemRepository collectionItemRepository;

    @Inject
    SheetCollectionMapper mapper;

    @Inject
    CollectionItemMapper collectionItemMapper;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    DocumentStore documentStore;

    @Inject
    AttachmentLinkService attachmentLinkService;

    @Inject
    AttachmentRepository attachmentRepository;

    @Inject
    Event<ResourcesDeleted> resourcesDeleted;

    @Inject
    CurrentUserService currentUserService;

    @Inject
    AccessContext access;

    @Inject
    EnsembleRepository ensembleRepository;

    @Inject
    SheetAccessPolicy sheetAccessPolicy;

    @Inject
    InstrumentationMapper instrumentationMapper;

    /** The calling user, for {@link CollectionReader}'s visibility rule. */
    private CollectionReader reader() {
        boolean releasedOnly = sheetAccessPolicy.releasedOnly();
        return new CollectionReader(
                access.isAdmin(),
                access.isLibrarian(),
                access.userId(),
                releasedOnly,
                // Seats are read only when they matter: with released-only reading off, released
                // collections are open to every login anyway
                releasedOnly && access.readsWholeArchive(),
                releasedOnly ? access.ensembleIds() : Set.of(),
                access.conductorOf(),
                access.today());
    }

    /**
     * New collections are not released (ADR-0021): releasing to the ensemble is its own step. A
     * released collection needs its ensemble, whose members are the ones who see it.
     */
    private void checkVisibility(final SheetCollectionEntity entity) {
        if (entity.getVisibility() == CollectionVisibility.WHOLE_ENSEMBLE && entity.getEnsembleId() == null) {
            throw new ValidationException("A collection released to the ensemble needs an ensemble");
        }
        if (entity.getVisibleFrom() != null
                && entity.getVisibleUntil() != null
                && entity.getVisibleUntil().isBefore(entity.getVisibleFrom())) {
            throw new ValidationException("The visibility window ends before it starts");
        }
    }

    /**
     * Fails with 404, as if the collection didn't exist, when the caller may not see it (reads and
     * writes alike, so a private draft can't be changed by ID either). For the logged-in
     * endpoints; share links reach the same services without it.
     */
    public void requireVisible(final String id) {
        SheetCollectionEntity entity = repository.require(id);
        if (!reader().maySee(entity)) {
            throw new EntityNotFoundException("SheetCollection", id);
        }
    }

    /**
     * Fails with 404 when the caller may not see the collection, and with 403 when they see it but
     * may not change it (ADR-0021): conductors change only collections of ensembles they conduct,
     * and their own drafts without an ensemble. For the logged-in write endpoints.
     */
    public void requireWritable(final String id) {
        requireVisible(id);
        if (access.writesEverything()) {
            return;
        }
        SheetCollectionEntity entity = repository.findById(UUID.fromString(id));
        if (!reader().mayWrite(entity.getEnsembleId(), entity.getVisibility(), entity.getCreatedBy())) {
            throw new ForbiddenException("Only collections of ensembles you conduct");
        }
    }

    /**
     * Fails with 403 when a conductor would create or turn a collection into one they may not write
     * (another ensemble's). Called before {@link #add} and, after {@link #requireWritable}, before
     * {@link #update}; the librarian and the admin pass.
     */
    public void requireMayStore(final SheetCollection dto, final String existingId) {
        if (access.writesEverything()) {
            return;
        }
        CollectionVisibility visibility = dto.getVisibility();
        String createdBy = access.userId();
        if (existingId != null) {
            SheetCollectionEntity existing = repository.findById(UUID.fromString(existingId));
            visibility = visibility != null ? visibility : existing.getVisibility();
            createdBy = existing.getCreatedBy();
        }
        if (visibility == null) {
            visibility = CollectionVisibility.ADMINS_ONLY;
        }
        if (!reader().mayWrite(dto.getEnsembleId(), visibility, createdBy)) {
            throw new ForbiddenException("Only collections of ensembles you conduct");
        }
    }

    /** Whether the attachment belongs to a text item of a collection. */
    public boolean isTextItemAttachment(final UUID attachmentId) {
        return !repository.findByTextItemAttachment(attachmentId).isEmpty();
    }

    /**
     * Whether the caller may read this attachment by its ID as far as collections go: not when it
     * belongs to a text item of a collection they may not see. Sheet and part attachments follow
     * the sheet's access instead ({@code SheetService.mayReadSheetAttachment}).
     */
    public boolean mayReadAttachment(final UUID attachmentId) {
        CollectionReader reader = reader();
        return repository.findByTextItemAttachment(attachmentId).stream().allMatch(reader::maySee);
    }

    public PaginatedResponse<SheetCollection> findCollections(final SheetCollectionFilterRequest filter) {
        PaginatedEntities<SheetCollectionEntity> result = repository.findCollections(
                filter, filter.getName(), filter.getType(), filter.isWritable(), filter.isArchived(), reader());
        return PaginatedResponse.of(
                result.data().stream().map(mapper::toDto).toList(), filter.getPage(), result.totalCount());
    }

    public SheetCollection add(final SheetCollection dto) {
        SheetCollectionEntity entity = mapper.fromDto(dto);
        if (entity.getVisibility() == null) {
            entity.setVisibility(CollectionVisibility.ADMINS_ONLY);
        }
        checkVisibility(entity);
        checkDuration("A changeover", entity.getChangeover());
        checkVenue(entity.getVenue());
        entity.setCreatedBy(currentUserService.getUserId());
        repository.persistAndFlush(entity);
        return mapper.toDto(entity);
    }

    public SheetCollection load(final String id) {
        SheetCollectionEntity entity = repository.require(id);
        return mapper.toDto(entity);
    }

    /** When each item comes up and when it ends, over all items of the collection. */
    public RunningOrder runningOrder(final String id) {
        return RunningOrders.of(load(id));
    }

    /** The instruments with parts in the collection, ordered by label, with their piece counts. */
    public List<CollectionInstrument> instruments(final String id) {
        return repository.findInstrumentsWithParts(UUID.fromString(id)).stream()
                .sorted(Comparator.comparing(
                        (InstrumentPieces row) -> row.instrument().label(), String.CASE_INSENSITIVE_ORDER))
                .map(row -> {
                    CollectionInstrument dto = new CollectionInstrument();
                    dto.setInstrument(instrumentMapper.toDto(row.instrument()));
                    dto.setPieceCount(row.pieceCount());
                    return dto;
                })
                .toList();
    }

    public void update(final String id, final SheetCollection dto) {
        SheetCollectionEntity entity = repository.require(id);
        CollectionVisibility previous = entity.getVisibility();
        mapper.update(entity, dto);
        if (entity.getVisibility() == null) {
            entity.setVisibility(previous);
        }
        checkVisibility(entity);
        checkDuration("A changeover", entity.getChangeover());
        checkVenue(entity.getVenue());
    }

    /**
     * A copy with the pieces and texts, for another day. Never released: that stays its own step
     * (ADR-0021), but a draft's copy is the caller's draft.
     */
    public SheetCollection copy(final String id, final CopyCollection request) {
        SheetCollectionEntity original = repository.require(id);
        SheetCollectionEntity copy = mapper.copy(original);
        copy.setName(request.getName().strip());
        copy.setDate(request.getDate());
        if (original.getVisibility() == CollectionVisibility.WHOLE_ENSEMBLE) {
            copy.setVisibility(CollectionVisibility.ADMINS_ONLY);
        }
        copy.setCreatedBy(currentUserService.getUserId());
        for (CollectionItemEntity item : original.getItems()) {
            CollectionItemEntity itemCopy = copyOf(item);
            collectionItemRepository.persist(itemCopy);
            copy.getItems().add(itemCopy);
        }
        repository.persistAndFlush(copy);
        return mapper.toDto(copy);
    }

    private CollectionItemEntity copyOf(final CollectionItemEntity item) {
        if (!(item instanceof TextCollectionItemEntity textItem)) {
            return collectionItemMapper.copy((SheetCollectionItemEntity) item);
        }
        TextCollectionItemEntity copy = collectionItemMapper.copy(textItem);
        if (textItem.getAttachment() != null) {
            copy.setAttachment(attachmentLinkService.copyAttachment(textItem.getAttachment()));
        }
        return copy;
    }

    /** Whether the ensemble can use the collection for trying out pieces: its own, and not archived. */
    public boolean mayBeTrialOf(final UUID collectionId, final UUID ensembleId) {
        return repository
                .findByIdOptional(collectionId)
                .map(collection -> ensembleId.equals(collection.getEnsembleId()) && !collection.isArchived())
                .orElse(false);
    }

    /**
     * Before an ensemble is deleted: its released collections are no longer released, since nobody
     * would be left to see them (the collections themselves stay, without the ensemble).
     */
    public void withdrawReleases(final UUID ensembleId) {
        repository
                .findReleasedTo(ensembleId)
                .forEach(collection -> collection.setVisibility(CollectionVisibility.ADMINS_ONLY));
    }

    /**
     * Puts the collection aside. Not one an ensemble uses for trying out pieces: new pieces would go
     * into a collection nobody comes across.
     */
    public void archive(final String id) {
        SheetCollectionEntity entity = repository.require(id);
        List<EnsembleEntity> triedOutBy = ensembleRepository.findByTrialCollection(entity.getId());
        if (!triedOutBy.isEmpty()) {
            throw new ConflictException("The ensemble '" + triedOutBy.getFirst().getName()
                    + "' uses this collection for trying out pieces");
        }
        entity.setArchived(true);
    }

    public void unarchive(final String id) {
        repository.require(id).setArchived(false);
    }

    public void delete(final String id) {
        SheetCollectionEntity entity = repository.require(id);
        // Items aren't cascaded from the collection: delete them (and text items' attachments, so
        // their documents' ref counts drop) instead of leaving orphaned rows behind
        for (CollectionItemEntity item : new ArrayList<>(entity.getItems())) {
            if (item instanceof TextCollectionItemEntity textItem && textItem.getAttachment() != null) {
                cleanUpAttachment(textItem);
            }
            entity.getItems().remove(item);
            collectionItemRepository.delete(item);
        }
        resourcesDeleted.fire(new ResourcesDeleted(Set.of(entity.getId())));
        // Through the entities, not only the foreign key: ensembles are in the second-level cache
        ensembleRepository
                .findByTrialCollection(entity.getId())
                .forEach(ensemble -> ensemble.setTrialCollectionId(null));
        repository.delete(entity);
    }

    public PaginatedResponse<CollectionItem> listItems(
            final String collectionId, final PaginationRequest pagination, final boolean myPartsOnly) {
        SheetCollectionEntity collection = repository.require(collectionId);

        List<CollectionItemEntity> source = collection.getItems();

        // The caller's own and stand-in parts (active seats), shown per piece in the collection
        // view; "my parts only" keeps the pieces with one of them, the same definition
        SheetReader reader = sheetAccessPolicy.reader();
        Set<String> ownInstrumentIds = access.ownInstrumentIds();
        Set<String> standInInstrumentIds = access.standInInstrumentIds();
        List<PreferredParts.Preference> preferences = access.partPreferences(collection.getEnsembleId());

        List<CollectionItem> items = new ArrayList<>();
        for (int i = 0; i < source.size(); i++) {
            CollectionItemEntity entity = source.get(i);
            CollectionItem dto = collectionItemMapper.toDto(entity);
            dto.setOrderNumber(i);
            if (entity instanceof SheetCollectionItemEntity sheetItem && sheetItem.getSheet() != null) {
                List<InstrumentationEntity> ownParts = partsFor(sheetItem, ownInstrumentIds, reader);
                dto.setMyInstrumentations(toDtos(ownParts, reader));
                dto.setPreferredPartIds(PreferredParts.preferredIds(ownParts, preferences));
                dto.setStandInInstrumentations(toDtos(partsFor(sheetItem, standInInstrumentIds, reader), reader));
            }
            boolean matchesFilter = !myPartsOnly
                    || !dto.getMyInstrumentations().isEmpty()
                    || !dto.getStandInInstrumentations().isEmpty();
            if (matchesFilter) {
                items.add(dto);
            }
        }
        return PaginatedResponse.all(items);
    }

    /** The piece's parts the caller reads for these instruments, by instrument name and part label. */
    private static List<InstrumentationEntity> partsFor(
            final SheetCollectionItemEntity item, final Set<String> instrumentIds, final SheetReader reader) {
        if (instrumentIds.isEmpty()) {
            return List.of();
        }
        return item.getSheet().getInstrumentations().stream()
                .filter(part -> instrumentIds.contains(part.instrumentId()))
                .filter(reader::readsPart)
                .sorted(InstrumentationEntity.ORDER)
                .toList();
    }

    private List<Instrumentation> toDtos(final List<InstrumentationEntity> parts, final SheetReader reader) {
        return parts.stream()
                .map(instrumentationMapper::toDto)
                // Only the documents the caller reads, as on the sheet (no full score for substitutes)
                .map(reader::limit)
                .collect(Collectors.toCollection(ArrayList::new));
    }

    public void addItem(final String collectionId, final CreateCollectionItem createCollectionItem) {
        SheetCollectionEntity collection = repository.require(collectionId);

        CollectionItemEntity itemEntity;
        if (createCollectionItem.getType() == CollectionItemType.SHEET) {
            if (createCollectionItem.getSheetId() == null) {
                throw new ValidationException("sheetId is required for SHEET items");
            }
            SheetMusicEntity sheetEntity = sheetRepository.require(createCollectionItem.getSheetId());
            SheetCollectionItemEntity sheetItem = collectionItemMapper.fromSheetDto(createCollectionItem);
            sheetItem.setSheet(sheetEntity);
            itemEntity = sheetItem;
        } else {
            if (createCollectionItem.getTextContent() == null
                    || createCollectionItem.getTextContent().isBlank()) {
                throw new ValidationException("textContent is required for TEXT items");
            }
            checkDuration("A text item", createCollectionItem.getDuration());
            itemEntity = collectionItemMapper.fromTextDto(createCollectionItem);
        }

        collectionItemRepository.persistAndFlush(itemEntity);
        collection.getItems().add(itemEntity);
    }

    /** Adds the sheets at the end, in this order; one that is already in the collection is left out. */
    public AddSheetsResult addSheets(final String collectionId, final List<UUID> sheetIds) {
        final SheetCollectionEntity collection = repository.require(collectionId);
        final Set<UUID> requested = new LinkedHashSet<>(sheetIds);
        final Set<UUID> missing = new LinkedHashSet<>(requested);
        collection.getItems().stream()
                .filter(SheetCollectionItemEntity.class::isInstance)
                .map(item -> ((SheetCollectionItemEntity) item).getSheet().getId())
                .forEach(missing::remove);
        for (SheetMusicEntity sheet : requireSheets(missing)) {
            final SheetCollectionItemEntity item = new SheetCollectionItemEntity();
            item.setSheet(sheet);
            collectionItemRepository.persist(item);
            collection.getItems().add(item);
        }
        return new AddSheetsResult(missing.size(), requested.size() - missing.size());
    }

    /** The sheets in this order; fails with 404 when one of them doesn't exist. */
    private List<SheetMusicEntity> requireSheets(final Set<UUID> ids) {
        final List<SheetMusicEntity> sheets = sheetRepository.findInOrder(List.copyOf(ids), SheetMusicEntity::getId);
        final Set<UUID> unknown = new LinkedHashSet<>(ids);
        sheets.forEach(sheet -> unknown.remove(sheet.getId()));
        if (!unknown.isEmpty()) {
            throw new EntityNotFoundException("SheetMusic", unknown.iterator().next());
        }
        return sheets;
    }

    public void updateItem(final String collectionId, final String itemId, final CollectionItem dto) {
        CollectionItemEntity itemEntity = itemOf(collectionId, itemId);
        if (itemEntity instanceof SheetCollectionItemEntity sheetItem) {
            collectionItemMapper.updateSheetItem(sheetItem, dto);
        } else if (itemEntity instanceof TextCollectionItemEntity textItem) {
            checkDuration("A text item", dto.getDuration());
            collectionItemMapper.updateTextItem(textItem, dto);
        }
    }

    private static void checkVenue(final String venue) {
        if (venue != null && venue.length() > MAX_VENUE_LENGTH) {
            throw new ValidationException("A venue has at most " + MAX_VENUE_LENGTH + " characters");
        }
    }

    private static void checkDuration(final String what, final Duration duration) {
        if (duration != null && (duration.isNegative() || duration.compareTo(Duration.ofDays(1)) >= 0)) {
            throw new ValidationException(what + " takes between 0 minutes and less than a day");
        }
    }

    public PaginatedResponse<SheetCollection> findCollectionsForSheet(
            final String sheetId, final PaginationRequest pagination) {
        UUID sheetUuid = UUID.fromString(sheetId);
        PaginatedEntities<SheetCollectionEntity> result = repository.findBySheetId(sheetUuid, pagination, reader());
        return PaginatedResponse.of(
                result.data().stream()
                        .map(entity -> {
                            SheetCollection dto = mapper.toDto(entity);
                            dto.setItems(dto.getItems().stream()
                                    .filter(item -> sheetUuid.equals(item.getSheetId()))
                                    .toList());
                            return dto;
                        })
                        .toList(),
                pagination.getPage(),
                result.totalCount());
    }

    /** When and where the sheet was played, as far as the caller may see the setlists; the latest first. */
    public List<Performance> findPerformances(final String sheetId) {
        return repository.findPerformances(UUID.fromString(sheetId), performances(null));
    }

    /** The concerts within a period that have pieces, as far as the caller may see them; the earliest first. */
    public List<SheetCollection> findConcerts(final LocalDate from, final LocalDate to, final UUID ensembleId) {
        return repository.findConcerts(from, to, performances(ensembleId)).stream()
                .map(mapper::toDto)
                .toList();
    }

    /** The performances the caller may see, of one ensemble or, with {@code null}, of all. */
    public Performances performances(final UUID ensembleId) {
        return new Performances(reader(), ensembleId);
    }

    /** The performances of each of these sheets, the latest first; those without one are missing. */
    public Map<UUID, List<SheetPerformance>> findPerformances(
            final Collection<UUID> sheetIds, final Performances performances) {
        return repository.findPerformances(sheetIds, performances).stream()
                .collect(Collectors.groupingBy(SheetPerformance::sheetId));
    }

    /** When each of these sheets was last played; those without a performance are missing. */
    public Map<UUID, LocalDate> findLastPlayed(final Collection<UUID> sheetIds, final Performances performances) {
        return repository.findLastPlayed(sheetIds, performances);
    }

    public void reorderItems(final String collectionId, final List<String> orderedIds) {
        SheetCollectionEntity collection = repository.require(collectionId);
        List<CollectionItemEntity> currentItems = collection.getItems();
        // Validate all IDs belong to this collection before touching anything
        orderedIds.forEach(id -> currentItems.stream()
                .filter(item -> item.getId().toString().equals(id))
                .findFirst()
                .orElseThrow(() -> new EntityNotFoundException("CollectionItem", id)));
        // ... and every item exactly once: with a subset or duplicates, the untouched rows keep their
        // old positions, which collide with the new 0..N-1 on the (collection, items_order) key.
        if (orderedIds.size() != currentItems.size() || new HashSet<>(orderedIds).size() != orderedIds.size()) {
            throw new ValidationException("The new order must list every item of the collection exactly once ("
                    + currentItems.size() + " items, got " + orderedIds.size() + " IDs)");
        }
        // Update items_order directly (bypassing Envers: the audit history doesn't record a
        // reorder). Two passes: first shift all rows to a high temporary offset so the final
        // 0..N values don't collide with existing ones while rows are being updated one by one
        // (the join table has a PK on (sheet_collections_id, items_order) that enforces
        // uniqueness per statement, so a single-pass update can hit transient duplicates).
        UUID collUUID = UUID.fromString(collectionId);
        int offset = orderedIds.size() + 1000;
        for (int i = 0; i < orderedIds.size(); i++) {
            collectionItemRepository.setPosition(collUUID, UUID.fromString(orderedIds.get(i)), offset + i);
        }
        for (int i = 0; i < orderedIds.size(); i++) {
            collectionItemRepository.setPosition(collUUID, UUID.fromString(orderedIds.get(i)), i);
        }
    }

    public void removeItem(final String collectionId, final String itemId) {
        CollectionItemEntity itemEntity = itemOf(collectionId, itemId);
        if (itemEntity instanceof TextCollectionItemEntity textItem && textItem.getAttachment() != null) {
            cleanUpAttachment(textItem);
        }
        // Taking it out of the ordered list loads that list: Hibernate rewrites the positions
        repository.findById(UUID.fromString(collectionId)).getItems().remove(itemEntity);
        collectionItemRepository.delete(itemEntity);
    }

    /**
     * A sheet being deleted leaves the collections it is in: its items would block the delete. The
     * event also names parts and collections; those are in no collection as sheets.
     */
    void onResourcesDeleted(@Observes final ResourcesDeleted event) {
        for (final SheetCollectionEntity collection : repository.findContainingSheets(event.resourceIds())) {
            final List<CollectionItemEntity> toRemove = collection.getItems().stream()
                    .filter(item -> item instanceof SheetCollectionItemEntity sheetItem
                            && sheetItem.getSheet() != null
                            && event.resourceIds().contains(sheetItem.getSheet().getId()))
                    .toList();
            for (final CollectionItemEntity item : toRemove) {
                collection.getItems().remove(item);
                collectionItemRepository.delete(item);
            }
        }
    }

    public record TextItemAttachment(String identifier, AttachmentEntity attachment) {}

    public List<TextItemAttachment> getTextItemAttachments(final String collectionId) {
        SheetCollectionEntity collection =
                repository.findByIdOptional(UUID.fromString(collectionId)).orElse(null);
        if (collection == null) {
            return List.of();
        }
        return collection.getItems().stream()
                .filter(TextCollectionItemEntity.class::isInstance)
                .map(TextCollectionItemEntity.class::cast)
                .filter(t -> t.getAttachment() != null && t.getAttachment().getDocument() != null)
                .map(t -> new TextItemAttachment(t.getIdentifier() != null ? t.getIdentifier() : "", t.getAttachment()))
                .toList();
    }

    // ── Text item attachment ───────────────────────────────────────────────────

    public Attachment attachDocument(
            final String collectionId, final String itemId, final String filename, final InputStream inputStream)
            throws IOException, NoSuchAlgorithmException {
        TextCollectionItemEntity textItem = loadTextItem(collectionId, itemId);
        if (textItem.getAttachment() != null) {
            cleanUpAttachment(textItem);
        }
        // save() creates the Document + Attachment (with refcount) in one step
        DocumentUpload upload = documentStore.save(filename, inputStream, AttachmentType.PROGRAM_NOTE);
        AttachmentEntity attachment =
                attachmentRepository.findById(upload.attachment().getId());
        textItem.setAttachment(attachment);
        return upload.attachment();
    }

    public void removeAttachment(final String collectionId, final String itemId) {
        TextCollectionItemEntity textItem = loadTextItem(collectionId, itemId);
        if (textItem.getAttachment() == null) {
            return;
        }
        cleanUpAttachment(textItem);
    }

    /**
     * The item, only if it belongs to this collection (one query, the item list isn't loaded).
     * Access is checked on the collection in the URL, so an item of any other collection, possibly
     * one the caller may not see, answers 404 too.
     */
    private CollectionItemEntity itemOf(final String collectionId, final String itemId) {
        return collectionItemRepository
                .findInCollection(UUID.fromString(collectionId), UUID.fromString(itemId))
                .orElseThrow(() -> new EntityNotFoundException("CollectionItem", itemId));
    }

    private TextCollectionItemEntity loadTextItem(final String collectionId, final String itemId) {
        CollectionItemEntity entity = itemOf(collectionId, itemId);
        if (!(entity instanceof TextCollectionItemEntity textItem)) {
            throw new ValidationException("Attachments are only supported for TEXT items");
        }
        return textItem;
    }

    private void cleanUpAttachment(final TextCollectionItemEntity textItem) {
        String attachmentId = textItem.getAttachment().getId().toString();
        textItem.setAttachment(null);
        collectionItemRepository.getEntityManager().flush();
        attachmentLinkService.deleteAttachment(attachmentId);
    }
}
