package de.halbmann.sam.business.collections.boundary;

import static io.restassured.RestAssured.given;
import static org.junit.jupiter.api.Assertions.*;

import de.halbmann.sam.api.entity.collections.CollectionType;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/** The collection list filters by type, alone and together with a name. */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class CollectionTypeFilterTest {

    private final List<String> createdIds = new ArrayList<>();

    @AfterEach
    void deleteCreatedData() {
        createdIds.forEach(id -> given().delete("/api/sheet-collections/{id}", id));
        createdIds.clear();
    }

    @Test
    void typeFilter_returnsOnlyThatType_alsoWithAName() {
        String suffix = UUID.randomUUID().toString();
        String setlist = createCollection("Type Filter Setlist " + suffix, CollectionType.SETLIST);
        String folder = createCollection("Type Filter Folder " + suffix, CollectionType.FOLDER);

        List<String> setlists = ids(Map.of("type", "SETLIST"));
        assertTrue(setlists.contains(setlist));
        assertFalse(setlists.contains(folder));

        assertEquals(List.of(folder), ids(Map.of("type", "FOLDER", "name", suffix)));
    }

    private List<String> ids(Map<String, String> filter) {
        return given().queryParams(filter)
                .queryParam("size", -1)
                .get("/api/sheet-collections")
                .then()
                .statusCode(200)
                .extract()
                .jsonPath()
                .getList("data.id", String.class);
    }

    private String createCollection(String name, CollectionType type) {
        SheetCollection collection = new SheetCollection();
        collection.setName(name);
        collection.setType(type);
        String id = given().contentType(ContentType.JSON)
                .body(collection)
                .post("/api/sheet-collections")
                .then()
                .statusCode(200)
                .extract()
                .path("id");
        createdIds.add(id);
        return id;
    }
}
