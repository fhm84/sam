package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Copying a setlist for another day: what the copy takes over, what not, and that it stands alone. */
@QuarkusTest
@TestSecurity(
        user = "librarian2",
        roles = {"music_librarian"})
@OidcSecurity(claims = @Claim(key = "sub", value = "sub-librarian-b"))
class CollectionCopyTest {

    private static final String COPY = "/api/sheet-collections/{id}/copy";
    private static final String NOTE = "Notes of the speaker " + UUID.randomUUID();

    @Inject
    SheetCollectionService collectionService;

    @Inject
    SheetCollectionRepository collectionRepository;

    @Inject
    SheetService sheetService;

    @Inject
    EnsembleService ensembleService;

    private final String tag = "Copy " + UUID.randomUUID();
    private final List<String> collections = new ArrayList<>();
    private UUID ensemble;
    private String sheet;
    private String original;

    @BeforeEach
    void createSetlist() throws Exception {
        CreateEnsemble newEnsemble = new CreateEnsemble();
        newEnsemble.setName(tag);
        ensemble = ensembleService.addEnsemble(newEnsemble).getId();
        CreateSheetMusic newSheet = ObjectMother.createSimpleSheetMusic();
        newSheet.setTitle(tag);
        sheet = sheetService.addSheet(newSheet).getId().toString();

        original = createSetlist(CollectionVisibility.WHOLE_ENSEMBLE);
        add(original, CollectionItemType.SHEET, "1");
        add(original, CollectionItemType.TEXT, "2");
        add(original, CollectionItemType.SHEET, "3");
        String text = items(original).extract().path("data[1].id");
        collectionService.attachDocument(
                original, text, "note.txt", new ByteArrayInputStream(NOTE.getBytes(StandardCharsets.UTF_8)));
    }

    @AfterEach
    void deleteData() {
        collections.forEach(collectionService::delete);
        sheetService.deleteSheet(sheet);
        ensembleService.deleteEnsemble(ensemble.toString());
    }

    @Test
    void copyHasTheDetailsPiecesAndTexts_withItsOwnNameAndDate() {
        collectionService.archive(original);

        String copy = copy(original, Map.of("name", " Second evening ", "date", "2027-06-20"))
                .body("name", equalTo("Second evening"))
                .body("date", equalTo("2027-06-20"))
                .body("type", equalTo("SETLIST"))
                .body("description", equalTo("Open air"))
                .body("venue", equalTo("Town hall"))
                .body("startTime", equalTo("19:30:00"))
                .body("changeover", equalTo("PT1M"))
                .body("coverColor", equalTo("#3b82f6"))
                .body("ensembleId", equalTo(ensemble.toString()))
                .body("archived", equalTo(false))
                .extract()
                .path("id");

        items(copy)
                .body("data.type", contains("SHEET", "TEXT", "SHEET"))
                .body("data.identifier", contains("1", "2", "3"))
                .body("data[0].sheetId", equalTo(sheet))
                .body("data[1].textContent", equalTo("Welcome"))
                .body("data[1].duration", equalTo("PT5M"))
                .body("data[1].attachment.displayName", equalTo("note.txt"));
        // The original is as it was
        given().get("/api/sheet-collections/{id}", original)
                .then()
                .statusCode(200)
                .body("name", equalTo(tag))
                .body("date", equalTo("2026-06-20"))
                .body("archived", equalTo(true))
                .body("items", hasSize(3));
    }

    @Test
    void copyIsNotReleased_andHasNoVisibilityWindow() {
        copy(original, Map.of("name", "Next year"))
                .body("visibility", equalTo("ADMINS_ONLY"))
                .body("visibleFrom", nullValue())
                .body("visibleUntil", nullValue())
                .body("date", nullValue());
    }

    @Test
    void copyOfADraft_isTheCallersDraft() {
        String draft = createSetlist(CollectionVisibility.PRIVATE);

        String copy = copy(draft, Map.of("name", "Another draft"))
                .body("visibility", equalTo("PRIVATE"))
                .extract()
                .path("id");

        String creator = QuarkusTransaction.requiringNew()
                .call(() -> collectionRepository.findById(UUID.fromString(copy)).getCreatedBy());
        assertEquals("sub-librarian-b", creator);
    }

    @Test
    void copyKeepsItsFile_whenTheOriginalIsDeleted() {
        String copy = copy(original, Map.of("name", "Second evening")).extract().path("id");
        String originalFile = items(original).extract().path("data[1].attachment.id");
        String file = items(copy)
                .body("data[1].attachment.id", not(equalTo(originalFile)))
                .extract()
                .path("data[1].attachment.id");

        given().delete("/api/sheet-collections/{id}", original).then().statusCode(204);
        collections.remove(original);

        given().get("/api/documents/{id}", file).then().statusCode(200).body(equalTo(NOTE));
    }

    @Test
    void withoutAName_is400_andUnknown_is404() {
        given().contentType(ContentType.JSON)
                .body(Map.of("name", " "))
                .post(COPY, original)
                .then()
                .statusCode(400);
        given().contentType(ContentType.JSON)
                .body(Map.of("name", "x"))
                .post(COPY, UUID.randomUUID())
                .then()
                .statusCode(404);
    }

    private ValidatableResponse copy(String id, Map<String, String> request) {
        ValidatableResponse response = given().contentType(ContentType.JSON)
                .body(request)
                .post(COPY, id)
                .then()
                .statusCode(200);
        collections.add(response.extract().path("id"));
        return response;
    }

    private ValidatableResponse items(String id) {
        return given().get("/api/sheet-collections/{id}/items", id).then().statusCode(200);
    }

    private String createSetlist(CollectionVisibility visibility) {
        SheetCollection setlist = new SheetCollection();
        setlist.setName(tag);
        setlist.setDescription("Open air");
        setlist.setType(CollectionType.SETLIST);
        setlist.setDate(LocalDate.of(2026, 6, 20));
        setlist.setStartTime(LocalTime.of(19, 30));
        setlist.setChangeover(Duration.ofMinutes(1));
        setlist.setVenue("Town hall");
        setlist.setCoverColor("#3b82f6");
        setlist.setVisibility(visibility);
        setlist.setVisibleFrom(LocalDate.of(2026, 6, 1));
        setlist.setVisibleUntil(LocalDate.of(2026, 6, 30));
        setlist.setEnsembleId(ensemble);
        String id = collectionService.add(setlist).getId().toString();
        collections.add(id);
        return id;
    }

    private void add(String collection, CollectionItemType type, String identifier) {
        CreateCollectionItem item = new CreateCollectionItem();
        item.setType(type);
        item.setIdentifier(identifier);
        if (type == CollectionItemType.SHEET) {
            item.setSheetId(UUID.fromString(sheet));
        } else {
            item.setTextContent("Welcome");
            item.setDuration(Duration.ofMinutes(5));
        }
        collectionService.addItem(collection, item);
    }
}
