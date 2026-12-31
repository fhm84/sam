package de.halbmann.sam.business.ensembles.controller;

import static io.restassured.RestAssured.given;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.business.ensembles.boundary.CoverageSnapshotRepository;
import de.halbmann.sam.business.ensembles.entity.CoverageSnapshotEntity;
import de.halbmann.sam.business.sheets.controller.InstrumentationService;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import jakarta.inject.Inject;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Coverage follows every change it depends on, without anyone computing it by hand. */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class AutomaticCoverageTest {

    private static final Duration BACKGROUND = Duration.ofSeconds(20);

    @Inject
    CoverageSnapshotRepository snapshots;

    @Inject
    InstrumentationService instrumentationService;

    private final List<String> created = new ArrayList<>();
    private String flute;
    private String tuba;
    private String ensemble;
    private String sheet;

    @BeforeEach
    void ensembleThatNeedsAFlute() {
        flute = createInstrument("Flute");
        tuba = createInstrument("Tuba");
        sheet = createSheet();
        ensemble = create("/api/ensembles", Map.of("name", "Coverage " + UUID.randomUUID()));
        addOption(addVoice("Flutes"), flute);
        awaitStatus("INCOMPLETE");
    }

    @AfterEach
    void cleanUp() {
        // The ensemble first: its voices use the instruments, as do the sheets' parts
        for (String path : created.reversed()) {
            given().delete(path);
        }
    }

    @Test
    void partsAddedChangedAndDeleted_countAtOnce() {
        String part = addPart(sheet, flute);
        assertEquals("COMPLETE", status(sheet));

        json().body(Map.of("instrumentId", flute, "notationType", "TABLATURE"))
                .put("/api/sheets/{s}/instrumentations/{i}", sheet, part)
                .then()
                .statusCode(204);
        // Tablature counts for 0.7 of a part, and the voice needs one
        assertEquals("INCOMPLETE", status(sheet));

        given().delete("/api/sheets/{s}/instrumentations/{i}", sheet, part)
                .then()
                .statusCode(204);
        assertEquals("INCOMPLETE", status(sheet));
    }

    @Test
    void newSheet_hasCoverageAtOnce() {
        assertEquals("INCOMPLETE", status(createSheet()));
    }

    @Test
    void voiceAddedChangedAndDeleted_countsForEverySheet() {
        addPart(sheet, flute);
        assertEquals("COMPLETE", status(sheet));

        String bass = addVoice("Bass");
        String option = addOption(bass, tuba);
        awaitStatus("INCOMPLETE");

        json().body(Map.of("instrumentId", flute, "type", "PRIMARY", "factor", 1.0))
                .put("/api/ensembles/{e}/voices/{v}/options/{o}", ensemble, bass, option)
                .then()
                .statusCode(204);
        json().body(Map.of("label", "Bass", "required", false, "minCount", 1, "targetCount", 1, "weight", 0.01))
                .put("/api/ensembles/{e}/voices/{v}", ensemble, bass)
                .then()
                .statusCode(204);
        awaitStatus("COMPLETE");

        given().delete("/api/ensembles/{e}/voices/{v}", ensemble, bass).then().statusCode(204);
        await("one voice", () -> snapshot(sheet).getScore() == 1.0);
    }

    @Test
    void instrumentChanged_countsForItsEnsembles() {
        // With a clef, a part for an instrument that doesn't transpose counts for 0.7
        post("/api/sheets/" + sheet + "/instrumentations", Map.of("instrumentId", flute, "clef", "TREBLE"));
        assertEquals("INCOMPLETE", status(sheet));

        json().body(Map.of("id", flute, "name", "Flute", "transposition", "C"))
                .put("/api/instruments/{i}", flute)
                .then()
                .statusCode(204);

        awaitStatus("COMPLETE");
    }

    @Test
    void ensembleWithoutVoices_hasNoCoverage() {
        List<String> voices =
                given().get("/api/ensembles/{e}/voices", ensemble).jsonPath().getList("id");
        voices.forEach(voice -> given().delete("/api/ensembles/{e}/voices/{v}", ensemble, voice)
                .then()
                .statusCode(204));

        await("no snapshot", () -> snapshot(sheet) == null);
        given().get("/api/ensembles/{e}/coverage/status", ensemble).then().statusCode(404);

        assertNull(snapshot(createSheet()));
    }

    @Test
    void conditionOfAPart_isInTheSnapshotAtOnce() {
        String part = addPart(sheet, flute);
        json().body(Map.of("instrumentId", flute, "physicalCondition", "WORN"))
                .put("/api/sheets/{s}/instrumentations/{i}", sheet, part)
                .then()
                .statusCode(204);

        assertEquals("COMPLETE", status(sheet));
        String details = snapshot(sheet).getDetails();
        assertTrue(details.contains("WORN"), details);
    }

    @Test
    void rolledBackChange_changesNothing() {
        CreateInstrumentation part = new CreateInstrumentation();
        part.setInstrumentId(flute);

        assertThrows(
                IllegalStateException.class,
                () -> QuarkusTransaction.requiringNew().run(() -> {
                    instrumentationService.addInstrumentation(sheet, part);
                    throw new IllegalStateException("fails after the part was added");
                }));

        assertEquals("INCOMPLETE", status(sheet));
    }

    /** More at once than there are database connections: waiting for the turn must not hold one. */
    @Test
    void manySavesAtOnce_allCount() {
        List<String> sheets = new ArrayList<>();
        for (int i = 0; i < 40; i++) {
            sheets.add(createSheet());
        }
        try (ExecutorService executor = Executors.newFixedThreadPool(40)) {
            CompletableFuture.allOf(sheets.stream()
                            .map(id -> CompletableFuture.runAsync(() -> addPart(id, flute), executor))
                            .toArray(CompletableFuture[]::new))
                    .join();
        }

        assertEquals(
                List.of(),
                sheets.stream().filter(id -> !"COMPLETE".equals(status(id))).toList());
    }

    private String createInstrument(String name) {
        String id = "COV-" + UUID.randomUUID().toString().toUpperCase(Locale.ROOT);
        json().body(Map.of("id", id, "name", name))
                .post("/api/instruments")
                .then()
                .statusCode(200);
        created.add("/api/instruments/" + id);
        return id;
    }

    private String createSheet() {
        return create("/api/sheets", Map.of("title", "Coverage " + UUID.randomUUID()));
    }

    private String create(String path, Map<String, Object> body) {
        String id = post(path, body);
        created.add(path + "/" + id);
        return id;
    }

    private String addPart(String sheetId, String instrument) {
        return post("/api/sheets/" + sheetId + "/instrumentations", Map.of("instrumentId", instrument));
    }

    private String addVoice(String label) {
        return post(
                "/api/ensembles/" + ensemble + "/voices",
                Map.of("label", label, "required", true, "minCount", 1, "targetCount", 1, "weight", 1.0));
    }

    private String addOption(String voice, String instrument) {
        return post(
                "/api/ensembles/" + ensemble + "/voices/" + voice + "/options",
                Map.of("instrumentId", instrument, "type", "PRIMARY", "factor", 1.0));
    }

    private static String post(String path, Map<String, Object> body) {
        return json().body(body).post(path).then().statusCode(200).extract().path("id");
    }

    private static RequestSpecification json() {
        return given().contentType(ContentType.JSON);
    }

    private void awaitStatus(String expected) {
        await(expected, () -> Objects.equals(expected, status(sheet)));
    }

    private static void await(String what, BooleanSupplier condition) {
        long end = System.nanoTime() + BACKGROUND.toNanos();
        while (!condition.getAsBoolean()) {
            if (System.nanoTime() > end) {
                throw new AssertionError("Not within " + BACKGROUND + ": " + what);
            }
            try {
                Thread.sleep(50);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(e);
            }
        }
    }

    private String status(String sheetId) {
        CoverageSnapshotEntity snapshot = snapshot(sheetId);
        return snapshot == null ? null : snapshot.getStatus().name();
    }

    private CoverageSnapshotEntity snapshot(String sheetId) {
        return QuarkusTransaction.requiringNew()
                .call(() -> snapshots
                        .findByEnsembleAndSheet(UUID.fromString(ensemble), UUID.fromString(sheetId))
                        .orElse(null));
    }
}
