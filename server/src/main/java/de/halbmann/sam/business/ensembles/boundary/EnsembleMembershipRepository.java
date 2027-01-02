package de.halbmann.sam.business.ensembles.boundary;

import de.halbmann.sam.api.entity.ensembles.EnsembleRole;
import de.halbmann.sam.api.entity.instruments.VoiceOptionType;
import de.halbmann.sam.api.entity.members.MembershipStatus;
import de.halbmann.sam.business.ensembles.entity.EnsembleEntity;
import de.halbmann.sam.business.ensembles.entity.EnsembleMembershipEntity;
import de.halbmann.sam.business.members.entity.MemberEntity;
import de.halbmann.sam.business.shared.boundary.UuidRepository;
import de.halbmann.sam.security.Seat;
import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@ApplicationScoped
public class EnsembleMembershipRepository implements UuidRepository<EnsembleMembershipEntity> {
    @Override
    public String entityName() {
        return "EnsembleMembership";
    }

    /**
     * The instruments a member plays across all their seats, each once. Seats without an
     * instrument (e.g. the conductor's) are skipped.
     */
    public List<String> instrumentIdsOf(final MemberEntity member) {
        return getEntityManager()
                .createQuery(
                        "select distinct em.instrument.id from EnsembleMembershipEntity em"
                                + " where em.member = :member and em.instrument is not null",
                        String.class)
                .setParameter("member", member)
                .getResultList();
    }

    /**
     * The seats of the member linked to this login that count on {@code today}: the member is
     * {@link MembershipStatus#ACTIVE} (paused and former members have none), and the seat hasn't
     * ended ({@code activeUntil} unset, or today or later).
     */
    public List<Seat> activeSeatsOf(final String userId, final LocalDate today) {
        return getEntityManager()
                .createQuery(
                        "select new de.halbmann.sam.security.Seat(em.ensemble.id, em.role, i.id, em.preferredParts)"
                                + " from EnsembleMembershipEntity em left join em.instrument i"
                                + " where em.member.userId = :userId and em.member.membershipStatus = :active"
                                + " and (em.activeUntil is null or em.activeUntil >= :today)",
                        Seat.class)
                .setParameter("userId", userId)
                .setParameter("active", MembershipStatus.ACTIVE)
                .setParameter("today", today)
                .getResultList();
    }

    /**
     * The instruments that can stand in on the voices of this login's active seats (same rules as
     * {@link #activeSeatsOf}): their {@code ALTERNATE} and {@code FALLBACK} options, each once.
     * Not narrowed by the seats' own instruments; the caller removes those.
     */
    public List<String> standInInstrumentIdsOf(final String userId, final LocalDate today) {
        return getEntityManager()
                .createQuery(
                        "select distinct o.instrument.id from VoiceOptionEntity o, EnsembleMembershipEntity em"
                                + " where o.voice = em.voice and o.instrument is not null and o.type in :standIn"
                                + " and em.member.userId = :userId and em.member.membershipStatus = :active"
                                + " and (em.activeUntil is null or em.activeUntil >= :today)",
                        String.class)
                .setParameter("standIn", List.of(VoiceOptionType.ALTERNATE, VoiceOptionType.FALLBACK))
                .setParameter("userId", userId)
                .setParameter("active", MembershipStatus.ACTIVE)
                .setParameter("today", today)
                .getResultList();
    }

    /**
     * This login's active seats without an instrument (same rules as {@link #activeSeatsOf}), once for
     * each {@code PRIMARY} instrument of their voice, with that instrument: such a seat plays its
     * voice's primary instruments.
     */
    public List<Seat> activeSeatsByPrimaryInstrument(final String userId, final LocalDate today) {
        return getEntityManager()
                .createQuery(
                        "select new de.halbmann.sam.security.Seat("
                                + "em.ensemble.id, em.role, o.instrument.id, em.preferredParts)"
                                + " from VoiceOptionEntity o, EnsembleMembershipEntity em"
                                + " where o.voice = em.voice and o.instrument is not null and o.type = :primary"
                                + " and em.instrument is null"
                                + " and em.member.userId = :userId and em.member.membershipStatus = :active"
                                + " and (em.activeUntil is null or em.activeUntil >= :today)",
                        Seat.class)
                .setParameter("primary", VoiceOptionType.PRIMARY)
                .setParameter("userId", userId)
                .setParameter("active", MembershipStatus.ACTIVE)
                .setParameter("today", today)
                .getResultList();
    }

    /** All seats of the member, in every ensemble. */
    public List<EnsembleMembershipEntity> findByMember(final MemberEntity member) {
        return list("member", member);
    }

    /** Whether the member has a seat in the ensemble, active or not. */
    public boolean hasSeat(final MemberEntity member, final EnsembleEntity ensemble) {
        return count("member = ?1 and ensemble = ?2", member, ensemble) > 0;
    }

    /** The ensembles the member has a seat in, each once. */
    public List<UUID> ensembleIdsOf(final MemberEntity member) {
        return getEntityManager()
                .createQuery(
                        "select distinct em.ensemble.id from EnsembleMembershipEntity em where em.member = :member",
                        UUID.class)
                .setParameter("member", member)
                .getResultList();
    }

    /** The ensemble's seats, by member name. */
    public List<EnsembleMembershipEntity> findByEnsemble(final UUID ensembleId) {
        return find("ensemble.id = ?1", Sort.ascending("member.person.name"), ensembleId)
                .list();
    }

    /** The member's other voice seats in the seat's ensemble (not the seat itself, not voiceless ones). */
    public List<EnsembleMembershipEntity> findOtherVoiceSeats(final EnsembleMembershipEntity seat) {
        return list(
                "member = ?1 and ensemble = ?2 and voice is not null and id != ?3",
                seat.getMember(),
                seat.getEnsemble(),
                seat.getId());
    }

    /** Whether the member linked to this login conducts an ensemble on {@code today} (an active seat). */
    public boolean hasActiveConductorSeat(final String userId, final LocalDate today) {
        return count(
                        "member.userId = ?1 and member.membershipStatus = ?2 and role = ?3"
                                + " and (activeUntil is null or activeUntil >= ?4)",
                        userId,
                        MembershipStatus.ACTIVE,
                        EnsembleRole.CONDUCTOR,
                        today)
                > 0;
    }

    /** How many ensemble seats use the instrument. */
    public long countByInstrument(final String instrumentId) {
        return count("instrument.id = ?1", instrumentId);
    }
}
