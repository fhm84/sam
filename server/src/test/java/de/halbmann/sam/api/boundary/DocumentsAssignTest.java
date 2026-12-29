package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.api.entity.documents.Attachment;
import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.api.entity.sheets.Instrumentation;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.sheets.controller.InstrumentationService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import io.restassured.specification.RequestSpecification;
import jakarta.inject.Inject;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** {@code POST /documents/assign} files several uploads under one sheet, or none of them. */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class DocumentsAssignTest {

    private static final String INSTRUMENT = "DOCUMENTS_ASSIGN_HORN";

    @Inject
    TestInstruments testInstruments;

    @Inject
    SheetService sheetService;

    @Inject
    InstrumentationService instrumentationService;

    @Inject
    AttachmentLinkService attachmentLinkService;

    private String sheet;
    private String partA;
    private String partB;
    private String first;
    private String second;

    @BeforeEach
    void createData() {
        testInstruments.ensure(INSTRUMENT, "Documents Assign Horn");
        sheet = sheet();
        partA = part(sheet, "1.");
        partB = part(sheet, "2.");
        first = upload();
        second = upload();
    }

    @AfterEach
    void deleteData() {
        // The documents go back to the uploads, where the tests leave them
        sheetService.deleteSheet(sheet);
    }

    @Test
    void everyDocumentGoesToItsOwnPlaces() {
        assign(
                        Map.of("documentId", first, "instrumentationIds", List.of(partA), "attachmentType", "PART"),
                        Map.of("documentId", second, "sheetLevel", true, "instrumentationIds", List.of(partA, partB)))
                .statusCode(200)
                .body("$", hasSize(4));

        assertEquals(2, attachments(partA));
        assertEquals(1, attachments(partB));
        assertEquals(1, attachmentLinkService.loadAttachmentsBySheet(sheet).size());
        given().get("/api/documents/unlinked?size=-1")
                .then()
                .statusCode(200)
                .body("data.findAll { it.id == '" + first + "' || it.id == '" + second + "' }", hasSize(0));
    }

    @Test
    void theSameNewPartIsCreatedOnce() {
        assign(
                        Map.of("documentId", first, "newInstrumentation", newPart("3.")),
                        Map.of(
                                "documentId",
                                second,
                                "newInstrumentation",
                                newPart(" 3. "),
                                "instrumentationIds",
                                List.of(partA)))
                .statusCode(200)
                .body("$", hasSize(3));

        List<Instrumentation> parts = instrumentationService.getInstrumentations(sheet);
        assertEquals(3, parts.size());
        String created = parts.stream()
                .filter(p -> "3.".equals(p.getPartLabel()))
                .findFirst()
                .orElseThrow()
                .getId()
                .toString();
        assertEquals(2, attachments(created));
        assertEquals(1, attachments(partA));
    }

    @Test
    void ifOneFailsNothingIsLinkedOrCreated() {
        String otherSheet = sheet();
        String otherPart = part(otherSheet, "1.");
        Map<String, Object> good =
                Map.of("documentId", first, "instrumentationIds", List.of(partA), "newInstrumentation", newPart("3."));

        assign(good, Map.of("documentId", second, "instrumentationIds", List.of(otherPart)))
                .statusCode(404);
        assign(good, Map.of("documentId", UUID.randomUUID().toString(), "sheetLevel", true))
                .statusCode(404);
        assign(good, Map.of("documentId", second, "newInstrumentation", newPart("2.")))
                .statusCode(409)
                .body("message", containsString("already has the part"));
        assign(good, Map.of("documentId", second)).statusCode(400);
        assign(good, Map.of("documentId", second, "newInstrumentation", Map.of("partLabel", "4.")))
                .statusCode(400);

        assertEquals(0, attachments(partA));
        assertEquals(2, instrumentationService.getInstrumentations(sheet).size());
        assertTrue(attachmentLinkService.loadAttachmentsBySheet(sheet).isEmpty());
        sheetService.deleteSheet(otherSheet);
    }

    @Test
    void theSheetsOwnFilesMoveToTheirParts() {
        String toPart = uploadToSheet("PART");
        String toBoth = uploadToSheet(null);
        String staysAsScore = uploadToSheet(null);

        assign(
                        Map.of("documentId", toPart, "instrumentationIds", List.of(partA), "attachmentType", "PART"),
                        Map.of("documentId", toBoth, "sheetLevel", true, "instrumentationIds", List.of(partA, partB)),
                        Map.of("documentId", staysAsScore, "sheetLevel", true, "attachmentType", "FULL_SCORE"))
                .statusCode(200)
                .body("$", hasSize(3));

        assertEquals(2, attachments(partA));
        assertEquals(1, attachments(partB));
        Map<String, AttachmentType> onSheet = attachmentLinkService.loadAttachmentsBySheet(sheet).stream()
                .collect(Collectors.toMap(a -> a.getId().toString(), Attachment::getType));
        assertEquals(Map.of(toBoth, AttachmentType.UNSPECIFIED, staysAsScore, AttachmentType.FULL_SCORE), onSheet);
        // Still one link to the file: deleting it deletes the file, too
        assertEquals(
                1,
                attachmentLinkService.loadAttachmentsByInstrumentation(partA).stream()
                        .filter(a -> !a.getLinkedElsewhere())
                        .count());
    }

    @Test
    void ifOneFailsTheSheetsOwnFilesStay() {
        String file = uploadToSheet("PART");
        assign(
                        Map.of("documentId", file, "instrumentationIds", List.of(partA)),
                        Map.of("documentId", second, "newInstrumentation", newPart("2.")))
                .statusCode(409);
        assertEquals(1, attachmentLinkService.loadAttachmentsBySheet(sheet).size());
        assertEquals(0, attachments(partA));
    }

    @Test
    void aFileOfAnotherPlaceIsLinkedAndStaysThere() {
        String other = sheet();
        String file = uploadTo(other, "PART");
        assign(Map.of("documentId", file, "instrumentationIds", List.of(partA))).statusCode(200);
        assertEquals(1, attachments(partA));
        assertEquals(1, attachmentLinkService.loadAttachmentsBySheet(other).size());
        sheetService.deleteSheet(other);
    }

    @Test
    void needsASheetAndDocuments() {
        assign().statusCode(400);
        given().contentType(ContentType.JSON)
                .body("{\"sheetId\":\"" + sheet + "\",\"documents\":[null]}")
                .post("/api/documents/assign")
                .then()
                .statusCode(400);
        given().contentType(ContentType.JSON)
                .body(Map.of("documents", List.of(Map.of("documentId", first, "sheetLevel", true))))
                .post("/api/documents/assign")
                .then()
                .statusCode(400);
    }

    @SafeVarargs
    private ValidatableResponse assign(Map<String, Object>... documents) {
        return given().contentType(ContentType.JSON)
                .body(Map.of("sheetId", sheet, "documents", List.of(documents)))
                .post("/api/documents/assign")
                .then();
    }

    private static Map<String, Object> newPart(String label) {
        return Map.of("instrumentId", INSTRUMENT, "partLabel", label);
    }

    private int attachments(String part) {
        return attachmentLinkService.loadAttachmentsByInstrumentation(part).size();
    }

    private String sheet() {
        CreateSheetMusic sheetMusic = ObjectMother.createSimpleSheetMusic();
        sheetMusic.setTitle("Documents assign " + UUID.randomUUID());
        return sheetService.addSheet(sheetMusic).getId().toString();
    }

    private String part(String sheetId, String label) {
        CreateInstrumentation part = new CreateInstrumentation();
        part.setInstrumentId(INSTRUMENT);
        part.setPartLabel(label);
        return instrumentationService.addInstrumentation(sheetId, part).getId().toString();
    }

    private String uploadToSheet(String type) {
        return uploadTo(sheet, type);
    }

    /** The ID of the attachment on the sheet itself. */
    private static String uploadTo(String sheetId, String type) {
        byte[] content = ("scan " + UUID.randomUUID()).getBytes(StandardCharsets.UTF_8);
        RequestSpecification request = given().multiPart("file", "scan.txt", content, "text/plain");
        if (type != null) {
            request.multiPart("type", type);
        }
        return request.post("/api/sheets/" + sheetId + "/documents")
                .then()
                .statusCode(200)
                .extract()
                .path("attachment.id");
    }

    private static String upload() {
        byte[] content = ("scan " + UUID.randomUUID()).getBytes(StandardCharsets.UTF_8);
        return given().multiPart("file", "scan.txt", content, "text/plain")
                .post("/api/documents")
                .then()
                .statusCode(200)
                .extract()
                .path("document.id");
    }
}
