package de.halbmann.sam.business.eventlog.boundary;

import de.halbmann.sam.api.entity.eventlog.EventLogFilterRequest;
import de.halbmann.sam.api.entity.eventlog.EventType;
import de.halbmann.sam.business.eventlog.entity.EventLogEntity;
import de.halbmann.sam.business.shared.boundary.UuidRepository;
import io.quarkus.panache.common.Page;
import io.quarkus.panache.common.Sort;
import jakarta.enterprise.context.ApplicationScoped;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@ApplicationScoped
public class EventLogRepository implements UuidRepository<EventLogEntity> {
    @Override
    public String entityName() {
        return "EventLog";
    }

    /** The user ID that replaces an erased member's ID in their entries (the same for everyone). */
    public static final String ERASED_USER_ID = "erased";

    public record PagedResult(List<EventLogEntity> data, long totalCount) {}

    /**
     * Anonymises the entries of a user: the user ID becomes {@link #ERASED_USER_ID} and the username
     * is removed. The entries stay, so download counts stay right.
     *
     * @return the number of entries anonymised
     */
    public int anonymiseUser(final String userId) {
        return update(
                "userId = :erased, username = null where userId = :userId",
                Map.of("erased", ERASED_USER_ID, "userId", userId));
    }

    /** One user's entries, newest first; the user ID is required (see {@code EventLogService.findOwn}). */
    public PagedResult findByUser(final String userId, final int page, final int size) {
        final Map<String, Object> params = Map.of("userId", userId);
        final long total = count("userId = :userId", params);
        final List<EventLogEntity> data = find("userId = :userId", Sort.descending("occurredAt"), params)
                .page(Page.of(page, size))
                .list();
        return new PagedResult(data, total);
    }

    /** The entries of these types that occurred since then, in no particular order. */
    public List<EventLogEntity> findSince(final Collection<EventType> types, final OffsetDateTime since) {
        return list("eventType in ?1 and occurredAt >= ?2", types, since);
    }

    /** Deletes the entries about this entity. */
    public long deleteAbout(final String entityType, final UUID entityId) {
        return delete("entityType = ?1 and entityId = ?2", entityType, entityId);
    }

    /**
     * Deletes all entries that occurred before {@code cutoff}, in one statement.
     *
     * @return the number of entries deleted
     */
    public long deleteOlderThan(final OffsetDateTime cutoff) {
        return delete("occurredAt < ?1", cutoff);
    }

    public PagedResult find(EventLogFilterRequest filter) {
        List<String> conditions = new ArrayList<>();
        Map<String, Object> params = new HashMap<>();

        if (filter.getEventTypes() != null && !filter.getEventTypes().isEmpty()) {
            conditions.add("eventType IN :eventTypes");
            params.put("eventTypes", filter.getEventTypes());
        }
        if (filter.getEntityType() != null && !filter.getEntityType().isBlank()) {
            conditions.add("entityType = :entityType");
            params.put("entityType", filter.getEntityType());
        }
        if (filter.getUserId() != null && !filter.getUserId().isBlank()) {
            conditions.add("userId = :userId");
            params.put("userId", filter.getUserId());
        }
        if (filter.getShareTokenId() != null) {
            conditions.add("shareTokenId = :shareTokenId");
            params.put("shareTokenId", filter.getShareTokenId());
        }

        String query = conditions.isEmpty() ? "" : String.join(" and ", conditions);
        Sort sort = Sort.descending("occurredAt");

        long total = conditions.isEmpty() ? count() : count(query, params);
        List<EventLogEntity> data = (conditions.isEmpty() ? findAll(sort) : find(query, sort, params))
                .page(Page.of(filter.getPage(), filter.getSize()))
                .list();

        return new PagedResult(data, total);
    }
}
