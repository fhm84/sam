package de.halbmann.sam.security;

import io.quarkus.arc.Arc;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * Decides whether the caller may see other people's personal data (member contact details,
 * linked login, invite timestamps). Only the music librarian and the admin may; every other
 * login, and the anonymous share-link path, gets it removed.
 */
@ApplicationScoped
public class PersonalDataAccess {

    @Inject
    CurrentUserService currentUserService;

    public boolean callerMaySee() {
        // Startup and background jobs (no request) return nothing to a user
        return !Arc.container().requestContext().isActive() || currentUserService.isLibrarianOrAdmin();
    }
}
