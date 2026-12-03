package de.halbmann.sam.business.shares.controller;

import de.halbmann.sam.api.entity.eventlog.EventType;
import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.shares.*;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository;
import de.halbmann.sam.business.collections.entity.SheetCollectionEntity;
import de.halbmann.sam.business.collections.entity.SheetCollectionItemEntity;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.documents.controller.DownloadNames;
import de.halbmann.sam.business.eventlog.controller.EventLogService;
import de.halbmann.sam.business.instruments.boundary.InstrumentRepository;
import de.halbmann.sam.business.members.boundary.MemberRepository;
import de.halbmann.sam.business.shared.event.InstrumentDeleting;
import de.halbmann.sam.business.shared.event.ResourcesDeleted;
import de.halbmann.sam.business.shares.boundary.ShareRepository;
import de.halbmann.sam.business.shares.entity.ShareEntity;
import de.halbmann.sam.business.sheets.boundary.InstrumentationRepository;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.sam.core.exception.ConflictException;
import de.halbmann.sam.core.exception.EntityNotFoundException;
import de.halbmann.sam.core.exception.ValidationException;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Business logic for share-link lifecycle: creation, listing, revocation, and token validation.
 *
 * <p>Also responsible for building the public-facing {@link PublicShareInfo} response and for
 * resolving human-readable resource labels used in the authenticated shares overview.
 */
@ApplicationScoped
public class ShareService {

    @Inject
    ShareRepository shareRepository;

    @Inject
    ShareMapper shareMapper;

    @Inject
    InstrumentationRepository instrumentationRepository;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    SheetCollectionRepository collectionRepository;

    @Inject
    AttachmentLinkService attachmentLinkService;

    @Inject
    EventLogService eventLogService;

    @Inject
    MemberRepository memberRepository;

    @Inject
    InstrumentRepository instrumentRepository;

    @Transactional
    public ShareResponse create(CreateShareRequest request, String creatorUserId) {
        if (request == null || request.getResourceType() == null || request.getResourceId() == null) {
            throw new ValidationException("resourceType and resourceId are required");
        }
        requireResourceExists(request.getResourceType(), request.getResourceId());
        Set<String> instrumentIds = requireInstruments(request);

        ShareEntity entity = new ShareEntity();
        entity.setCreatorUserId(creatorUserId);
        entity.setResourceType(request.getResourceType());
        entity.setResourceId(request.getResourceId());
        entity.setExpiresAt(request.getExpiresAt());
        entity.setInstrumentIds(instrumentIds);
        shareRepository.persistAndFlush(entity);

        Map<String, Object> details = instrumentIds.isEmpty()
                ? Map.of("shareId", entity.getId().toString())
                : Map.of(
                        "shareId",
                        entity.getId().toString(),
                        "instrumentIds",
                        instrumentIds.stream().sorted().toList());
        eventLogService.log(
                EventType.SHARE_CREATED,
                request.getResourceType().name().toLowerCase(Locale.ROOT),
                request.getResourceId(),
                details,
                entity.getId());

        return toDto(entity);
    }

    /** The instruments a collection link is limited to; each must exist. Other links can't be limited. */
    private Set<String> requireInstruments(CreateShareRequest request) {
        List<String> ids = request.getInstrumentIds();
        if (ids == null || ids.isEmpty()) {
            return new HashSet<>();
        }
        if (request.getResourceType() != ShareType.COLLECTION) {
            throw new ValidationException("Only collection links can be limited to instruments");
        }
        Set<String> instrumentIds = new HashSet<>();
        for (String id : ids) {
            if (id == null || id.isBlank()) {
                throw new ValidationException("instrumentIds must not contain blank IDs");
            }
            if (instrumentRepository.findByIdOptional(id).isEmpty()) {
                throw new EntityNotFoundException("instrument", id);
            }
            instrumentIds.add(id);
        }
        return instrumentIds;
    }

    private ShareResponse toDto(ShareEntity entity) {
        ShareResponse dto = shareMapper.toDto(entity);
        List<String> ids = byLabel(entity.getInstrumentIds());
        dto.setInstrumentIds(ids);
        dto.setInstrumentNames(instrumentNames(ids));
        return dto;
    }

    /** The instrument IDs ordered by their labels, so names and IDs pair up by position. */
    private List<String> byLabel(Collection<String> instrumentIds) {
        return instrumentIds.stream()
                .sorted(Comparator.comparing(this::instrumentLabel, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    /** The instruments a link is limited to as the UI labels them, ordered by label; {@code null} for none. */
    private List<String> instrumentNames(Collection<String> instrumentIds) {
        if (instrumentIds.isEmpty()) {
            return null;
        }
        return byLabel(instrumentIds).stream().map(this::instrumentLabel).toList();
    }

    private String instrumentLabel(String instrumentId) {
        return instrumentRepository
                .findByIdOptional(instrumentId)
                .map(DownloadNames::instrumentLabel)
                .orElse(instrumentId);
    }

    /** The instrument as the UI labels it (display name, transposition); {@code null} for none. */
    private static String instrumentLabel(InstrumentationEntity instrumentation) {
        return instrumentation.getInstrument() != null
                ? DownloadNames.instrumentLabel(instrumentation.getInstrument())
                : null;
    }

    private void requireResourceExists(ShareType type, UUID id) {
        boolean exists =
                switch (type) {
                    case INSTRUMENTATION ->
                        instrumentationRepository.findByIdOptional(id).isPresent();
                    case SHEET -> sheetRepository.findByIdOptional(id).isPresent();
                    case COLLECTION -> collectionRepository.findByIdOptional(id).isPresent();
                };
        if (!exists) {
            throw new EntityNotFoundException(type.name().toLowerCase(Locale.ROOT), id);
        }
    }

    /**
     * Revokes a share. Its creator may, and so may an admin ({@code anyShare}): a leaked link, or one
     * of someone who has left, must not stay valid until its resource is deleted.
     */
    @Transactional
    public void revoke(UUID id, String requestingUserId, boolean anyShare) {
        ShareEntity entity = shareRepository.findById(id);
        if (entity == null || !(anyShare || Objects.equals(entity.getCreatorUserId(), requestingUserId))) {
            throw new EntityNotFoundException("share", id);
        }
        entity.setRevokedAt(OffsetDateTime.now());

        eventLogService.log(
                EventType.SHARE_REVOKED,
                entity.getResourceType().name().toLowerCase(Locale.ROOT),
                entity.getResourceId(),
                Map.of("shareId", id.toString()),
                id);
    }

    /**
     * Revokes every share pointing at a deleted sheet, instrumentation or collection, so a link
     * doesn't outlive its resource (shares reference resources by ID, without a foreign key).
     */
    @Transactional
    void onResourcesDeleted(@Observes ResourcesDeleted event) {
        if (event.resourceIds().isEmpty()) {
            return;
        }
        for (ShareEntity share : shareRepository.findUnrevokedByResourceIds(event.resourceIds())) {
            share.setRevokedAt(OffsetDateTime.now());
            eventLogService.log(
                    EventType.SHARE_REVOKED,
                    share.getResourceType().name().toLowerCase(Locale.ROOT),
                    share.getResourceId(),
                    Map.of("shareId", share.getId().toString(), "reason", "resource deleted"),
                    share.getId());
        }
    }

    /**
     * An instrument an active link is limited to can't be deleted (409): the link would quietly cover
     * every part. Revoked and expired links never become valid again, so they don't block the delete
     * and only lose the instrument from their limit.
     */
    @Transactional
    void onInstrumentDeleting(@Observes InstrumentDeleting event) {
        List<ShareEntity> shares = shareRepository.findLimitedToInstrument(event.instrumentId());
        long active = shares.stream().filter(ShareEntity::isValid).count();
        if (active > 0) {
            throw new ConflictException("Instrument " + event.instrumentId() + " limits " + active
                    + " active share link(s); revoke them first");
        }
        shares.forEach(share -> share.getInstrumentIds().remove(event.instrumentId()));
        shareRepository.flush();
    }

    public PaginatedResponse<ShareResponse> listByCreator(String userId) {
        return page(shareRepository.findByCreator(userId).stream()
                .map(entity -> {
                    ShareResponse dto = toDto(entity);
                    dto.setResourceLabel(resolveResourceLabel(entity));
                    return dto;
                })
                .toList());
    }

    /** Every share, with who created it (for admins). */
    public PaginatedResponse<ShareResponse> listAll() {
        return page(shareRepository.findAllNewestFirst().stream()
                .map(entity -> {
                    ShareResponse dto = toDto(entity);
                    dto.setResourceLabel(resolveResourceLabel(entity));
                    dto.setCreatorName(resolveCreatorName(entity.getCreatorUserId()));
                    return dto;
                })
                .toList());
    }

    private String resolveCreatorName(String creatorUserId) {
        if (creatorUserId == null) {
            return null;
        }
        return memberRepository
                .findByUserId(creatorUserId)
                .map(member -> member.getPerson().getName())
                .orElse(null);
    }

    private static PaginatedResponse<ShareResponse> page(List<ShareResponse> items) {
        PaginatedResponse<ShareResponse> response = new PaginatedResponse<>();
        response.setData(items);
        response.setPage(0);
        response.setSize(items.size());
        response.setTotalCount(items.size());
        return response;
    }

    private String resolveResourceLabel(ShareEntity entity) {
        if (entity.getResourceType() == ShareType.INSTRUMENTATION) {
            InstrumentationEntity instr = instrumentationRepository.findById(entity.getResourceId());
            if (instr == null) {
                return null;
            }
            String name = instr.getInstrument() != null ? instr.getInstrument().getName() : "?";
            return instr.getPartLabel() != null ? name + " " + instr.getPartLabel() : name;
        } else if (entity.getResourceType() == ShareType.COLLECTION) {
            SheetCollectionEntity col = collectionRepository.findById(entity.getResourceId());
            return col != null ? col.getName() : null;
        } else if (entity.getResourceType() == ShareType.SHEET) {
            SheetMusicEntity sheet = sheetRepository.findById(entity.getResourceId());
            return sheet != null ? sheet.getTitle() : null;
        }
        return null;
    }

    /** Returns the share entity if the token is valid, otherwise throws 404. */
    public ShareEntity validateShare(UUID token) {
        return shareRepository.findValid(token).orElseThrow(() -> new EntityNotFoundException("share", token));
    }

    /**
     * Builds the public metadata response for a share token. Throws 404 if the token does not
     * exist. For an expired or revoked token, returns only the resource title (no attachments,
     * instrumentation breakdown, or sheet list) with {@code expired} set.
     */
    @Transactional
    public PublicShareInfo getPublicInfo(UUID token) {
        ShareEntity share =
                shareRepository.findByIdOptional(token).orElseThrow(() -> new EntityNotFoundException("share", token));

        PublicShareInfo info = new PublicShareInfo();
        info.setTokenId(share.getId());
        info.setType(share.getResourceType());
        info.setExpiresAt(share.getExpiresAt());
        info.setExpired(share.isExpired() || share.isRevoked());

        if (info.isExpired()) {
            setExpiredResourceTitle(share, info);
            return info;
        }

        if (share.getResourceType() == ShareType.INSTRUMENTATION) {
            buildInstrumentationInfo(share.getResourceId(), info);
        } else if (share.getResourceType() == ShareType.COLLECTION) {
            buildCollectionInfo(share, info);
        } else if (share.getResourceType() == ShareType.SHEET) {
            buildSheetInfo(share.getResourceId(), info);
        }

        return info;
    }

    /** Sets only the display title for an expired/revoked share — no attachments or child lists. */
    private void setExpiredResourceTitle(ShareEntity share, PublicShareInfo info) {
        if (share.getResourceType() == ShareType.INSTRUMENTATION) {
            InstrumentationEntity instr = instrumentationRepository.findById(share.getResourceId());
            SheetMusicEntity sheet = instr != null ? instr.getSheet() : null;
            info.setSheetTitle(sheet != null ? sheet.getTitle() : null);
        } else if (share.getResourceType() == ShareType.COLLECTION) {
            SheetCollectionEntity collection = collectionRepository.findById(share.getResourceId());
            info.setCollectionName(collection != null ? collection.getName() : null);
        } else if (share.getResourceType() == ShareType.SHEET) {
            SheetMusicEntity sheet = sheetRepository.findById(share.getResourceId());
            info.setSheetTitle(sheet != null ? sheet.getTitle() : null);
        }
    }

    private void buildInstrumentationInfo(UUID instrumentationId, PublicShareInfo info) {
        InstrumentationEntity instr = instrumentationRepository.findById(instrumentationId);
        if (instr == null) {
            return;
        }
        SheetMusicEntity sheet = instr.getSheet();
        info.setSheetTitle(sheet != null ? sheet.getTitle() : null);
        info.setComposerName(
                sheet != null && sheet.getComposer() != null
                        ? sheet.getComposer().getName()
                        : null);
        info.setInstrumentName(instrumentLabel(instr));
        info.setPartLabel(instr.getPartLabel());
        info.setAttachments(attachmentLinkService.loadAttachmentsByInstrumentation(instrumentationId.toString()));
    }

    /**
     * The collection's pieces in programme order. A link limited to some instruments lists only
     * their parts, but every piece: the guest sees where their instrument has nothing to play.
     */
    private void buildCollectionInfo(ShareEntity share, PublicShareInfo info) {
        SheetCollectionEntity collection = collectionRepository.findById(share.getResourceId());
        if (collection == null) {
            return;
        }
        info.setCollectionName(collection.getName());
        info.setCollectionType(collection.getType());
        info.setInstrumentNames(instrumentNames(share.getInstrumentIds()));
        List<PublicShareCollectionItem> sheetItems = collection.getItems().stream()
                .filter(SheetCollectionItemEntity.class::isInstance)
                .map(SheetCollectionItemEntity.class::cast)
                .map(SheetCollectionItemEntity::getSheet)
                .map(sheet -> toCollectionItem(sheet, share))
                .toList();
        info.setSheets(sheetItems);
    }

    private PublicShareCollectionItem toCollectionItem(SheetMusicEntity sheet, ShareEntity share) {
        PublicShareCollectionItem item = new PublicShareCollectionItem();
        item.setSheetId(sheet.getId());
        item.setTitle(sheet.getTitle());
        item.setSubtitle(sheet.getSubtitle());
        item.setComposerName(sheet.getComposer() != null ? sheet.getComposer().getName() : null);
        item.setInstrumentations(sheet.getInstrumentations().stream()
                .filter(instr -> covers(share, instr))
                .map(this::toInstrumentationItem)
                .toList());
        return item;
    }

    /** Whether the link covers the part: a link limited to instruments covers only theirs. */
    public static boolean covers(ShareEntity share, InstrumentationEntity instrumentation) {
        return share.coversInstrument(
                instrumentation.getInstrument() != null
                        ? instrumentation.getInstrument().getId()
                        : null);
    }

    private PublicShareInstrumentationItem toInstrumentationItem(InstrumentationEntity instr) {
        PublicShareInstrumentationItem item = new PublicShareInstrumentationItem();
        item.setId(instr.getId());
        item.setInstrumentName(instrumentLabel(instr));
        item.setPartLabel(instr.getPartLabel());
        item.setHasAttachments(
                instr.getAttachments() != null && !instr.getAttachments().isEmpty());
        return item;
    }

    private void buildSheetInfo(UUID sheetId, PublicShareInfo info) {
        SheetMusicEntity sheet = sheetRepository.findById(sheetId);
        if (sheet == null) {
            return;
        }
        info.setSheetTitle(sheet.getTitle());
        info.setComposerName(sheet.getComposer() != null ? sheet.getComposer().getName() : null);
        List<PublicShareInstrumentationItem> items = sheet.getInstrumentations().stream()
                .sorted(Comparator.comparing(
                                (InstrumentationEntity i) -> i.getInstrument().getName())
                        .thenComparing(
                                i -> Optional.ofNullable(i.getPartLabel()).orElse("")))
                .map(this::toInstrumentationItem)
                .toList();
        info.setInstrumentations(items);
        info.setAttachments(attachmentLinkService.loadAttachmentsBySheet(sheetId.toString()));
    }

    /**
     * Returns true if the instrumentation belongs to the sheet, false otherwise.
     * Throws 404 if the sheet itself does not exist.
     */
    @Transactional
    public boolean isInstrumentationInSheet(UUID sheetId, UUID instrumentationId) {
        SheetMusicEntity sheet = sheetRepository.findById(sheetId);
        if (sheet == null) {
            throw new EntityNotFoundException("sheet", sheetId);
        }
        return sheet.getInstrumentations().stream().anyMatch(i -> i.getId().equals(instrumentationId));
    }

    /**
     * Returns true if the attachment belongs directly to the sheet (sheet-level, not instrumentation).
     * Throws 404 if the sheet itself does not exist.
     */
    @Transactional
    public boolean isAttachmentOnSheet(UUID sheetId, UUID attachmentId) {
        SheetMusicEntity sheet = sheetRepository.findById(sheetId);
        if (sheet == null) {
            throw new EntityNotFoundException("sheet", sheetId);
        }
        return sheet.getAttachments() != null
                && sheet.getAttachments().stream().anyMatch(a -> a.getId().equals(attachmentId));
    }

    /**
     * Returns true if the instrumentation belongs to any sheet in the shared collection and the link
     * covers its instrument, false otherwise. Throws 404 if the collection itself does not exist.
     */
    @Transactional
    public boolean isInstrumentationInCollection(ShareEntity share, UUID instrumentationId) {
        SheetCollectionEntity collection = collectionRepository.findById(share.getResourceId());
        if (collection == null) {
            throw new EntityNotFoundException("collection", share.getResourceId());
        }
        return collection.getItems().stream()
                .filter(SheetCollectionItemEntity.class::isInstance)
                .map(SheetCollectionItemEntity.class::cast)
                .map(SheetCollectionItemEntity::getSheet)
                .flatMap(s -> s.getInstrumentations().stream())
                .anyMatch(i -> i.getId().equals(instrumentationId) && covers(share, i));
    }

    /** Logs a SHARE_ACCESSED event for download tracking. */
    @Transactional
    public void logAccess(UUID shareId, String resourceType, UUID resourceId) {
        eventLogService.log(
                EventType.SHARE_ACCESSED, resourceType, resourceId, Map.of("shareId", shareId.toString()), shareId);
    }
}
