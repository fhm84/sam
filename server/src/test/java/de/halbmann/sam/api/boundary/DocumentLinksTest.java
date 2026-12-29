package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.api.entity.documents.Attachment;
import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.api.entity.instruments.Clef;
import de.halbmann.sam.api.entity.shares.ShareType;
import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.api.entity.sheets.NotationType;
import de.halbmann.sam.business.documents.boundary.DocumentRepository;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.documents.controller.DocumentStore;
import de.halbmann.sam.business.shares.boundary.ShareRepository;
import de.halbmann.sam.business.shares.entity.ShareEntity;
import de.halbmann.sam.business.sheets.controller.InstrumentationService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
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

    @Inject
    ShareRepository shareRepository;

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
    void relinking_movesTheAttachmentToAnotherSheetsPart() {
        String otherPart = part(sheet(), "1");
        relink(Map.of("sheetId", sheetIds.getLast(), "instrumentationId", otherPart, "attachmentType", "FULL_SCORE"))
                .statusCode(200)
                .body("type", is("FULL_SCORE"));

        assertTrue(ids(partA).isEmpty());
        assertEquals(List.of(attachment), ids(otherPart));
        assertEquals(1, refCount());
    }

    @Test
    void relinkingToAPlaceThatHasTheDocument_isRefused_andMovesNothing() {
        given().contentType(ContentType.JSON)
                .body(Map.of("sheetId", sheet, "instrumentationIds", List.of(partB)))
                .post("/api/documents/{id}/links", attachment)
                .then()
                .statusCode(200);

        relink(Map.of("sheetId", sheet, "instrumentationId", partB)).statusCode(409);
        assertEquals(List.of(attachment), ids(partA));
        assertEquals(1, ids(partB).size());

        // Where it is already, only the type changes
        relink(Map.of("sheetId", sheet, "instrumentationId", partA, "attachmentType", "LYRICS"))
                .statusCode(200)
                .body("type", is("LYRICS"));
        assertEquals(List.of(attachment), ids(partA));
    }

    @Test
    void linkingADocumentToAPlaceThatHasIt_isRefused() {
        link(document, Map.of("sheetId", sheet, "instrumentationId", partA))
                .statusCode(409)
                .body("message", containsString("horn-1.txt"));

        assertEquals(List.of(attachment), ids(partA));
        assertEquals(1, refCount());
        // The sheet itself is another place
        link(document, Map.of("sheetId", sheet)).statusCode(200);
        link(document, Map.of("sheetId", sheet)).statusCode(409);
        assertEquals(2, refCount());
    }

    @Test
    void uploadingAFileAgainToTheSamePart_isRefused() {
        byte[] content = ("again " + UUID.randomUUID()).getBytes(StandardCharsets.UTF_8);
        uploadTo(partB, "first.txt", content).statusCode(200);

        uploadTo(partB, "second.txt", content).statusCode(409).body("message", containsString("first.txt"));

        assertEquals(1, ids(partB).size());
        uploadTo(partC, "second.txt", content).statusCode(200);
    }

    @Test
    void applyingAnAnalysisToAPartThatHasTheDocument_isRefused() {
        given().contentType(ContentType.JSON)
                .body(Map.of("sheetId", sheet, "instrumentationId", partA))
                .post("/api/documents/{id}/apply", document)
                .then()
                .statusCode(409);

        assertEquals(List.of(attachment), ids(partA));
        assertEquals(1, refCount());
    }

    @Test
    void aTargetWithoutAnId_isRefused() {
        given().contentType(ContentType.JSON)
                .body("{\"sheetId\":\"" + sheet + "\",\"instrumentationIds\":[null]}")
                .post("/api/documents/{id}/links", document)
                .then()
                .statusCode(400);
    }

    private static ValidatableResponse link(Object id, Map<String, Object> target) {
        return given().contentType(ContentType.JSON)
                .body(target)
                .post("/api/documents/{id}/link", id)
                .then();
    }

    private ValidatableResponse uploadTo(String part, String filename, byte[] content) {
        return given().multiPart("file", filename, content, "text/plain")
                .post("/api/sheets/{sheet}/instrumentations/{part}/documents", sheet, part)
                .then();
    }

    @Test
    void withoutATarget_theDocumentReturnsToTheUploads() {
        relink(Map.of()).statusCode(204);

        assertTrue(ids(partA).isEmpty());
        assertEquals(0, refCount());
        assertEquals(1, unlinkedCopies());
        given().get("/api/documents/{id}", document).then().statusCode(200);
        // A document there has no link to give up
        given().contentType(ContentType.JSON)
                .body(Map.of())
                .post("/api/documents/{id}/link", document)
                .then()
                .statusCode(400);
        assertEquals(1, unlinkedCopies());
    }

    @Test
    void aDocumentSaysWhetherItIsLinkedElsewhere() {
        assertFalse(linkedElsewhere(partA));
        given().contentType(ContentType.JSON)
                .body(Map.of("sheetId", sheet, "instrumentationIds", List.of(partB)))
                .post("/api/documents/{id}/links", attachment)
                .then()
                .statusCode(200);
        assertTrue(linkedElsewhere(partA));
        // A guest with a share link doesn't learn it
        given().get("/api/public/shares/{token}", share(partA))
                .then()
                .statusCode(200)
                .body("attachments", hasSize(1))
                .body("attachments[0].linkedElsewhere", nullValue());

        // Only this link goes: the document isn't among the uploads
        relink(Map.of()).statusCode(204);
        assertFalse(linkedElsewhere(partB));
        assertEquals(0, unlinkedCopies());
    }

    private ValidatableResponse relink(Map<String, String> target) {
        return given().contentType(ContentType.JSON)
                .body(target)
                .post("/api/documents/{id}/link", attachment)
                .then();
    }

    private int unlinkedCopies() {
        List<String> ids = given().queryParam("q", "horn-1.txt")
                .queryParam("size", 100)
                .get("/api/documents/unlinked")
                .then()
                .statusCode(200)
                .extract()
                .path("data.id");
        return Collections.frequency(ids, document.toString());
    }

    private UUID share(String part) {
        return QuarkusTransaction.requiringNew().call(() -> {
            ShareEntity share = new ShareEntity();
            share.setCreatorUserId("librarian1");
            share.setResourceType(ShareType.INSTRUMENTATION);
            share.setResourceId(UUID.fromString(part));
            shareRepository.persist(share);
            return share.getId();
        });
    }

    private boolean linkedElsewhere(String part) {
        return given().get("/api/sheets/{s}/instrumentations/{p}/documents", sheet, part)
                .then()
                .statusCode(200)
                .extract()
                .path("data[0].linkedElsewhere");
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
