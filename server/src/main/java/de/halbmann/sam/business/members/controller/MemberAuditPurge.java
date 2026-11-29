package de.halbmann.sam.business.members.controller;

import de.halbmann.sam.business.members.boundary.MemberAuditRepository;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.enterprise.event.TransactionPhase;
import jakarta.inject.Inject;
import lombok.extern.slf4j.Slf4j;

/**
 * Deletes the audit history of erased members (GDPR, Art. 17): old contact details, the login link
 * and ensemble seats would otherwise stay in the {@code _aud} tables forever.
 *
 * <p>The purge is state-based: it deletes the history of every member who no longer exists, not
 * just of the one deleted last. So it can run again at any time and catches up on a purge that
 * failed. It runs after each member deletion (Envers writes the deletion's own audit rows when the
 * transaction completes, so it has to wait for the commit) and at startup.
 */
@Slf4j
@ApplicationScoped
public class MemberAuditPurge {

    @Inject
    MemberAuditRepository memberAuditRepository;

    void onErased(@Observes(during = TransactionPhase.AFTER_SUCCESS) final MemberErased event) {
        purgeQuietly();
    }

    void onStartup(@Observes final StartupEvent event) {
        purgeQuietly();
    }

    /** Deletes the audit rows of members that no longer exist; returns the number of rows deleted. */
    public int purgeErasedMembers() {
        return QuarkusTransaction.requiringNew().call(memberAuditRepository::deleteRowsOfErasedMembers);
    }

    private void purgeQuietly() {
        try {
            int rows = purgeErasedMembers();
            if (rows > 0) {
                log.atInfo().log("Purged {} audit rows of erased members", rows);
            }
        } catch (RuntimeException e) {
            // Nothing is lost: the next deletion or the next start purges the same rows
            log.atWarn().setCause(e).log("Purging the audit history of erased members failed");
        }
    }
}
