package de.halbmann.sam.business.ensembles.controller;

import de.halbmann.sam.api.entity.eventlog.EventType;
import de.halbmann.sam.business.eventlog.controller.EventLogService;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.util.Map;
import java.util.UUID;

/**
 * Records in the event log that a member joined or left an ensemble. Only the IDs: the names are
 * looked up when shown, so the log holds none of a member who is erased.
 */
@ApplicationScoped
public class MembershipLog {

    /** The entity type of these entries, whose {@code entityId} is the member. */
    public static final String MEMBER = "member";

    /** The entry's detail that holds the ensemble. */
    public static final String ENSEMBLE_ID = "ensembleId";

    @Inject
    EventLogService eventLogService;

    public void joined(final UUID memberId, final UUID ensembleId) {
        log(EventType.MEMBER_JOINED, memberId, ensembleId);
    }

    public void left(final UUID memberId, final UUID ensembleId) {
        log(EventType.MEMBER_LEFT, memberId, ensembleId);
    }

    private void log(final EventType type, final UUID memberId, final UUID ensembleId) {
        eventLogService.log(type, MEMBER, memberId, Map.of(ENSEMBLE_ID, ensembleId.toString()));
    }
}
