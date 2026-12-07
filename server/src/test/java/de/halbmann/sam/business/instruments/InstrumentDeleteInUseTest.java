package de.halbmann.sam.business.instruments;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsString;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Regression: deleting an instrument that parts, voice options, members or ensemble seats still use
 * failed on the foreign key with 500. It answers 409 naming every use, and deletes once nothing uses
 * the instrument.
 */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class InstrumentDeleteInUseTest {

    private String instrumentId;
    private final List<String> cleanUp = new ArrayList<>();

    @BeforeEach
    void createInstrument() {
        instrumentId = "IN_USE_" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        given().contentType(ContentType.JSON)
                .body(Map.of("id", instrumentId, "name", "In Use"))
                .post("/api/instruments")
                .then()
                .statusCode(200);
    }

    @AfterEach
    void cleanUp() {
        cleanUp.reversed().forEach(path -> given().delete(path));
        given().delete("/api/instruments/{id}", instrumentId);
    }

    @Test
    void unused_isDeleted() {
        given().delete("/api/instruments/{id}", instrumentId).then().statusCode(204);
        given().get("/api/instruments/{id}", instrumentId).then().statusCode(404);
    }

    @Test
    void usedByAPart_answersConflict_untilThePartIsGone() {
        String sheetId = createSheetWithPart();

        given().delete("/api/instruments/{id}", instrumentId)
                .then()
                .statusCode(409)
                .body("message", containsString("still used by 1 part(s)"));

        given().delete("/api/sheets/{id}", sheetId).then().statusCode(204);
        given().delete("/api/instruments/{id}", instrumentId).then().statusCode(204);
    }

    @Test
    void usedByAVoiceOption_answersConflict() {
        String ensembleId = createEnsemble();
        String voiceId = given().contentType(ContentType.JSON)
                .body(Map.of("label", "Voice"))
                .post("/api/ensembles/{id}/voices", ensembleId)
                .then()
                .statusCode(200)
                .extract()
                .path("id");
        given().contentType(ContentType.JSON)
                .body(Map.of("instrumentId", instrumentId, "type", "PRIMARY", "factor", 1.0))
                .post("/api/ensembles/{e}/voices/{v}/options", ensembleId, voiceId)
                .then()
                .statusCode(200);

        given().delete("/api/instruments/{id}", instrumentId)
                .then()
                .statusCode(409)
                .body("message", containsString("1 voice option(s)"));
    }

    @Test
    void playedByAMemberAndUsedByASeat_namesBoth() {
        String memberId = given().contentType(ContentType.JSON)
                .body(Map.of(
                        "name",
                        "In Use " + UUID.randomUUID(),
                        "instruments",
                        List.of(Map.of("instrumentId", instrumentId, "primary", true))))
                .post("/api/members")
                .then()
                .statusCode(200)
                .extract()
                .path("id");
        cleanUp.add("/api/members/" + memberId);
        String ensembleId = createEnsemble();
        given().contentType(ContentType.JSON)
                .body(Map.of("memberId", memberId, "instrumentId", instrumentId))
                .post("/api/ensembles/{id}/members", ensembleId)
                .then()
                .statusCode(200);

        given().delete("/api/instruments/{id}", instrumentId)
                .then()
                .statusCode(409)
                .body(
                        "message",
                        allOf(
                                containsString("Instrument 'In Use' is still used by"),
                                containsString("1 ensemble seat(s)"),
                                containsString("1 member(s) who play it")));
    }

    private String createSheetWithPart() {
        String sheetId = given().contentType(ContentType.JSON)
                .body(Map.of("title", "In use " + UUID.randomUUID()))
                .post("/api/sheets")
                .then()
                .statusCode(200)
                .extract()
                .path("id");
        cleanUp.add("/api/sheets/" + sheetId);
        given().contentType(ContentType.JSON)
                .body(Map.of("instrumentId", instrumentId))
                .post("/api/sheets/{id}/instrumentations", sheetId)
                .then()
                .statusCode(204);
        return sheetId;
    }

    private String createEnsemble() {
        String ensembleId = given().contentType(ContentType.JSON)
                .body(Map.of("name", "In Use " + UUID.randomUUID()))
                .post("/api/ensembles")
                .then()
                .statusCode(200)
                .extract()
                .path("id");
        cleanUp.add("/api/ensembles/" + ensembleId);
        return ensembleId;
    }
}
