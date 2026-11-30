package de.halbmann.sam.security;

import de.halbmann.sam.business.members.boundary.MemberReader;
import io.quarkus.arc.Arc;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/**
 * Which members the caller sees (ADR-0021): with {@code sam.access.released-only} on, everyone but
 * the music librarian and the admin sees only the members of their own ensembles (the member list,
 * a member, an ensemble's roster). Off, every login sees every member, as before. Personal data is
 * a separate matter ({@code PersonalDataAccess}).
 */
@ApplicationScoped
public class MemberAccessPolicy {

    @Inject
    AccessContext access;

    @Inject
    SheetAccessPolicy sheetAccessPolicy;

    /**
     * The caller's reader.
     *
     * @throws IllegalStateException outside a request, while released-only reading is on
     */
    public MemberReader reader() {
        if (!sheetAccessPolicy.releasedOnly()) {
            return MemberReader.ALL;
        }
        if (!Arc.container().requestContext().isActive()) {
            throw new IllegalStateException(
                    "No request, so no caller to limit members to; pass MemberReader.ALL in background jobs");
        }
        if (access.isAdmin() || access.isLibrarian()) {
            return MemberReader.ALL;
        }
        return MemberReader.inEnsembles(access.ensembleIds());
    }
}
