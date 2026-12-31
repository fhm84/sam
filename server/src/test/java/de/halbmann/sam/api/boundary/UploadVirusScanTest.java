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
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.documents.controller.DocumentStore;
import de.halbmann.sam.storage.malware.ScanFailedException;
import de.halbmann.sam.storage.malware.ScanResult;
import de.halbmann.sam.storage.malware.VirusScanner;
import de.halbmann.storage.api.FileSystemWrapper;
import io.quarkus.test.junit.QuarkusMock;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import jakarta.inject.Inject;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Both refusals of the virus scan as an upload sees them: 422 for an infected file, 503 for one that
 * couldn't be scanned. Neither leaves a file behind, nor replaces the one that was there.
 */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class UploadVirusScanTest {

    private final VirusScanner virusScanner = mock(VirusScanner.class);

    @Inject
    FileSystemWrapper filesystem;

    @Inject
    SheetCollectionService collectionService;

    @Inject
    DocumentStore documentStore;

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

        given().multiPart("file", "note.txt", note(), "text/plain")
                .post("/api/documents")
                .then()
                .statusCode(422)
                .body("status", equalTo(422))
                .body("message", containsString("Eicar-Test-Signature"));

        assertEquals(before, storedFiles());
    }

    @Test
    void uploadThatCouldNotBeScanned_is503_andNotStored() throws Exception {
        when(virusScanner.scan(any())).thenThrow(new ScanFailedException("Please try again later"));
        Set<String> before = storedFiles();

        given().multiPart("file", "note.txt", note(), "text/plain")
                .post("/api/documents")
                .then()
                .statusCode(503)
                .body("message", equalTo("Please try again later"));

        assertEquals(before, storedFiles());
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
