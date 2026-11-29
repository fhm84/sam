package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasItems;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.ensembles.CreateEnsembleMembership;
import de.halbmann.sam.api.entity.ensembles.EnsembleRole;
import de.halbmann.sam.api.entity.members.Member;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.ensembles.controller.EnsembleMembershipService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.members.controller.MemberService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Who sees which collection (ADR-0021), with released-only reading off as configured in tests:
 * {@code WHOLE_ENSEMBLE} (released) every login; {@code ADMINS_ONLY} (not released) the music
 * librarian, the admin and the conductors of the collection's ensemble; {@code PRIVATE} its
 * creator and the admin, and every librarian when no creator was recorded. A hidden collection
 * answers 404, for reads and writes alike. New collections start not released, and a released one
 * needs its ensemble. What the switch changes for members is {@code CollectionReaderTest}'s part.
 * Test data is created through the services, independent of the caller.
 */
@QuarkusTest
class CollectionVisibilityTest {

    private static final String CREATOR = "sub-librarian-a";
    private static final String CONDUCTOR = "sub-conductor-visibility";

    @Inject
    SheetCollectionService collectionService;

    @Inject
    SheetCollectionRepository collectionRepository;

    @Inject
    SheetService sheetService;

    @Inject
    EnsembleService ensembleService;

    @Inject
    EnsembleMembershipService membershipService;

    @Inject
    MemberService memberService;

    private final String tag = "Visibility " + UUID.randomUUID();
    private UUID ensemble;
    private UUID otherEnsemble;
    private String conductorId;
    private String open;
    private String defaulted;
    private String adminsOnly;
    private String otherAdminsOnly;
    private String draft;
    private String legacyPrivate;
    private String sheetId;

    @BeforeEach
    void createCollections() {
        ensemble = createEnsemble("own");
        otherEnsemble = createEnsemble("other");
        // The conductor of the first ensemble
        Member conductor = new Member();
        conductor.setName(tag + " conductor");
        conductorId = memberService.addMember(conductor).getId().toString();
        memberService.linkUser(conductorId, CONDUCTOR);
        CreateEnsembleMembership seat = new CreateEnsembleMembership();
        seat.setMemberId(UUID.fromString(conductorId));
        seat.setRole(EnsembleRole.CONDUCTOR);
        membershipService.addMember(ensemble.toString(), seat);

        open = createCollection("open", CollectionVisibility.WHOLE_ENSEMBLE, ensemble, null);
        defaulted = createCollection("defaulted", null, ensemble, null);
        adminsOnly = createCollection("admins", CollectionVisibility.ADMINS_ONLY, ensemble, null);
        otherAdminsOnly = createCollection("other admins", CollectionVisibility.ADMINS_ONLY, otherEnsemble, null);
        draft = createCollection("draft", CollectionVisibility.PRIVATE, null, CREATOR);
        legacyPrivate = createCollection("legacy private", CollectionVisibility.PRIVATE, null, null);
        // One sheet in every collection, for the sheet's collections endpoint
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(tag);
        sheetId = sheetService.addSheet(sheet).getId().toString();
        for (String collection : all()) {
            CreateCollectionItem item = new CreateCollectionItem();
            item.setType(CollectionItemType.SHEET);
            item.setSheetId(UUID.fromString(sheetId));
            collectionService.addItem(collection, item);
        }
    }

    @AfterEach
    void deleteData() {
        sheetService.deleteSheet(sheetId);
        for (String id : all()) {
            collectionService.delete(id);
        }
        // Collections created through the API by a test
        QuarkusTransaction.requiringNew().run(() -> collectionRepository.delete("name like ?1", tag + "%"));
        memberService.deleteMember(conductorId);
        ensembleService.deleteEnsemble(ensemble.toString());
        ensembleService.deleteEnsemble(otherEnsemble.toString());
    }

    private String[] all() {
        return new String[] {open, defaulted, adminsOnly, otherAdminsOnly, draft, legacyPrivate};
    }

    private UUID createEnsemble(String name) {
        CreateEnsemble newEnsemble = new CreateEnsemble();
        newEnsemble.setName(tag + " " + name);
        return ensembleService.addEnsemble(newEnsemble).getId();
    }

    private String createCollection(String name, CollectionVisibility visibility, UUID ensembleId, String createdBy) {
        SheetCollection collection = new SheetCollection();
        collection.setName(tag + " " + name);
        collection.setVisibility(visibility);
        collection.setEnsembleId(ensembleId);
        String id = collectionService.add(collection).getId().toString();
        QuarkusTransaction.requiringNew()
                .run(() -> collectionRepository.findById(UUID.fromString(id)).setCreatedBy(createdBy));
        return id;
    }

    private static void listsExactly(String path, String tag, String[] visible, String... hidden) {
        var response = given().queryParam("name", tag).get(path).then().statusCode(200);
        response.body("data.id", hasItems(visible));
        for (String id : hidden) {
            response.body("data.id", not(hasItem(id)));
        }
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    void plainUser_seesOnlyReleasedCollections() {
        String[] visible = {open};
        String[] hidden = {defaulted, adminsOnly, otherAdminsOnly, draft, legacyPrivate};
        listsExactly("/api/sheet-collections", tag, visible, hidden);
        listsExactly("/api/sheets/" + sheetId + "/collections", tag, visible, hidden);
        for (String id : hidden) {
            given().get("/api/sheet-collections/" + id).then().statusCode(404);
            given().get("/api/sheet-collections/" + id + "/items").then().statusCode(404);
            given().get("/api/sheet-collections/" + id + "/toc").then().statusCode(404);
            given().get("/api/sheet-collections/" + id + "/export").then().statusCode(404);
        }
        given().get("/api/sheet-collections/" + open).then().statusCode(200);
        given().get("/api/sheet-collections/" + open + "/items").then().statusCode(200);
    }

    @Test
    @TestSecurity(
            user = "musician2",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = CONDUCTOR))
    void conductor_seesTheirEnsemblesUnreleasedCollections_notOtherOnes() {
        String[] visible = {open, defaulted, adminsOnly};
        listsExactly("/api/sheet-collections", tag, visible, otherAdminsOnly, draft, legacyPrivate);
        given().get("/api/sheet-collections/" + adminsOnly + "/items").then().statusCode(200);
        given().get("/api/sheet-collections/" + otherAdminsOnly).then().statusCode(404);
    }

    @Test
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    @OidcSecurity(claims = @Claim(key = "sub", value = CREATOR))
    void creator_seesTheirDraft() {
        listsExactly("/api/sheet-collections", tag, all());
        listsExactly("/api/sheets/" + sheetId + "/collections", tag, all());
        given().get("/api/sheet-collections/" + draft + "/items").then().statusCode(200);
    }

    @Test
    @TestSecurity(
            user = "librarian2",
            roles = {"music_librarian"})
    @OidcSecurity(claims = @Claim(key = "sub", value = "sub-librarian-b"))
    void otherLibrarian_neitherSeesNorChangesSomeoneElsesDraft() {
        String[] visible = {open, defaulted, adminsOnly, otherAdminsOnly, legacyPrivate};
        listsExactly("/api/sheet-collections", tag, visible, draft);
        listsExactly("/api/sheets/" + sheetId + "/collections", tag, visible, draft);
        given().get("/api/sheet-collections/" + draft).then().statusCode(404);
        given().contentType(ContentType.JSON)
                .body("{\"name\":\"taken over\"}")
                .put("/api/sheet-collections/" + draft)
                .then()
                .statusCode(404);
        given().contentType(ContentType.JSON)
                .body("{\"type\":\"TEXT\",\"title\":\"x\"}")
                .post("/api/sheet-collections/" + draft + "/items")
                .then()
                .statusCode(404);
        given().contentType(ContentType.JSON)
                .body("{\"resourceType\":\"COLLECTION\",\"resourceId\":\"" + draft + "\"}")
                .post("/api/shares")
                .then()
                .statusCode(404);
        given().delete("/api/sheet-collections/" + draft).then().statusCode(404);
        // A private collection without a recorded creator stays visible to librarians
        given().get("/api/sheet-collections/" + legacyPrivate).then().statusCode(200);
    }

    @Test
    @TestSecurity(
            user = "admin1",
            roles = {"admin"})
    @OidcSecurity(claims = @Claim(key = "sub", value = "sub-admin"))
    void admin_seesEveryCollection() {
        listsExactly("/api/sheet-collections", tag, all());
        given().get("/api/sheet-collections/" + draft).then().statusCode(200);
    }

    @Test
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    @OidcSecurity(claims = @Claim(key = "sub", value = CREATOR))
    void creatingACollection_recordsTheCreator() {
        String id = given().contentType(ContentType.JSON)
                .body("{\"name\":\"" + tag + " created\",\"visibility\":\"PRIVATE\"}")
                .post("/api/sheet-collections")
                .then()
                .statusCode(200)
                .extract()
                .path("id");
        String createdBy = QuarkusTransaction.requiringNew()
                .call(() -> collectionRepository.findById(UUID.fromString(id)).getCreatedBy());
        assertEquals(CREATOR, createdBy);
    }

    @Test
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    void newCollection_withoutVisibility_isNotReleased() {
        given().contentType(ContentType.JSON)
                .body("{\"name\":\"" + tag + " new\"}")
                .post("/api/sheet-collections")
                .then()
                .statusCode(200)
                .body("visibility", equalTo("ADMINS_ONLY"));
        given().get("/api/sheet-collections/" + defaulted).then().body("visibility", equalTo("ADMINS_ONLY"));
    }

    @Test
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    void releasing_needsAnEnsemble() {
        given().contentType(ContentType.JSON)
                .body("{\"name\":\"" + tag + " nowhere\",\"visibility\":\"WHOLE_ENSEMBLE\"}")
                .post("/api/sheet-collections")
                .then()
                .statusCode(400);
        given().contentType(ContentType.JSON)
                .body("{\"name\":\"" + tag + " nowhere\",\"visibility\":\"WHOLE_ENSEMBLE\"}")
                .put("/api/sheet-collections/" + adminsOnly)
                .then()
                .statusCode(400);
    }

    @Test
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    void update_withoutVisibility_keepsIt() {
        given().contentType(ContentType.JSON)
                .body("{\"name\":\"" + tag + " open renamed\",\"ensembleId\":\"" + ensemble + "\"}")
                .put("/api/sheet-collections/" + open)
                .then()
                .statusCode(204);
        given().get("/api/sheet-collections/" + open).then().body("visibility", equalTo("WHOLE_ENSEMBLE"));
    }

    @Test
    void deletingTheEnsemble_withdrawsTheRelease() {
        UUID doomed = createEnsemble("doomed");
        String released = createCollection("released", CollectionVisibility.WHOLE_ENSEMBLE, doomed, null);
        try {
            ensembleService.deleteEnsemble(doomed.toString());
            SheetCollection after = collectionService.load(released);
            assertEquals(CollectionVisibility.ADMINS_ONLY, after.getVisibility());
            assertEquals(null, after.getEnsembleId());
        } finally {
            collectionService.delete(released);
        }
    }

    @Test
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    void visibilityWindow_mustNotEndBeforeItStarts() {
        given().contentType(ContentType.JSON)
                .body("{\"name\":\"" + tag
                        + " window\",\"visibleFrom\":\"2026-12-20\",\"visibleUntil\":\"2026-12-01\"}")
                .post("/api/sheet-collections")
                .then()
                .statusCode(400);
        given().contentType(ContentType.JSON)
                .body("{\"name\":\"" + tag
                        + " window\",\"visibleFrom\":\"2026-12-01\",\"visibleUntil\":\"2026-12-01\"}")
                .post("/api/sheet-collections")
                .then()
                .statusCode(200)
                .body("visibleUntil", equalTo("2026-12-01"));
    }
}
