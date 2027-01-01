package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.junit.jupiter.api.Assertions.assertEquals;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** {@code GET /sheets/{id}/coverage}: one ensemble, or all of them side by side. */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class SheetCoverageTest {

    private final List<String> created = new ArrayList<>();
    private String flute;
    private String sheet;
    private String part;
    private String best;
    private String playable;
    private String incomplete;
    private String withoutVoices;

    /** The sheet has a flute part in tablature. */
    @BeforeEach
    void ensemblesThatTheSheetCoversDifferently() {
        flute = createInstrument("Flute");
        String tuba = createInstrument("Tuba");
        sheet = create("/api/sheets", Map.of("title", "Coverage " + UUID.randomUUID()));
        part = post(
                "/api/sheets/" + sheet + "/instrumentations",
                Map.of("instrumentId", flute, "notationType", "TABLATURE", "physicalCondition", "WORN"));

        incomplete = createEnsemble("A");
        // The best score of all, but without the tuba it can't be played
        addVoice(incomplete, false, 100, flute, 1.0);
        addVoice(incomplete, true, 1, tuba, 1.0);
        playable = createEnsemble("B");
        addVoice(playable, false, 1, flute, 0.5);
        addVoice(playable, false, 1, tuba, 1.0);
        best = createEnsemble("C");
        addVoice(best, false, 1, flute, 0.5);
        withoutVoices = createEnsemble("D");
    }

    @AfterEach
    void cleanUp() {
        for (String path : created.reversed()) {
            given().delete(path);
        }
    }

    @Test
    void withoutAnEnsemble_allWithVoices_thePlayableOnesFirst() {
        List<Map<String, Object>> results = given().get("/api/sheets/{s}/coverage", sheet)
                .then()
                .statusCode(200)
                .extract()
                .path("");

        List<String> own = List.of(best, playable, incomplete, withoutVoices);
        assertEquals(
                List.of(best, playable, incomplete),
                results.stream()
                        .map(result -> (String) result.get("ensembleId"))
                        .filter(own::contains)
                        .toList());
    }

    @Test
    void withAnEnsemble_onlyThatOne_withWhatEachPartCounts() {
        given().queryParam("ensemble", best)
                .get("/api/sheets/{s}/coverage", sheet)
                .then()
                .statusCode(200)
                .body("ensembleId", contains(best))
                .body("ensembleName", contains("Coverage C"))
                .body("sheetMusicId", contains(sheet))
                .body("[0].details[0].matches[0].partId", equalTo(part))
                .body("[0].details[0].matches[0].substituteFactor", equalTo(0.5f))
                .body("[0].details[0].matches[0].notationFactor", equalTo(0.7f))
                .body("[0].details[0].matches[0].condition", equalTo("WORN"))
                .body("[0].details[0].effectiveCount", equalTo(0.35f));
    }

    @Test
    void ensembleWithoutVoices_hasNoCoverage() {
        given().queryParam("ensemble", withoutVoices)
                .get("/api/sheets/{s}/coverage", sheet)
                .then()
                .statusCode(200)
                .body("", empty());
    }

    @Test
    void unknownEnsemble_isNotFound() {
        given().queryParam("ensemble", UUID.randomUUID())
                .get("/api/sheets/{s}/coverage", sheet)
                .then()
                .statusCode(404);
    }

    private String createInstrument(String name) {
        String id = "COV-" + UUID.randomUUID().toString().toUpperCase(Locale.ROOT);
        post("/api/instruments", Map.of("id", id, "name", name));
        created.add("/api/instruments/" + id);
        return id;
    }

    private String createEnsemble(String name) {
        return create("/api/ensembles", Map.of("name", "Coverage " + name));
    }

    private void addVoice(String ensemble, boolean required, int weight, String instrument, double factor) {
        String voices = "/api/ensembles/" + ensemble + "/voices";
        String voice = post(
                voices,
                Map.of("label", "Voice", "required", required, "minCount", 1, "targetCount", 1, "weight", weight));
        post(
                voices + "/" + voice + "/options",
                Map.of("instrumentId", instrument, "type", "ALTERNATE", "factor", factor));
    }

    private String create(String path, Map<String, Object> body) {
        String id = post(path, body);
        created.add(path + "/" + id);
        return id;
    }

    private static String post(String path, Map<String, Object> body) {
        return given().contentType(ContentType.JSON)
                .body(body)
                .post(path)
                .then()
                .statusCode(200)
                .extract()
                .path("id");
    }
}
