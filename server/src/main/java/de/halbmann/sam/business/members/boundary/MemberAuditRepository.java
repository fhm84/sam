package de.halbmann.sam.business.members.boundary;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;

/** Maintenance SQL on the audit tables of member profiles (GDPR erasure and retention). */
@ApplicationScoped
public class MemberAuditRepository {

    @Inject
    EntityManager entityManager;

    /** Deletes the audit rows of members that no longer exist; returns the number of rows deleted. */
    public int deleteRowsOfErasedMembers() {
        // The person's history only where the person went with the member: credited persons stay
        int rows = delete("delete from persons_aud a where not exists (select 1 from persons p where p.id = a.id)"
                + " and exists (select 1 from members_aud m where m.id = a.id)");
        rows += delete("delete from ensemble_memberships_aud a"
                + " where not exists (select 1 from members m where m.id = a.member_id)");
        rows += delete("delete from member_instruments_aud a"
                + " where not exists (select 1 from members m where m.id = a.member_id)");
        rows += delete("delete from members_aud a where not exists (select 1 from members m where m.id = a.id)");
        return rows;
    }

    /** Deletes member profile audit rows superseded before {@code cutoffMillis} (revision timestamp). */
    public int deleteSupersededBefore(final long cutoffMillis) {
        return entityManager
                .createNativeQuery("delete from members_aud a using REVINFO r"
                        + " where a.REVEND = r.REV and r.REVTSTMP < :cutoff")
                .setParameter("cutoff", cutoffMillis)
                .executeUpdate();
    }

    private int delete(final String sql) {
        return entityManager.createNativeQuery(sql).executeUpdate();
    }
}
