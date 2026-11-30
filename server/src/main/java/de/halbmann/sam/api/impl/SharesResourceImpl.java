package de.halbmann.sam.api.impl;

import de.halbmann.sam.api.boundary.SharesResource;
import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.shares.CreateShareRequest;
import de.halbmann.sam.api.entity.shares.ShareResponse;
import de.halbmann.sam.api.entity.shares.ShareType;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.shares.controller.ShareService;
import de.halbmann.sam.security.AccessContext;
import de.halbmann.sam.security.CurrentUserService;
import de.halbmann.sam.security.Roles;
import io.quarkus.security.Authenticated;
import io.quarkus.security.ForbiddenException;
import jakarta.annotation.security.RolesAllowed;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import java.util.UUID;

/**
 * Authenticated implementation of {@link SharesResource}.
 * All operations are automatically scoped to the calling user via {@link CurrentUserService}.
 * Creating a share publishes the resource to anyone holding the link, so it requires a write role;
 * listing and revoking stay open because they only ever touch the caller's own shares. Admins list
 * and revoke everyone's.
 */
@Authenticated
@RequestScoped
public class SharesResourceImpl implements SharesResource {

    @Inject
    ShareService shareService;

    @Inject
    CurrentUserService currentUserService;

    @Inject
    SheetCollectionService collectionService;

    @Inject
    AccessContext access;

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN, Roles.CONDUCTOR})
    public ShareResponse create(CreateShareRequest request) {
        boolean collection = request.getResourceType() == ShareType.COLLECTION && request.getResourceId() != null;
        if (!access.writesEverything() && !collection) {
            // Conductors share their ensembles' collections, nothing else (ADR-0021)
            throw new ForbiddenException("Conductors share collections of ensembles they conduct");
        }
        if (collection) {
            // No share links to a collection the caller can't see (someone else's private draft),
            // and from conductors only to collections they may change
            if (access.writesEverything()) {
                collectionService.requireVisible(request.getResourceId().toString());
            } else {
                collectionService.requireWritable(request.getResourceId().toString());
            }
        }
        return shareService.create(request, currentUserService.getUserId());
    }

    @Override
    public PaginatedResponse<ShareResponse> list() {
        return shareService.listByCreator(currentUserService.getUserId());
    }

    @Override
    @RolesAllowed(Roles.ADMIN)
    public PaginatedResponse<ShareResponse> listAll() {
        return shareService.listAll();
    }

    @Override
    public void revoke(UUID id) {
        shareService.revoke(id, currentUserService.getUserId(), currentUserService.hasRole(Roles.ADMIN));
    }
}
