package de.halbmann.sam.api.impl;

import de.halbmann.sam.api.boundary.AdminAntivirusResource;
import de.halbmann.sam.api.entity.admin.AntivirusStatus;
import de.halbmann.sam.security.Roles;
import de.halbmann.sam.storage.malware.ScannerState;
import de.halbmann.sam.storage.malware.VirusScanner;
import io.quarkus.security.Authenticated;
import jakarta.annotation.security.RolesAllowed;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import java.time.Instant;

@Authenticated
@RequestScoped
public class AdminAntivirusResourceImpl implements AdminAntivirusResource {

    @Inject
    VirusScanner virusScanner;

    @Override
    @RolesAllowed(Roles.ADMIN)
    public AntivirusStatus status() {
        ScannerState state = virusScanner.state();
        return new AntivirusStatus(
                state.enabled(),
                state.reachable(),
                state.version(),
                state.signaturesFrom(),
                state.signaturesOutdated(Instant.now()));
    }
}
