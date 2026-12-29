package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import de.halbmann.sam.api.entity.persons.Person;
import de.halbmann.sam.api.entity.sheets.DifficultyLevel;
import de.halbmann.sam.api.entity.sheets.Genre;
import de.halbmann.sam.api.entity.sheets.SheetMusic;
import de.halbmann.sam.api.entity.sheets.Style;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.json.bind.Jsonb;
import jakarta.json.bind.JsonbBuilder;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class SheetsResourceTest {

    @Test
    void testAddingSheetMusic() throws Exception {
        final SheetMusic sheet = new SheetMusic();
        sheet.setTitle("My first sheet");
        sheet.setGenre(Genre.SYMPHONY);
        sheet.setStyle(Style.CLASSICAL);
        sheet.setDifficultyLevel(DifficultyLevel.EASY);
        sheet.setPublisher("Who knows");
        sheet.setYearOfComposition(1875);
        final Person composer = new Person();
        composer.setName("This crazy guy");
        sheet.setComposer(composer);

        try (Jsonb jsonb = JsonbBuilder.newBuilder().build()) {
            given().contentType(ContentType.JSON)
                    .body(jsonb.toJson(sheet))
                    .post("/api/sheets")
                    .then()
                    .statusCode(200)
                    .contentType(ContentType.JSON)
                    .body("title", equalTo(sheet.getTitle()))
                    .body("genre", equalTo(sheet.getGenre().name()))
                    .body("difficultyLevel", equalTo(sheet.getDifficultyLevel().getGrade()))
                    .body("publisher", equalTo(sheet.getPublisher()))
                    .body("yearOfComposition", equalTo(sheet.getYearOfComposition()))
                    .body("composer.name", equalTo(composer.getName()));
        }
    }

    @Test
    void testAddingSheetMusic_plainJson() {
        final String testJson = """
                        {
                            "title": "Kuschelpolka",
                            "publisher": "Ewoton Verlag",
                            "composer": {
                                "name": "Frank Bernaerts"
                            },
                            "genre": "POLKA",
                            "type":""
                        }
                        """;

        SheetMusic sheetResponse = given().contentType(ContentType.JSON)
                .body(testJson)
                .post("/api/sheets")
                .then()
                .statusCode(200)
                .contentType(ContentType.JSON)
                .extract()
                .body()
                .as(SheetMusic.class);

        assertNotNull(sheetResponse);
        assertEquals("Kuschelpolka", sheetResponse.getTitle());
        assertEquals(Genre.POLKA, sheetResponse.getGenre());
        assertEquals("Ewoton Verlag", sheetResponse.getPublisher());
        assertNotNull(sheetResponse.getComposer());
        assertEquals("Frank Bernaerts", sheetResponse.getComposer().getName());

        // Filter by title: the shared test database may hold sheets from other test classes,
        // so the unfiltered first page is not guaranteed to contain the new sheet.
        given().queryParam("title", "Kuschelpolka")
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .contentType(ContentType.JSON)
                .body("size", greaterThanOrEqualTo(1))
                .body("totalCount", greaterThanOrEqualTo(1))
                .body("data.title", hasItem("Kuschelpolka"));
    }

    private static ValidatableResponse create(String title, String publisher) {
        return given().contentType(ContentType.JSON)
                .body(Map.of("title", title, "publisher", publisher))
                .post("/api/sheets")
                .then();
    }

    private static ValidatableResponse update(String id, String title, String publisher, int tempo) {
        return given().contentType(ContentType.JSON)
                .body(Map.of("title", title, "publisher", publisher, "tempo", tempo))
                .put("/api/sheets/{id}", id)
                .then();
    }

    @Test
    void afterACorrection_theNewTitleIsTakenAndTheOldOneIsFree() {
        final String typo = "Tpyo " + UUID.randomUUID();
        final String corrected = "Typo " + UUID.randomUUID();
        final String id = create(typo, "Test").statusCode(200).extract().path("id");

        update(id, corrected, "Test", 100).statusCode(204);

        create(corrected, "Test").statusCode(409).body("message", containsString(corrected));
        create(typo, "Test").statusCode(200);
    }

    @Test
    void anEditThatMakesAPieceOneTheArchiveHas_isRefusedAndChangesNothing() {
        final String title = "Edited into " + UUID.randomUUID();
        create(title, "Test").statusCode(200);
        final String id = create(title, "Another").statusCode(200).extract().path("id");

        update(id, title, "Test", 100).statusCode(409).body("message", containsString(title));

        given().get("/api/sheets/{id}", id)
                .then()
                .body("publisher", equalTo("Another"))
                .body("tempo", nullValue());
        // Its other data can be edited, and spelling that doesn't count changed
        update(id, title.toUpperCase(Locale.ROOT), "Another", 100).statusCode(204);
    }

    @Test
    void aPieceTheArchiveHas_isRefusedAsAConflict() {
        final String title = "Created twice " + UUID.randomUUID();
        final String body = """
                {"title": "%s", "genre": "POLKA", "publisher": "%s"}
                """;

        given().contentType(ContentType.JSON)
                .body(body.formatted(title, "Musikverlag Test"))
                .post("/api/sheets")
                .then()
                .statusCode(200);
        given().contentType(ContentType.JSON)
                .body(body.formatted(title, "Musikverlag Test"))
                .post("/api/sheets")
                .then()
                .statusCode(409)
                .body("message", containsString(title));

        // Another publisher's edition is a piece of its own
        given().contentType(ContentType.JSON)
                .body(body.formatted(title, "Another Publisher"))
                .post("/api/sheets")
                .then()
                .statusCode(200);
    }

    @Test
    void testCreateSheetWizardFields() {
        // collection to link at create time
        final String collectionId = given().contentType(ContentType.JSON)
                .body("""
                        {"name": "Wizard Test Collection", "type": "FOLDER"}
                        """)
                .post("/api/sheet-collections")
                .then()
                .statusCode(200)
                .extract()
                .path("id");

        // sheet with source and collection link
        final String sheetId = given().contentType(ContentType.JSON)
                .body("""
                        {
                            "title": "Wizard Piece",
                            "genre": "POLKA",
                            "source": "Musikverlag Test",
                            "collectionId": "%s"
                        }
                        """.formatted(collectionId))
                .post("/api/sheets")
                .then()
                .statusCode(200)
                .body("source", equalTo("Musikverlag Test"))
                .extract()
                .path("id");

        // the new sheet was added to the collection
        given().get("/api/sheet-collections/{collectionId}/items", collectionId)
                .then()
                .statusCode(200)
                .body("data.sheetId", hasItem(sheetId));

        // instrumentation with pages
        given().contentType(ContentType.JSON)
                .body("""
                        {"id": "TEST_WIZARD_FLUTE", "name": "Wizard Flute", "transposition": "C"}
                        """)
                .post("/api/instruments")
                .then()
                .statusCode(200);

        String instrumentationId = given().contentType(ContentType.JSON)
                .body("""
                        {"instrumentId": "TEST_WIZARD_FLUTE", "partLabel": "1", "pages": "1-2"}
                        """)
                .post("/api/sheets/{sheetId}/instrumentations", sheetId)
                .then()
                .statusCode(200)
                .body("instrument.id", equalTo("TEST_WIZARD_FLUTE"))
                .body("partLabel", equalTo("1"))
                .extract()
                .path("id");

        // the returned ID is the one of the new part (the assign dialog links a document to it)
        given().get("/api/sheets/{sheetId}/instrumentations", sheetId)
                .then()
                .statusCode(200)
                .body("id", hasItem(instrumentationId))
                .body("pages", hasItem("1-2"));

        // deleting a sheet that is still in a collection must remove the membership, not fail
        given().delete("/api/sheets/{sheetId}", sheetId).then().statusCode(204);

        given().get("/api/sheet-collections/{collectionId}/items", collectionId)
                .then()
                .statusCode(200)
                .body("data.sheetId", not(hasItem(sheetId)));
    }

    @Test
    void testRightsStatusAndGemaReportable_roundTripOnCreateAndUpdate() {
        final String sheetId = given().contentType(ContentType.JSON)
                .body("""
                        {
                            "title": "Rights Test Piece",
                            "genre": "POLKA",
                            "rightsStatus": "PERMITTED_ARCHIVE",
                            "gemaReportable": "YES"
                        }
                        """)
                .post("/api/sheets")
                .then()
                .statusCode(200)
                .body("rightsStatus", equalTo("PERMITTED_ARCHIVE"))
                .body("gemaReportable", equalTo("YES"))
                .extract()
                .path("id");

        given().get("/api/sheets/{sheetId}", sheetId)
                .then()
                .statusCode(200)
                .body("rightsStatus", equalTo("PERMITTED_ARCHIVE"))
                .body("gemaReportable", equalTo("YES"));

        given().contentType(ContentType.JSON)
                .body("""
                        {
                            "title": "Rights Test Piece",
                            "genre": "POLKA",
                            "rightsStatus": "NO_DIGITALIZATION",
                            "gemaReportable": "NO"
                        }
                        """)
                .put("/api/sheets/{sheetId}", sheetId)
                .then()
                .statusCode(204);

        given().get("/api/sheets/{sheetId}", sheetId)
                .then()
                .statusCode(200)
                .body("rightsStatus", equalTo("NO_DIGITALIZATION"))
                .body("gemaReportable", equalTo("NO"));
    }

    @Test
    void testMusicalAndArrangerFields_roundTripOnCreateAndUpdate() {
        final String sheetId = given().contentType(ContentType.JSON)
                .body("""
                        {
                            "title": "Musical Fields Test Piece",
                            "genre": "POLKA",
                            "tempo": 120,
                            "tonality": "B_FLAT_MAJOR",
                            "arrangementPublisher": "Musikverlag Tirol",
                            "arrangementRightsUntil": 2080
                        }
                        """)
                .post("/api/sheets")
                .then()
                .statusCode(200)
                .body("tempo", equalTo(120))
                .body("tonality", equalTo("B_FLAT_MAJOR"))
                .body("arrangementPublisher", equalTo("Musikverlag Tirol"))
                .body("arrangementRightsUntil", equalTo(2080))
                .extract()
                .path("id");

        given().get("/api/sheets/{sheetId}", sheetId)
                .then()
                .statusCode(200)
                .body("tempo", equalTo(120))
                .body("tonality", equalTo("B_FLAT_MAJOR"))
                .body("arrangementPublisher", equalTo("Musikverlag Tirol"))
                .body("arrangementRightsUntil", equalTo(2080));

        given().contentType(ContentType.JSON)
                .body("""
                        {
                            "title": "Musical Fields Test Piece",
                            "genre": "POLKA",
                            "tempo": 96,
                            "tonality": "G_MINOR",
                            "arrangementPublisher": "Edition Nordklang",
                            "arrangementRightsUntil": 2050
                        }
                        """)
                .put("/api/sheets/{sheetId}", sheetId)
                .then()
                .statusCode(204);

        given().get("/api/sheets/{sheetId}", sheetId)
                .then()
                .statusCode(200)
                .body("tempo", equalTo(96))
                .body("tonality", equalTo("G_MINOR"))
                .body("arrangementPublisher", equalTo("Edition Nordklang"))
                .body("arrangementRightsUntil", equalTo(2050));
    }

    @Test
    void testFilterByGenreAndLetters() {
        // unique title: the Dev Services test DB may be reused across runs
        final String title = "Qzgenre Overture " + java.util.UUID.randomUUID();
        given().contentType(ContentType.JSON)
                .body("{\"title\": \"%s\", \"genre\": \"OVERTURE\"}".formatted(title))
                .post("/api/sheets")
                .then()
                .statusCode(200);

        given().queryParam("genre", "OVERTURE")
                .queryParam("title", title)
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("data.title", hasItem(title))
                .body("data.genre", everyItem(equalTo("OVERTURE")));

        // case-insensitive, and no match for another genre
        given().queryParam("genre", "overture")
                .get("/api/sheets/letters")
                .then()
                .statusCode(200)
                .body("$", hasItem("Q"));
        given().queryParam("genre", "POLKA")
                .queryParam("title", title)
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("data", empty());
    }

    @Test
    void testUnknownGenreFilterIsBadRequest() {
        given().queryParam("genre", "NOT_A_GENRE").get("/api/sheets").then().statusCode(400);
        given().queryParam("genre", "NOT_A_GENRE")
                .get("/api/sheets/letters")
                .then()
                .statusCode(400);
    }
}
