package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.nullValue;

import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * When a piece was played ({@code GET /sheets/{id}/performances}, ADR-0025): past setlists that
 * aren't drafts, as far as the caller may see them.
 */
@QuarkusTest
class SheetPerformancesTest {

    private static final LocalDate TODAY = LocalDate.now();

    @Inject
    SheetCollectionService collectionService;

    @Inject
    SheetService sheetService;

    @Inject
    EnsembleService ensembleService;

    private final String tag = "Performances " + UUID.randomUUID();
    private final List<String> collections = new ArrayList<>();
    private UUID ensemble;
    private String sheet;

    @BeforeEach
    void createSheetAndEnsemble() {
        CreateSheetMusic newSheet = ObjectMother.createSimpleSheetMusic();
        newSheet.setTitle(tag);
        sheet = sheetService.addSheet(newSheet).getId().toString();
        CreateEnsemble newEnsemble = new CreateEnsemble();
        newEnsemble.setName(tag);
        ensemble = ensembleService.addEnsemble(newEnsemble).getId();
    }

    @AfterEach
    void deleteData() {
        collections.forEach(collectionService::delete);
        sheetService.deleteSheet(sheet);
        ensembleService.deleteEnsemble(ensemble.toString());
    }

    @Test
    @TestSecurity(user = "admin1", roles = "admin")
    void pastSetlists_theLatestFirst() {
        played("older", TODAY.minusYears(2));
        String latest = played("latest", TODAY.minusDays(1));

        performances()
                .body("name", contains("latest", "older"))
                .body("[0].collectionId", equalTo(latest))
                .body("[0].date", equalTo(TODAY.minusDays(1).toString()))
                .body("[0].venue", equalTo("Town hall"))
                .body("[0].ensembleName", equalTo(tag))
                .body("[0].times", equalTo(1));
    }

    @Test
    @TestSecurity(user = "admin1", roles = "admin")
    void whatDoesNotCount() {
        setlist("today", TODAY, CollectionVisibility.ADMINS_ONLY, CollectionType.SETLIST, ensemble);
        setlist("to come", TODAY.plusDays(3), CollectionVisibility.ADMINS_ONLY, CollectionType.SETLIST, ensemble);
        setlist("no date", null, CollectionVisibility.ADMINS_ONLY, CollectionType.SETLIST, ensemble);
        setlist("draft", TODAY.minusDays(9), CollectionVisibility.PRIVATE, CollectionType.SETLIST, ensemble);
        setlist("folder", TODAY.minusDays(9), CollectionVisibility.ADMINS_ONLY, CollectionType.FOLDER, ensemble);

        performances().body("$", empty());
    }

    @Test
    @TestSecurity(user = "admin1", roles = "admin")
    void archivedSetlists_andThoseWithoutAnEnsemble_count() {
        String id = setlist(
                "serenade", TODAY.minusYears(1), CollectionVisibility.ADMINS_ONLY, CollectionType.SETLIST, null);
        given().contentType(ContentType.JSON)
                .post("/api/sheet-collections/{id}/archive", id)
                .then()
                .statusCode(204);

        performances().body("name", contains("serenade")).body("[0].ensembleName", nullValue());
    }

    @Test
    @TestSecurity(user = "admin1", roles = "admin")
    void aPieceTwiceInTheSetlist_wasPlayedTwice() {
        add(played("with encore", TODAY.minusDays(1)));

        performances().body("name", contains("with encore")).body("[0].times", equalTo(2));
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    void aMember_seesOnlyReleasedOnes() {
        played("not released", TODAY.minusDays(1));
        setlist("released", TODAY.minusDays(2), CollectionVisibility.WHOLE_ENSEMBLE, CollectionType.SETLIST, ensemble);

        performances().body("name", contains("released"));
    }

    private ValidatableResponse performances() {
        return given().get("/api/sheets/{id}/performances", sheet).then().statusCode(200);
    }

    private String played(String name, LocalDate date) {
        return setlist(name, date, CollectionVisibility.ADMINS_ONLY, CollectionType.SETLIST, ensemble);
    }

    /** A collection with the piece in it. */
    private String setlist(
            String name, LocalDate date, CollectionVisibility visibility, CollectionType type, UUID ensembleId) {
        SheetCollection collection = new SheetCollection();
        collection.setName(name);
        collection.setType(type);
        collection.setDate(date);
        collection.setVenue("Town hall");
        collection.setVisibility(visibility);
        collection.setEnsembleId(ensembleId);
        String id = collectionService.add(collection).getId().toString();
        collections.add(id);
        add(id);
        return id;
    }

    private void add(String collection) {
        CreateCollectionItem item = new CreateCollectionItem();
        item.setType(CollectionItemType.SHEET);
        item.setSheetId(UUID.fromString(sheet));
        collectionService.addItem(collection, item);
    }
}
