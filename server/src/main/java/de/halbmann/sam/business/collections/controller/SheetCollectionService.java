package de.halbmann.sam.business.collections.controller;

import de.halbmann.sam.api.entity.collections.CollectionInstrument;
import de.halbmann.sam.api.entity.collections.CollectionItem;
import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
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
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository.InstrumentPieces;
import de.halbmann.sam.business.collections.entity.CollectionItemEntity;
import de.halbmann.sam.business.collections.entity.SheetCollectionEntity;
import de.halbmann.sam.business.collections.entity.SheetCollectionItemEntity;
import de.halbmann.sam.business.collections.entity.TextCollectionItemEntity;
import de.halbmann.sam.business.documents.boundary.AttachmentRepository;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.documents.controller.DocumentStore;
import de.halbmann.sam.business.documents.controller.DownloadNames;
import de.halbmann.sam.business.documents.entity.AttachmentEntity;
import de.halbmann.sam.business.ensembles.boundary.EnsembleMembershipRepository;
import de.halbmann.sam.business.ensembles.boundary.EnsembleRepository;
import de.halbmann.sam.business.instruments.controller.InstrumentMapper;
import de.halbmann.sam.business.members.boundary.MemberRepository;
import de.halbmann.sam.business.shared.event.ResourcesDeleted;
import de.halbmann.sam.business.sheets.boundary.SheetReader;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.controller.InstrumentationMapper;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.sam.core.entity.PaginatedEntities;
import de.halbmann.sam.core.exception.EntityNotFoundException;
import de.halbmann.sam.core.exception.ValidationException;
import de.halbmann.sam.security.AccessContext;
import de.halbmann.sam.security.CurrentUserService;
import de.halbmann.sam.security.SheetAccessPolicy;
import io.quarkus.security.ForbiddenException;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.io.IOException;
import java.io.InputStream;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@ApplicationScoped
@Transactional
public class SheetCollectionService {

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
    MemberRepository memberRepository;

    @Inject
    EnsembleMembershipRepository membershipRepository;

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
                LocalDate.now());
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
        SheetCollectionEntity entity = repository
                .findByIdOptional(UUID.fromString(id))
                .orElseThrow(() -> new EntityNotFoundException("SheetCollection", id));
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
        if (!conductorMayHave(entity.getEnsembleId(), entity.getVisibility(), entity.getCreatedBy())) {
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
        if (!conductorMayHave(dto.getEnsembleId(), visibility, createdBy)) {
            throw new ForbiddenException("Only collections of ensembles you conduct");
        }
    }

    /**
     * A collection a conductor may write: one of an ensemble they conduct, or their own draft
     * ({@code PRIVATE}) without an ensemble.
     */
    private boolean conductorMayHave(
            final UUID ensembleId, final CollectionVisibility visibility, final String createdBy) {
        if (ensembleId != null) {
            return access.conductorOf().contains(ensembleId);
        }
        return visibility == CollectionVisibility.PRIVATE && createdBy != null && createdBy.equals(access.userId());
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
        PaginatedEntities<SheetCollectionEntity> result =
                repository.findCollections(filter, filter.getName(), filter.getType(), reader());
        PaginatedResponse<SheetCollection> response = new PaginatedResponse<>();
        response.setData(result.data().stream().map(mapper::toDto).toList());
        response.setPage(filter.getPage());
        response.setSize(response.getData().size());
        response.setTotalCount(result.totalCount());
        return response;
    }

    public SheetCollection add(final SheetCollection dto) {
        SheetCollectionEntity entity = mapper.fromDto(dto);
        if (entity.getVisibility() == null) {
            entity.setVisibility(CollectionVisibility.ADMINS_ONLY);
        }
        checkVisibility(entity);
        entity.setCreatedBy(currentUserService.getUserId());
        repository.persistAndFlush(entity);
        return mapper.toDto(entity);
    }

    public SheetCollection load(final String id) {
        SheetCollectionEntity entity = repository
                .findByIdOptional(UUID.fromString(id))
                .orElseThrow(() -> new EntityNotFoundException("SheetCollection", id));
        return mapper.toDto(entity);
    }

    /** The instruments with parts in the collection, ordered by label, with their piece counts. */
    public List<CollectionInstrument> instruments(final String id) {
        return repository.findInstrumentsWithParts(UUID.fromString(id)).stream()
                .sorted(Comparator.comparing(
                        (InstrumentPieces row) -> DownloadNames.instrumentLabel(row.instrument()),
                        String.CASE_INSENSITIVE_ORDER))
                .map(row -> {
                    CollectionInstrument dto = new CollectionInstrument();
                    dto.setInstrument(instrumentMapper.toDto(row.instrument()));
                    dto.setPieceCount(row.pieceCount());
                    return dto;
                })
                .toList();
    }

    public void update(final String id, final SheetCollection dto) {
        SheetCollectionEntity entity = repository
                .findByIdOptional(UUID.fromString(id))
                .orElseThrow(() -> new EntityNotFoundException("SheetCollection", id));
        CollectionVisibility previous = entity.getVisibility();
        mapper.update(entity, dto);
        if (entity.getVisibility() == null) {
            entity.setVisibility(previous);
        }
        checkVisibility(entity);
    }

    /** Whether the collection exists and belongs to the ensemble. */
    public boolean belongsTo(final UUID collectionId, final UUID ensembleId) {
        return repository
                .findByIdOptional(collectionId)
                .map(collection -> ensembleId.equals(collection.getEnsembleId()))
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

    public void delete(final String id) {
        SheetCollectionEntity entity = repository
                .findByIdOptional(UUID.fromString(id))
                .orElseThrow(() -> new EntityNotFoundException("SheetCollection", id));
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
            final String collectionId,
            final PaginationRequest pagination,
            final boolean myPartsOnly,
            final String userId) {
        SheetCollectionEntity collection = repository
                .findByIdOptional(UUID.fromString(collectionId))
                .orElseThrow(() -> new EntityNotFoundException("SheetCollection", collectionId));

        List<CollectionItemEntity> source = collection.getItems();
        Set<String> myInstrumentIds = myPartsOnly && userId != null ? resolveInstrumentIds(userId) : null;

        SheetReader reader = sheetAccessPolicy.reader();
        Set<String> ownInstrumentIds = access.seatInstrumentIds();
        Set<String> standInInstrumentIds = access.standInInstrumentIds();

        List<CollectionItem> items = new ArrayList<>();
        for (int i = 0; i < source.size(); i++) {
            CollectionItemEntity entity = source.get(i);
            boolean matchesFilter = myInstrumentIds == null
                    || (entity instanceof SheetCollectionItemEntity sheetItem
                            && sheetItem.getSheet() != null
                            && sheetItem.getSheet().getInstrumentations().stream()
                                    .anyMatch(inst -> inst.getInstrument() != null
                                            && myInstrumentIds.contains(
                                                    inst.getInstrument().getId())));
            if (matchesFilter) {
                CollectionItem dto = collectionItemMapper.toDto(entity);
                dto.setOrderNumber(i);
                if (entity instanceof SheetCollectionItemEntity sheetItem && sheetItem.getSheet() != null) {
                    // The caller's own and stand-in parts, highlighted in the collection view
                    dto.setMyInstrumentations(partsFor(sheetItem, ownInstrumentIds, reader));
                    dto.setStandInInstrumentations(partsFor(sheetItem, standInInstrumentIds, reader));
                }
                items.add(dto);
            }
        }
        PaginatedResponse<CollectionItem> response = new PaginatedResponse<>();
        response.setData(items);
        response.setPage(0);
        response.setSize(items.size());
        response.setTotalCount((long) items.size());
        return response;
    }

    /** The piece's parts the caller reads for these instruments, by instrument name and part label. */
    private List<Instrumentation> partsFor(
            final SheetCollectionItemEntity item, final Set<String> instrumentIds, final SheetReader reader) {
        if (instrumentIds.isEmpty()) {
            return new ArrayList<>();
        }
        return item.getSheet().getInstrumentations().stream()
                .filter(part -> part.getInstrument() != null
                        && instrumentIds.contains(part.getInstrument().getId()))
                .filter(reader::readsPart)
                .sorted(Comparator.comparing((InstrumentationEntity part) ->
                                part.getInstrument().getName())
                        .thenComparing(part -> Objects.requireNonNullElse(part.getPartLabel(), "")))
                .map(instrumentationMapper::toDto)
                .collect(Collectors.toCollection(ArrayList::new));
    }

    private Set<String> resolveInstrumentIds(final String userId) {
        return memberRepository
                .findByUserId(userId)
                .map(member -> sheetAccessPolicy
                        .reader()
                        .readablePartInstruments(membershipRepository.instrumentIdsOf(member)))
                .orElse(Set.of());
    }

    public void addItem(final String collectionId, final CreateCollectionItem createCollectionItem) {
        SheetCollectionEntity collection = repository
                .findByIdOptional(UUID.fromString(collectionId))
                .orElseThrow(() -> new EntityNotFoundException("SheetCollection", collectionId));

        CollectionItemEntity itemEntity;
        if (createCollectionItem.getType() == CollectionItemType.SHEET) {
            if (createCollectionItem.getSheetId() == null) {
                throw new ValidationException("sheetId is required for SHEET items");
            }
            SheetMusicEntity sheetEntity = sheetRepository
                    .findByIdOptional(createCollectionItem.getSheetId())
                    .orElseThrow(() -> new EntityNotFoundException(
                            "Sheet", createCollectionItem.getSheetId().toString()));
            SheetCollectionItemEntity sheetItem = collectionItemMapper.fromSheetDto(createCollectionItem);
            sheetItem.setSheet(sheetEntity);
            itemEntity = sheetItem;
        } else {
            if (createCollectionItem.getTextContent() == null
                    || createCollectionItem.getTextContent().isBlank()) {
                throw new ValidationException("textContent is required for TEXT items");
            }
            itemEntity = collectionItemMapper.fromTextDto(createCollectionItem);
        }

        collectionItemRepository.persistAndFlush(itemEntity);
        collection.getItems().add(itemEntity);
    }

    public void updateItem(final String collectionId, final String itemId, final CollectionItem dto) {
        CollectionItemEntity itemEntity = itemOf(collectionId, itemId);
        if (itemEntity instanceof SheetCollectionItemEntity sheetItem) {
            collectionItemMapper.updateSheetItem(sheetItem, dto);
        } else if (itemEntity instanceof TextCollectionItemEntity textItem) {
            collectionItemMapper.updateTextItem(textItem, dto);
        }
    }

    public PaginatedResponse<SheetCollection> findCollectionsForSheet(
            final String sheetId, final PaginationRequest pagination) {
        UUID sheetUuid = UUID.fromString(sheetId);
        PaginatedEntities<SheetCollectionEntity> result = repository.findBySheetId(sheetUuid, pagination, reader());
        PaginatedResponse<SheetCollection> response = new PaginatedResponse<>();
        response.setData(result.data().stream()
                .map(entity -> {
                    SheetCollection dto = mapper.toDto(entity);
                    dto.setItems(dto.getItems().stream()
                            .filter(item -> sheetUuid.equals(item.getSheetId()))
                            .toList());
                    return dto;
                })
                .toList());
        response.setPage(pagination.getPage());
        response.setSize(response.getData().size());
        response.setTotalCount(result.totalCount());
        return response;
    }

    public void reorderItems(final String collectionId, final List<String> orderedIds) {
        SheetCollectionEntity collection = repository
                .findByIdOptional(UUID.fromString(collectionId))
                .orElseThrow(() -> new EntityNotFoundException("SheetCollection", collectionId));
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
     * Removes every collection item referencing the given sheet, so that collection membership
     * never blocks deleting the sheet itself.
     */
    public void removeSheetFromAllCollections(final UUID sheetId) {
        final PaginationRequest all = new PaginationRequest();
        all.setSize(-1);
        for (final SheetCollectionEntity collection :
                repository.findBySheetId(sheetId, all, null).data()) {
            final List<CollectionItemEntity> toRemove = collection.getItems().stream()
                    .filter(item -> item instanceof SheetCollectionItemEntity sheetItem
                            && sheetItem.getSheet() != null
                            && sheetId.equals(sheetItem.getSheet().getId()))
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
