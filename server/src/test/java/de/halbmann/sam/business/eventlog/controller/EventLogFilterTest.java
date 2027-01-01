package de.halbmann.sam.business.eventlog.controller;

import static io.restassured.RestAssured.given;
import static org.junit.jupiter.api.Assertions.*;

import de.halbmann.sam.api.entity.eventlog.EventType;
import de.halbmann.sam.business.eventlog.boundary.EventLogRepository;
import de.halbmann.sam.business.eventlog.entity.EventLogEntity;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import jakarta.inject.Inject;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The admin's event log filters by entity type, user and shared link, alone and together. */
@QuarkusTest
@TestSecurity(
        user = "admin1",
        roles = {"admin"})
class EventLogFilterTest {

    private static final OffsetDateTime NOW = OffsetDateTime.now();

    @Inject
    EventLogRepository repository;

    private final List<UUID> createdIds = new ArrayList<>();
    private final String user = "event-log-filter-" + UUID.randomUUID();
    private final UUID share = UUID.randomUUID();

    private String sheetByUser;
    private String documentByUser;
    private String documentByShare;

    @BeforeEach
    void createEntries() {
        sheetByUser = entry(user, null, "sheet", NOW.minusMinutes(1));
        documentByUser = entry(user, null, "document", NOW.minusMinutes(2));
        documentByShare = entry(null, share, "document", NOW.minusMinutes(3));
    }

    @AfterEach
    void deleteCreatedEntries() {
        QuarkusTransaction.requiringNew().run(() -> createdIds.forEach(repository::deleteById));
    }

    @Test
    void user() {
        assertEquals(List.of(sheetByUser, documentByUser), ids(Map.of("userId", user)));
    }

    @Test
    void sharedLink() {
        assertEquals(List.of(documentByShare), ids(Map.of("shareTokenId", share)));
    }

    @Test
    void entityType() {
        List<String> documents = ids(Map.of("entityType", "document"));

        assertTrue(documents.containsAll(List.of(documentByUser, documentByShare)));
        assertFalse(documents.contains(sheetByUser));
    }

    @Test
    void filters_areCombined() {
        assertEquals(List.of(documentByUser), ids(Map.of("userId", user, "entityType", "document")));
        assertEquals(List.of(), ids(Map.of("userId", user, "shareTokenId", share)));
    }

    private static List<String> ids(Map<String, ?> filter) {
        return given().queryParams(filter)
                .queryParam("size", 1000)
                .get("/api/event-logs")
                .then()
                .statusCode(200)
                .extract()
                .jsonPath()
                .getList("data.id", String.class);
    }

    private String entry(String userId, UUID shareTokenId, String entityType, OffsetDateTime occurredAt) {
        UUID id = QuarkusTransaction.requiringNew().call(() -> {
            EventLogEntity e = new EventLogEntity();
            e.setOccurredAt(occurredAt);
            e.setUserId(userId);
            e.setShareTokenId(shareTokenId);
            e.setEntityType(entityType);
            e.setEntityId(UUID.randomUUID());
            e.setEventType(EventType.DOCUMENT_DOWNLOAD);
            repository.persist(e);
            return e.getId();
        });
        createdIds.add(id);
        return id.toString();
    }
}
