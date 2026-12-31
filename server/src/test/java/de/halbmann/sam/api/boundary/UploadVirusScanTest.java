package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.equalTo;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.eventlog.EventLogEntry;
import de.halbmann.sam.api.entity.eventlog.EventLogFilterRequest;
import de.halbmann.sam.api.entity.eventlog.EventType;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.documents.controller.DocumentStore;
import de.halbmann.sam.business.eventlog.controller.EventLogService;
import de.halbmann.sam.storage.malware.ScanFailedException;
import de.halbmann.sam.storage.malware.ScanResult;
import de.halbmann.sam.storage.malware.ScannerState;
import de.halbmann.sam.storage.malware.VirusScanner;
import de.halbmann.storage.api.FileSystemWrapper;
import io.quarkus.test.junit.QuarkusMock;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import jakarta.inject.Inject;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * Both refusals of the virus scan as an upload sees them: 422 for an infected file, 503 for one that
 * couldn't be scanned. Neither leaves a file behind, nor replaces the one that was there. Also what
 * the admin sees of the scanner.
 */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
@OidcSecurity(claims = @Claim(key = "sub", value = "sub-librarian-scan"))
class UploadVirusScanTest {

    private final VirusScanner virusScanner = mock(VirusScanner.class);

    @Inject
    FileSystemWrapper filesystem;

    @Inject
    SheetCollectionService collectionService;

    @Inject
    DocumentStore documentStore;

    @Inject
    EventLogService eventLog;

    @BeforeEach
    void replaceTheScanner() {
        QuarkusMock.installMockForType(virusScanner, VirusScanner.class);
    }

    private static byte[] note() {
        return ("Programme note " + UUID.randomUUID()).getBytes(StandardCharsets.UTF_8);
    }

    private Set<String> storedFiles() throws Exception {
        try (Stream<String> files = filesystem.list()) {
            return files.collect(Collectors.toSet());
        }
    }

    @Test
    void infectedUpload_is422_andNotStored() throws Exception {
        when(virusScanner.scan(any())).thenReturn(new ScanResult("Eicar-Test-Signature"));
        Set<String> before = storedFiles();
        String filename = "note " + UUID.randomUUID() + ".txt";

        given().multiPart("file", filename, note(), "text/plain")
                .post("/api/documents")
                .then()
                .statusCode(422)
                .body("status", equalTo(422))
                .body("message", containsString("Eicar-Test-Signature"))
                .body("code", equalTo("INFECTED_FILE"))
                .body("subject", equalTo("Eicar-Test-Signature"));

        assertEquals(before, storedFiles());
        // The upload was rolled back, its entry in the event log wasn't
        EventLogFilterRequest filter = new EventLogFilterRequest();
        filter.setEventTypes(Set.of(EventType.UPLOAD_INFECTED));
        filter.setSize(100);
        EventLogEntry entry = eventLog.find(filter).getData().stream()
                .filter(e -> filename.equals(e.getMetadata().get("filename")))
                .findFirst()
                .orElseThrow();
        assertEquals("sub-librarian-scan", entry.getUserId());
        assertEquals("Eicar-Test-Signature", entry.getMetadata().get("signature"));
    }

    @ParameterizedTest
    @CsvSource({"false, SCAN_UNAVAILABLE", "true, SCAN_INCOMPLETE"})
    void uploadThatCouldNotBeScanned_is503_andNotStored(boolean fileTooComplex, String code) throws Exception {
        when(virusScanner.scan(any()))
                .thenThrow(
                        fileTooComplex ? ScanFailedException.incomplete(null) : ScanFailedException.unavailable(null));
        Set<String> before = storedFiles();

        given().multiPart("file", "note.txt", note(), "text/plain")
                .post("/api/documents")
                .then()
                .statusCode(503)
                .body("code", equalTo(code));

        assertEquals(before, storedFiles());
    }

    @Test
    @TestSecurity(
            user = "admin1",
            roles = {"admin"})
    void admin_seesTheStateOfTheScanner() {
        when(virusScanner.state())
                .thenReturn(new ScannerState(true, true, "ClamAV 1.5.5", Instant.parse("2026-01-02T03:04:05Z")));

        given().get("/api/admin/antivirus")
                .then()
                .statusCode(200)
                .body("enabled", equalTo(true))
                .body("reachable", equalTo(true))
                .body("version", equalTo("ClamAV 1.5.5"))
                .body("signaturesFrom", equalTo("2026-01-02T03:04:05Z"))
                .body("signaturesOutdated", equalTo(true));
    }

    /** A text item's old file goes when a new one comes, but only with a new one that is accepted. */
    @Test
    void refusedReplacement_keepsTheOldFile() throws Exception {
        SheetCollection collection = new SheetCollection();
        collection.setName("Virus scan " + UUID.randomUUID());
        collection.setVisibility(CollectionVisibility.PRIVATE);
        String id = collectionService.add(collection).getId().toString();
        CreateCollectionItem item = new CreateCollectionItem();
        item.setType(CollectionItemType.TEXT);
        item.setTextContent("text");
        collectionService.addItem(id, item);
        String itemId = collectionService
                .listItems(id, new PaginationRequest(), false)
                .getData()
                .getFirst()
                .getId()
                .toString();
        String attachment = "/api/sheet-collections/" + id + "/items/" + itemId + "/attachment";
        try {
            when(virusScanner.scan(any())).thenReturn(ScanResult.CLEAN);
            byte[] first = note();
            String attachmentId = given().multiPart("file", "note.txt", first, "text/plain")
                    .post(attachment)
                    .then()
                    .statusCode(200)
                    .extract()
                    .path("id");
            when(virusScanner.scan(any())).thenReturn(new ScanResult("Eicar-Test-Signature"));

            given().multiPart("file", "note.txt", note(), "text/plain")
                    .post(attachment)
                    .then()
                    .statusCode(422);

            try (var kept = documentStore.loadAttachment(attachmentId).stream()) {
                assertEquals(
                        new String(first, StandardCharsets.UTF_8),
                        new String(kept.readAllBytes(), StandardCharsets.UTF_8));
            }
        } finally {
            collectionService.delete(id);
        }
    }
}
