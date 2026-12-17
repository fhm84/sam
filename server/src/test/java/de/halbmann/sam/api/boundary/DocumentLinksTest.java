package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.api.entity.documents.Attachment;
import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.api.entity.instruments.Clef;
import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.api.entity.sheets.NotationType;
import de.halbmann.sam.business.documents.boundary.DocumentRepository;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.documents.controller.DocumentStore;
import de.halbmann.sam.business.sheets.controller.InstrumentationService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * "Also link to" adds links to a document ({@code POST /documents/{id}/links}) and leaves the one it
 * came from, while relinking ({@code POST /documents/{id}/link}) still moves it.
 */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class DocumentLinksTest {

    private static final String INSTRUMENT = "DOCUMENT_LINKS_HORN";

    @Inject
    TestInstruments testInstruments;

    @Inject
    SheetService sheetService;

    @Inject
    InstrumentationService instrumentationService;

    @Inject
    DocumentStore documentStore;

    @Inject
    DocumentRepository documentRepository;

    @Inject
    AttachmentLinkService attachmentLinkService;

    private final List<String> sheetIds = new ArrayList<>();
    private String sheet;
    private String partA;
    private String partB;
    private String partC;
    private UUID document;
    private String attachment;

    @BeforeEach
    void createData() throws Exception {
        testInstruments.ensure(INSTRUMENT, "Document Links Horn");
        sheet = sheet();
        partA = part(sheet, "1");
        partB = part(sheet, "2");
        partC = part(sheet, "3");
        var upload = documentStore.save(
                "horn-1.txt",
                new ByteArrayInputStream(("horn " + UUID.randomUUID()).getBytes(StandardCharsets.UTF_8)),
                AttachmentType.PART);
        document = upload.document().id();
        attachment = upload.attachment().getId().toString();
        attachmentLinkService.linkAttachmentToInstrumentation(attachment, partA);
    }

    @AfterEach
    void deleteData() {
        sheetIds.forEach(sheetService::deleteSheet);
        sheetIds.clear();
        QuarkusTransaction.requiringNew().run(() -> documentStore.deleteIfUnlinked(document));
    }

    @Test
    void addingLinks_keepsTheOriginal_andLinksEveryTarget() {
        given().contentType(ContentType.JSON)
                .body(Map.of("sheetId", sheet, "instrumentationIds", List.of(partB, partC)))
                .post("/api/documents/{id}/links", attachment)
                .then()
                .statusCode(200)
                .body("$", hasSize(2))
                .body("[0].type", is("PART"))
                .body("[0].displayName", is("horn-1.txt"));

        assertEquals(List.of(attachment), ids(partA));
        assertEquals(1, ids(partB).size());
        assertEquals(1, ids(partC).size());
        assertEquals(3, refCount());
    }

    @Test
    void aTargetThatHasTheDocument_isSkipped() {
        given().contentType(ContentType.JSON)
                .body(Map.of("sheetId", sheet, "instrumentationIds", List.of(partA, partB, partB)))
                .post("/api/documents/{id}/links", document)
                .then()
                .statusCode(200)
                .body("$", hasSize(1));

        assertEquals(List.of(attachment), ids(partA));
        assertEquals(1, ids(partB).size());
        assertEquals(2, refCount());
    }

    @Test
    void theSheetItself_canBeATarget_withAnotherType() {
        given().contentType(ContentType.JSON)
                .body(Map.of("sheetId", sheet, "sheetLevel", true, "attachmentType", "FULL_SCORE"))
                .post("/api/documents/{id}/links", attachment)
                .then()
                .statusCode(200)
                .body("$", hasSize(1));

        List<Attachment> onSheet = attachmentLinkService.loadAttachmentsBySheet(sheet);
        assertEquals(1, onSheet.size());
        assertEquals(AttachmentType.FULL_SCORE, onSheet.getFirst().getType());
        assertEquals(List.of(attachment), ids(partA));
    }

    @Test
    void aPartOfAnotherSheet_isNotFound_andNothingIsLinked() {
        String otherPart = part(sheet(), "1");

        given().contentType(ContentType.JSON)
                .body(Map.of("sheetId", sheet, "instrumentationIds", List.of(partB, otherPart)))
                .post("/api/documents/{id}/links", attachment)
                .then()
                .statusCode(404);

        assertTrue(ids(partB).isEmpty());
        assertTrue(ids(otherPart).isEmpty());
        assertEquals(1, refCount());
    }

    @Test
    void relinking_stillMovesTheAttachment() {
        given().contentType(ContentType.JSON)
                .body(Map.of("sheetId", sheet, "instrumentationId", partB))
                .post("/api/documents/{id}/link", attachment)
                .then()
                .statusCode(200);

        assertTrue(ids(partA).isEmpty());
        assertEquals(List.of(attachment), ids(partB));
        assertEquals(1, refCount());
    }

    @Test
    void deletingOneLink_keepsTheFileForTheOthers() {
        given().contentType(ContentType.JSON)
                .body(Map.of("sheetId", sheet, "instrumentationIds", List.of(partB)))
                .post("/api/documents/{id}/links", attachment)
                .then()
                .statusCode(200);

        given().delete("/api/sheets/{sheetId}/documents/{id}", sheet, attachment)
                .then()
                .statusCode(204);

        assertTrue(ids(partA).isEmpty());
        assertEquals(1, ids(partB).size());
        assertEquals(1, refCount());
        given().get("/api/documents/{id}", ids(partB).getFirst()).then().statusCode(200);
    }

    private List<String> ids(String part) {
        return attachmentLinkService.loadAttachmentsByInstrumentation(part).stream()
                .map(a -> a.getId().toString())
                .toList();
    }

    private int refCount() {
        return QuarkusTransaction.requiringNew()
                .call(() -> documentRepository.findById(document).getRefCount());
    }

    private String sheet() {
        CreateSheetMusic sheetMusic = ObjectMother.createSimpleSheetMusic();
        sheetMusic.setTitle("Document links " + UUID.randomUUID());
        String id = sheetService.addSheet(sheetMusic).getId().toString();
        sheetIds.add(id);
        return id;
    }

    private String part(String sheetId, String label) {
        CreateInstrumentation part = new CreateInstrumentation();
        part.setInstrumentId(INSTRUMENT);
        part.setPartLabel(label);
        part.setNotationType(NotationType.STANDARD);
        part.setClef(Clef.TREBLE);
        return instrumentationService.addInstrumentation(sheetId, part).getId().toString();
    }
}
