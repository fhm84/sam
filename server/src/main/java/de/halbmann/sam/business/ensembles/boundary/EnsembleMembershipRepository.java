package de.halbmann.sam.business.ensembles.boundary;

import de.halbmann.sam.api.entity.members.MembershipStatus;
import de.halbmann.sam.business.ensembles.entity.EnsembleMembershipEntity;
import de.halbmann.sam.business.members.entity.MemberEntity;
import de.halbmann.sam.security.Seat;
import io.quarkus.hibernate.orm.panache.PanacheRepositoryBase;
import jakarta.enterprise.context.ApplicationScoped;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@ApplicationScoped
public class EnsembleMembershipRepository implements PanacheRepositoryBase<EnsembleMembershipEntity, UUID> {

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
                        "select new de.halbmann.sam.security.Seat(em.ensemble.id, em.role, i.id)"
                                + " from EnsembleMembershipEntity em left join em.instrument i"
                                + " where em.member.userId = :userId and em.member.membershipStatus = :active"
                                + " and (em.activeUntil is null or em.activeUntil >= :today)",
                        Seat.class)
                .setParameter("userId", userId)
                .setParameter("active", MembershipStatus.ACTIVE)
                .setParameter("today", today)
                .getResultList();
    }
}
