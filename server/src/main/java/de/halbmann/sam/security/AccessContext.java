package de.halbmann.sam.security;

import de.halbmann.sam.api.entity.ensembles.EnsembleRole;
import de.halbmann.sam.business.ensembles.boundary.EnsembleMembershipRepository;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Who the caller is for access to the music (ADR-0021): the login provider's roles, which decide
 * who administers SAM, plus the active seats of the member profile linked to the login, which
 * decide what the band's members see. Seats are read once per request, on first use.
 *
 * <p>A seat is active while its member is {@code ACTIVE}: paused and former members read nothing,
 * and setting a member active again restores their access, since the seats stay.
 */
@RequestScoped
public class AccessContext {

    @Inject
    CurrentUserService currentUserService;

    @Inject
    EnsembleMembershipRepository membershipRepository;

    private List<Seat> seats;

    public boolean isAdmin() {
        return currentUserService.hasRole(Roles.ADMIN);
    }

    public boolean isLibrarian() {
        return currentUserService.hasRole(Roles.MUSIC_LIBRARIAN);
    }

    /** OIDC subject of the caller, {@code null} for anonymous requests. */
    public String userId() {
        return currentUserService.getUserId();
    }

    /** The active seats of the member linked to the login; empty without a linked member. */
    public List<Seat> seats() {
        if (seats == null) {
            String userId = userId();
            seats = userId == null ? List.of() : membershipRepository.activeSeatsOf(userId);
        }
        return seats;
    }

    public boolean hasActiveSeat() {
        return !seats().isEmpty();
    }

    /** The ensembles the caller has an active seat in. */
    public Set<UUID> ensembleIds() {
        return seats().stream().map(Seat::ensembleId).collect(Collectors.toUnmodifiableSet());
    }

    public boolean isConductor() {
        return seats().stream().anyMatch(seat -> seat.role() == EnsembleRole.CONDUCTOR);
    }

    /** Admin, librarian and conductors read every sheet; everyone else what is released to them. */
    public boolean readsWholeArchive() {
        return isAdmin() || isLibrarian() || isConductor();
    }
}
