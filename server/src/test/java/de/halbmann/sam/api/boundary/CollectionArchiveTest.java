package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.equalTo;

import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Archived collections are out of the way, not gone: the list shows them only when asked for them. */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class CollectionArchiveTest {

    @Inject
    SheetCollectionService collectionService;

    @Inject
    SheetService sheetService;

    private final String tag = "Archive " + UUID.randomUUID();
    private String sheetId;
    private String current;
    private String past;

    @BeforeEach
    void createData() {
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(tag);
        sheetId = sheetService.addSheet(sheet).getId().toString();
        current = createCollection(" current");
        past = createCollection(" past");
        given().contentType(ContentType.JSON)
                .post("/api/sheet-collections/{id}/archive", past)
                .then()
                .statusCode(204);
    }

    @AfterEach
    void deleteData() {
        collectionService.delete(current);
        collectionService.delete(past);
        sheetService.deleteSheet(sheetId);
    }

    private String createCollection(String name) {
        SheetCollection collection = new SheetCollection();
        collection.setName(tag + name);
        collection.setVisibility(CollectionVisibility.ADMINS_ONLY);
        String id = collectionService.add(collection).getId().toString();
        CreateCollectionItem item = new CreateCollectionItem();
        item.setType(CollectionItemType.SHEET);
        item.setSheetId(UUID.fromString(sheetId));
        collectionService.addItem(id, item);
        return id;
    }

    private ValidatableResponse list(Boolean archived) {
        var request = given().queryParam("name", tag);
        if (archived != null) {
            request.queryParam("archived", archived);
        }
        return request.get("/api/sheet-collections").then().statusCode(200);
    }

    @Test
    void listLeavesOutArchivedOnes_unlessAskedForThem() {
        list(null).body("data.id", contains(current)).body("totalCount", equalTo(1));
        list(false).body("data.id", contains(current));
        list(true)
                .body("data.id", contains(past))
                .body("data.archived", contains(true))
                .body("totalCount", equalTo(1));
    }

    @Test
    void archivedOneCanStillBeOpened_andStaysInTheHistoryOfItsPieces() {
        given().get("/api/sheet-collections/{id}", past).then().statusCode(200).body("archived", equalTo(true));
        given().get("/api/sheets/{id}/collections", sheetId)
                .then()
                .statusCode(200)
                .body("data.id", containsInAnyOrder(current, past));
    }

    @Test
    void editingKeepsItArchived_andOnlyItsOwnRequestBringsItBack() {
        given().contentType(ContentType.JSON)
                .body("{\"name\":\"" + tag + " past, renamed\",\"archived\":false}")
                .put("/api/sheet-collections/{id}", past)
                .then()
                .statusCode(204);
        list(true).body("data.name", contains(tag + " past, renamed"));

        given().delete("/api/sheet-collections/{id}/archive", past).then().statusCode(204);
        list(null).body("data.id", containsInAnyOrder(current, past));
    }
}
