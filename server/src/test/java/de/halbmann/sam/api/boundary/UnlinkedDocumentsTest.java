package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.response.ValidatableResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The list behind the Uploads page: newest first, sorted by name on request, searched by file name. */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class UnlinkedDocumentsTest {

    /** Other tests leave uploads behind; this one's share a word. */
    private String word;

    @BeforeEach
    void threeUploads() {
        word = "u" + UUID.randomUUID().toString().substring(0, 8);
        upload("B_" + word + ".txt");
        upload("C " + word + ".txt");
        upload("A " + word + ".txt");
    }

    @Test
    void newestFirst() {
        list("q", word).body("data.filename", contains(name("A "), name("C "), name("B_")));
        list().body("data[0].filename", equalTo(name("A ")));
    }

    @Test
    void sortedByNameEitherWay() {
        list("q", word, "sortBy", "filename").body("data.filename", contains(name("A "), name("B_"), name("C ")));
        list("q", word, "sortBy", "filename", "sortOrder", "DESC")
                .body("data.filename", contains(name("C "), name("B_"), name("A ")));
    }

    @Test
    void unknownSortFieldIsRefused() {
        given().queryParam("sortBy", "path")
                .get("/api/documents/unlinked")
                .then()
                .statusCode(400);
    }

    @Test
    void searchIgnoresCaseAndTakesWildcardsLiterally() {
        list("q", " a " + word.toUpperCase() + " ")
                .body("data.filename", contains(name("A ")))
                .body("totalCount", is(1));
        list("q", "b_" + word).body("totalCount", is(1));
        list("q", "a_" + word).body("totalCount", is(0));
        list("q", " ").body("data[0].filename", equalTo(name("A ")));
    }

    @Test
    void theTotalCountsEveryPage() {
        list("q", word, "size", 2, "page", 1)
                .body("data.filename", contains(name("B_")))
                .body("totalCount", is(3));
    }

    @Test
    void tellsWhenItWasUploaded() {
        String uploadedAt = list("q", word).extract().path("data[0].uploadedAt");
        Duration age =
                Duration.between(Instant.parse(uploadedAt), Instant.now()).abs();
        assertTrue(age.compareTo(Duration.ofMinutes(5)) < 0, "uploaded just now, but says " + uploadedAt);
    }

    private String name(String prefix) {
        return prefix + word + ".txt";
    }

    private static ValidatableResponse list(Object... params) {
        var request = given();
        for (int i = 0; i < params.length; i += 2) {
            request.queryParam((String) params[i], params[i + 1]);
        }
        return request.get("/api/documents/unlinked").then().statusCode(200);
    }

    private static void upload(String filename) {
        byte[] content = ("upload " + UUID.randomUUID()).getBytes(StandardCharsets.UTF_8);
        given().multiPart("file", filename, content, "text/plain")
                .post("/api/documents")
                .then()
                .statusCode(200);
    }
}
