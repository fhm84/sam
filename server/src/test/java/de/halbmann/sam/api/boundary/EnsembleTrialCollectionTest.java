package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;

import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * An ensemble names its collection for trying out new pieces ("Zum Anspielen", ADR-0021): one of
 * its own collections, cleared when that collection is deleted. Collection items carry when they
 * were added, for the members' "new" badge.
 */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class EnsembleTrialCollectionTest {

    @Inject
    EnsembleService ensembleService;

    @Inject
    SheetCollectionService collectionService;

    @Inject
    SheetService sheetService;

    private final String tag = "Trial " + UUID.randomUUID();
    private String ensemble;
    private String other;
    private String ownCollection;
    private String otherCollection;

    @BeforeEach
    void createData() {
        ensemble = createEnsemble("own");
        other = createEnsemble("other");
        ownCollection = createCollection("Zum Anspielen", ensemble);
        otherCollection = createCollection("foreign", other);
    }

    @AfterEach
    void deleteData() {
        if (ownCollection != null) {
            collectionService.delete(ownCollection);
        }
        collectionService.delete(otherCollection);
        ensembleService.deleteEnsemble(ensemble);
        ensembleService.deleteEnsemble(other);
    }

    private String createEnsemble(String name) {
        CreateEnsemble newEnsemble = new CreateEnsemble();
        newEnsemble.setName(tag + " " + name);
        return ensembleService.addEnsemble(newEnsemble).getId().toString();
    }

    private String createCollection(String name, String ensembleId) {
        SheetCollection collection = new SheetCollection();
        collection.setName(tag + " " + name);
        collection.setEnsembleId(UUID.fromString(ensembleId));
        return collectionService.add(collection).getId().toString();
    }

    private static String ensembleJson(String name, String trialCollection) {
        return "{\"name\":\"" + name + "\",\"trialCollectionId\":\"" + trialCollection + "\"}";
    }

    @Test
    void ensemble_namesOneOfItsOwnCollections_forTryingOutPieces() {
        given().contentType(ContentType.JSON)
                .body(ensembleJson(tag + " own", ownCollection))
                .put("/api/ensembles/" + ensemble)
                .then()
                .statusCode(204);
        given().get("/api/ensembles/" + ensemble).then().body("trialCollectionId", equalTo(ownCollection));

        given().contentType(ContentType.JSON)
                .body(ensembleJson(tag + " own", otherCollection))
                .put("/api/ensembles/" + ensemble)
                .then()
                .statusCode(400);
    }

    @Test
    void trialCollection_andArchive_excludeEachOther() {
        given().contentType(ContentType.JSON)
                .body(ensembleJson(tag + " own", ownCollection))
                .put("/api/ensembles/" + ensemble)
                .then()
                .statusCode(204);
        given().contentType(ContentType.JSON)
                .post("/api/sheet-collections/" + ownCollection + "/archive")
                .then()
                .statusCode(409);

        given().contentType(ContentType.JSON)
                .post("/api/sheet-collections/" + otherCollection + "/archive")
                .then()
                .statusCode(204);
        given().contentType(ContentType.JSON)
                .body(ensembleJson(tag + " other", otherCollection))
                .put("/api/ensembles/" + other)
                .then()
                .statusCode(400);
    }

    @Test
    void deletingTheTrialCollection_clearsIt() {
        given().contentType(ContentType.JSON)
                .body(ensembleJson(tag + " own", ownCollection))
                .put("/api/ensembles/" + ensemble)
                .then()
                .statusCode(204);
        collectionService.delete(ownCollection);
        ownCollection = null;
        given().get("/api/ensembles/" + ensemble).then().body("trialCollectionId", nullValue());
    }

    @Test
    void collectionItems_tellWhenTheyWereAdded() {
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(tag);
        String sheetId = sheetService.addSheet(sheet).getId().toString();
        try {
            given().contentType(ContentType.JSON)
                    .body("{\"type\":\"SHEET\",\"sheetId\":\"" + sheetId + "\"}")
                    .post("/api/sheet-collections/" + ownCollection + "/items")
                    .then()
                    .statusCode(204);
            given().get("/api/sheet-collections/" + ownCollection + "/items")
                    .then()
                    .statusCode(200)
                    .body("data[0].addedAt", notNullValue())
                    // Just added: new to the members, the server decides ("neu" badge)
                    .body("data[0].recentlyAdded", equalTo(true));
        } finally {
            collectionService.delete(ownCollection);
            ownCollection = null;
            sheetService.deleteSheet(sheetId);
        }
    }
}
