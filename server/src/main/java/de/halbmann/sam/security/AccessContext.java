package de.halbmann.sam.security;

import de.halbmann.sam.api.entity.ensembles.EnsembleRole;
import de.halbmann.sam.business.ensembles.boundary.EnsembleMembershipRepository;
import de.halbmann.sam.business.members.boundary.MemberRepository;
import de.halbmann.sam.business.sheets.controller.PreferredParts;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Who the caller is for access to the music (ADR-0021): the login provider's roles, which decide
 * who administers SAM, plus the active seats of the member profile linked to the login, which
 * decide what the band's members see. Seats are read once per request, on first use.
 *
 * <p>A seat is active while its member is {@code ACTIVE} and it hasn't ended ({@code activeUntil}):
 * paused and former members read nothing, and setting a member active again restores their
 * access, since the seats stay. The full archive flag counts only together with an active seat.
 */
@RequestScoped
public class AccessContext {

    @Inject
    CurrentUserService currentUserService;

    @Inject
    EnsembleMembershipRepository membershipRepository;

    @Inject
    MemberRepository memberRepository;

    private LocalDate today;

    private List<Seat> seats;

    private Boolean fullArchiveAccess;

    private List<Seat> playedSeats;

    private Set<String> ownInstrumentIds;

    private Set<String> standInInstrumentIds;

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

    /** The day seats and visibility windows are checked against: one per request, also across midnight. */
    public LocalDate today() {
        if (today == null) {
            today = LocalDate.now();
        }
        return today;
    }

    /** The active seats of the member linked to the login; empty without a linked member. */
    public List<Seat> seats() {
        if (seats == null) {
            String userId = userId();
            seats = userId == null ? List.of() : membershipRepository.activeSeatsOf(userId, today());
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

    /** The ensembles the caller conducts (an active {@code CONDUCTOR} seat). */
    public Set<UUID> conductorOf() {
        return seats().stream()
                .filter(seat -> seat.role() == EnsembleRole.CONDUCTOR)
                .map(Seat::ensembleId)
                .collect(Collectors.toUnmodifiableSet());
    }

    /** Writes everything: the music librarian and the admin. */
    public boolean writesEverything() {
        return currentUserService.isLibrarianOrAdmin();
    }

    /** The librarian, the admin, or a conductor of this ensemble. */
    public boolean managesEnsemble(final UUID ensembleId) {
        return writesEverything() || (ensembleId != null && conductorOf().contains(ensembleId));
    }

    public boolean isConductor() {
        return !conductorOf().isEmpty();
    }

    /** A member with an active seat whom the librarian gave the whole archive. */
    public boolean hasFullArchiveAccess() {
        if (fullArchiveAccess == null) {
            fullArchiveAccess = hasActiveSeat() && memberRepository.hasFullArchiveAccess(userId());
        }
        return fullArchiveAccess;
    }

    /**
     * A substitute or guest: active seats, all of them {@code SUBSTITUTE} or {@code GUEST}. They read
     * only their own instruments' parts (ADR-0021); a member who also stands in elsewhere doesn't.
     */
    public boolean isOnlySubstitute() {
        return hasActiveSeat()
                && seats().stream()
                        .allMatch(seat -> seat.role() == EnsembleRole.SUBSTITUTE || seat.role() == EnsembleRole.GUEST);
    }

    /** The instruments of the caller's active seats. */
    public Set<String> seatInstrumentIds() {
        return seats().stream()
                .map(Seat::instrumentId)
                .filter(Objects::nonNull)
                .collect(Collectors.toUnmodifiableSet());
    }

    /**
     * The instruments the caller plays, for highlighting and "my parts": those of their active
     * seats, and for a seat without an instrument its voice's {@code PRIMARY} options (decided
     * 2026-12-04). Substitute and guest seats always have an instrument.
     */
    public Set<String> ownInstrumentIds() {
        if (ownInstrumentIds == null) {
            ownInstrumentIds = playedSeats().stream().map(Seat::instrumentId).collect(Collectors.toUnmodifiableSet());
        }
        return ownInstrumentIds;
    }

    /**
     * Which of the parts for their {@link #ownInstrumentIds() own instruments} the caller's active
     * seats prefer. For a collection of an ensemble, its seats decide about the instruments they play;
     * the other instruments, and music without an ensemble, go by all seats.
     *
     * @param ensembleId the ensemble the music is for, or {@code null}
     */
    public List<PreferredParts.Preference> partPreferences(final UUID ensembleId) {
        Set<String> playedThere = playedSeats().stream()
                .filter(seat -> seat.ensembleId().equals(ensembleId))
                .map(Seat::instrumentId)
                .collect(Collectors.toUnmodifiableSet());
        return playedSeats().stream()
                .filter(seat -> seat.ensembleId().equals(ensembleId) || !playedThere.contains(seat.instrumentId()))
                .map(seat -> new PreferredParts.Preference(seat.instrumentId(), seat.preferredParts()))
                .toList();
    }

    /**
     * The active seats with the instrument they play; a seat without one stands here once for each
     * {@code PRIMARY} option of its voice.
     */
    private List<Seat> playedSeats() {
        if (playedSeats == null) {
            List<Seat> played = new ArrayList<>(seats());
            // No seats without a user, so no seat without an instrument either
            if (played.removeIf(seat -> seat.instrumentId() == null)) {
                played.addAll(membershipRepository.activeSeatsByPrimaryInstrument(userId(), today()));
            }
            playedSeats = List.copyOf(played);
        }
        return playedSeats;
    }

    /**
     * The instruments whose parts can stand in for the caller's own: the {@code ALTERNATE} and
     * {@code FALLBACK} options of their active seats' voices, without their own instruments
     * (decided 2026-12-03). Empty for substitutes and guests, who read only their own parts.
     */
    public Set<String> standInInstrumentIds() {
        if (standInInstrumentIds == null) {
            if (!hasActiveSeat() || isOnlySubstitute()) {
                standInInstrumentIds = Set.of();
            } else {
                Set<String> own = ownInstrumentIds();
                standInInstrumentIds = membershipRepository.standInInstrumentIdsOf(userId(), today()).stream()
                        .filter(id -> !own.contains(id))
                        .collect(Collectors.toUnmodifiableSet());
            }
        }
        return standInInstrumentIds;
    }

    /**
     * Admin, librarian, conductors and members with full archive access read every sheet; everyone
     * else what is released to them.
     */
    public boolean readsWholeArchive() {
        return isAdmin() || isLibrarian() || isConductor() || hasFullArchiveAccess();
    }
}
