package de.halbmann.sam.classification;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Applying a classification for a sheet that has the part already attaches the document to that
 * part. Before, every apply with an instrument added a part, so the sheet ended up with it twice.
 */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class ClassificationApplyExistingPartTest {

    private String sheetId;
    private String instrumentId;
    private String partId;

    @BeforeEach
    void sheetWithOnePart() {
        // A first scan creates the sheet with its part
        String instrument = "Part horn " + UUID.randomUUID();
        ValidatableResponse created = apply("{\"title\":\"Sheet " + UUID.randomUUID() + "\",\"instrumentName\":\""
                        + instrument + "\",\"partLabel\":\"2.\",\"clef\":\"TREBLE\"}")
                .statusCode(200);
        sheetId = created.extract().path("sheetId");
        partId = created.extract().path("instrumentationId");
        instrumentId = parts(sheetId).extract().path("[0].instrument.id");
    }

    @Test
    void attachesTheDocumentToThePartAndLeavesThePartAsItIs() {
        String result = apply("{\"sheetId\":\"" + sheetId + "\",\"instrumentationId\":\"" + partId
                        + "\",\"instrumentId\":\"" + instrumentId
                        + "\",\"partLabel\":\"3.\",\"clef\":\"BASS\",\"attachmentType\":\"PART\"}")
                .statusCode(200)
                .extract()
                .path("instrumentationId");

        assertEquals(partId, result);
        parts(sheetId)
                .body("$", hasSize(1))
                .body("partLabel", contains("2."))
                .body("clef", contains("TREBLE"))
                .body("[0].attachments", hasSize(2));
    }

    @Test
    void withoutAPartIdANewPartIsStillCreated() {
        String result = apply("{\"sheetId\":\"" + sheetId + "\",\"instrumentId\":\"" + instrumentId
                        + "\",\"partLabel\":\"3.\"}")
                .statusCode(200)
                .extract()
                .path("instrumentationId");

        assertNotEquals(partId, result);
        parts(sheetId).body("$", hasSize(2));
    }

    @Test
    void aPartOfAnotherSheetIsNotFoundAndNothingIsCreated() {
        String otherSheet = apply("{\"title\":\"Sheet " + UUID.randomUUID() + "\"}")
                .statusCode(200)
                .extract()
                .path("sheetId");
        String title = "Never created " + UUID.randomUUID();

        apply("{\"sheetId\":\"" + otherSheet + "\",\"instrumentationId\":\"" + partId + "\"}")
                .statusCode(404);
        apply("{\"title\":\"" + title + "\",\"instrumentationId\":\"" + partId + "\"}")
                .statusCode(404);
        apply("{\"sheetId\":\"" + sheetId + "\",\"instrumentationId\":\"" + UUID.randomUUID() + "\"}")
                .statusCode(404);

        parts(otherSheet).body("$", hasSize(0));
        parts(sheetId).body("[0].attachments", hasSize(1));
        given().queryParam("q", title)
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("data.findAll { it.title == '" + title + "' }", hasSize(0));
    }

    private static ValidatableResponse apply(String request) {
        return given().contentType(ContentType.JSON)
                .body(request)
                .post("/api/documents/{id}/apply", uploadDocument())
                .then();
    }

    private static ValidatableResponse parts(String sheetId) {
        return given().get("/api/sheets/{id}/instrumentations", sheetId).then().statusCode(200);
    }

    private static String uploadDocument() {
        byte[] content = ("part " + UUID.randomUUID()).getBytes(StandardCharsets.UTF_8);
        return given().multiPart("file", "part.txt", content, "text/plain")
                .post("/api/documents")
                .then()
                .statusCode(200)
                .extract()
                .path("document.id");
    }
}
