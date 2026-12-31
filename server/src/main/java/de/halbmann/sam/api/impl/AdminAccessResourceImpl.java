package de.halbmann.sam.api.impl;

import de.halbmann.sam.api.boundary.AdminAccessResource;
import de.halbmann.sam.api.entity.admin.AccessStatus;
import de.halbmann.sam.security.Roles;
import de.halbmann.sam.security.SheetAccessPolicy;
import io.quarkus.security.Authenticated;
import jakarta.annotation.security.RolesAllowed;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;

@Authenticated
@RequestScoped
public class AdminAccessResourceImpl implements AdminAccessResource {

    @Inject
    SheetAccessPolicy sheetAccessPolicy;

    @Override
    @RolesAllowed(Roles.ADMIN)
    public AccessStatus status() {
        return new AccessStatus(sheetAccessPolicy.releasedOnly());
    }
}
