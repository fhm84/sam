package de.halbmann.sam.business.shares.boundary;

import de.halbmann.sam.business.shared.boundary.UuidRepository;
import de.halbmann.sam.business.shares.entity.ShareEntity;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Data-access layer for {@link ShareEntity}. */
@ApplicationScoped
public class ShareRepository implements UuidRepository<ShareEntity> {
    @Override
    public String entityName() {
        return "Share";
    }

    /** Returns all shares created by the given user, newest first. */
    public List<ShareEntity> findByCreator(String userId) {
        return find("creatorUserId = ?1 order by createdAt desc", userId).list();
    }

    /** Every share, newest first. */
    public List<ShareEntity> findAllNewestFirst() {
        return find("order by createdAt desc").list();
    }

    /** Not-yet-revoked shares pointing at any of the given resources. */
    public List<ShareEntity> findUnrevokedByResourceIds(Collection<UUID> resourceIds) {
        return list("resourceId in ?1 and revokedAt is null", resourceIds);
    }

    /** Every share limited to the instrument, revoked and expired ones included. */
    public List<ShareEntity> findLimitedToInstrument(String instrumentId) {
        return list("?1 member of instrumentIds", instrumentId);
    }

    /**
     * Looks up a share by token and returns it only if it is still valid (not expired, not
     * revoked). Returns {@link Optional#empty()} for unknown, expired, or revoked tokens.
     */
    public Optional<ShareEntity> findValid(UUID id) {
        return findByIdOptional(id).filter(ShareEntity::isValid);
    }
}
