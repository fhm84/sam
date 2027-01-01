package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;

import de.halbmann.sam.api.entity.collections.CollectionVisibility;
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
import de.halbmann.sam.security.ConductorRoleAugmentor;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Conductors write their ensembles' collections (ADR-0021): an active {@code CONDUCTOR} seat gives
 * the role {@code conductor} ({@link ConductorRoleAugmentor}), and the services limit it to
 * collections of ensembles they conduct, their own drafts, share links to those collections and the
 * coverage of their ensembles. Everything else answers 403 (404 where they can't see it at all).
 */
@QuarkusTest
class ConductorAccessTest {

    private static final String CONDUCTOR = "sub-conductor-access";
    private static final String EX_CONDUCTOR = "sub-conductor-access-ended";

    @Inject
    SheetCollectionService collectionService;

    @Inject
    SheetCollectionRepository collectionRepository;

    @Inject
    EnsembleService ensembleService;

    @Inject
    EnsembleMembershipService membershipService;

    @Inject
    MemberService memberService;

    @Inject
    SheetService sheetService;

    private final String tag = "Conductor " + UUID.randomUUID();
    private String own;
    private String other;
    private String conductorId;
    private String exConductorId;
    private String ownCollection;
    private String otherReleased;
    private String otherNotReleased;
    private String sheetId;

    @BeforeEach
    void createData() {
        own = createEnsemble("own");
        other = createEnsemble("other");
        conductorId = conductor(CONDUCTOR, own, null);
        exConductorId = conductor(EX_CONDUCTOR, own, LocalDate.now().minusDays(1));
        ownCollection = createCollection("own", own, CollectionVisibility.ADMINS_ONLY);
        otherReleased = createCollection("other released", other, CollectionVisibility.WHOLE_ENSEMBLE);
        otherNotReleased = createCollection("other not released", other, CollectionVisibility.ADMINS_ONLY);
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(tag);
        sheetId = sheetService.addSheet(sheet).getId().toString();
    }

    @AfterEach
    void deleteData() {
        QuarkusTransaction.requiringNew()
                .run(() -> collectionRepository.list("name like ?1", tag + "%").stream()
                        .map(c -> c.getId().toString())
                        .toList()
                        .forEach(collectionService::delete));
        sheetService.deleteSheet(sheetId);
        memberService.deleteMember(conductorId);
        memberService.deleteMember(exConductorId);
        ensembleService.deleteEnsemble(own);
        ensembleService.deleteEnsemble(other);
    }

    private String createEnsemble(String name) {
        CreateEnsemble ensemble = new CreateEnsemble();
        ensemble.setName(tag + " " + name);
        return ensembleService.addEnsemble(ensemble).getId().toString();
    }

    private String conductor(String sub, String ensemble, LocalDate until) {
        Member member = new Member();
        member.setName(tag + " " + sub);
        String id = memberService.addMember(member).getId().toString();
        memberService.linkUser(id, sub);
        CreateEnsembleMembership seat = new CreateEnsembleMembership();
        seat.setMemberId(UUID.fromString(id));
        seat.setRole(EnsembleRole.CONDUCTOR);
        seat.setActiveUntil(until);
        membershipService.addMember(ensemble, seat);
        return id;
    }

    private String createCollection(String name, String ensemble, CollectionVisibility visibility) {
        SheetCollection collection = new SheetCollection();
        collection.setName(tag + " " + name);
        collection.setEnsembleId(UUID.fromString(ensemble));
        collection.setVisibility(visibility);
        return collectionService.add(collection).getId().toString();
    }

    private static String json(String name, String ensemble, String visibility) {
        return "{\"name\":\"" + name + "\""
                + (ensemble == null ? "" : ",\"ensembleId\":\"" + ensemble + "\"")
                + (visibility == null ? "" : ",\"visibility\":\"" + visibility + "\"")
                + "}";
    }

    @Test
    @TestSecurity(
            user = "conductor1",
            roles = {},
            augmentors = ConductorRoleAugmentor.class)
    @OidcSecurity(claims = @Claim(key = "sub", value = CONDUCTOR))
    void conductor_createsCollectionsOfTheirEnsemble_andDrafts_notOfOthers() {
        given().contentType(ContentType.JSON)
                .body(json(tag + " new", own, null))
                .post("/api/sheet-collections")
                .then()
                .statusCode(200);
        given().contentType(ContentType.JSON)
                .body(json(tag + " draft", null, "PRIVATE"))
                .post("/api/sheet-collections")
                .then()
                .statusCode(200);
        given().contentType(ContentType.JSON)
                .body(json(tag + " foreign", other, null))
                .post("/api/sheet-collections")
                .then()
                .statusCode(403);
        given().contentType(ContentType.JSON)
                .body(json(tag + " nowhere", null, null))
                .post("/api/sheet-collections")
                .then()
                .statusCode(403);
    }

    @Test
    @TestSecurity(
            user = "conductor1",
            roles = {},
            augmentors = ConductorRoleAugmentor.class)
    @OidcSecurity(claims = @Claim(key = "sub", value = CONDUCTOR))
    void conductor_changesAndReleasesTheirEnsemblesCollections_only() {
        // Release their own: allowed
        given().contentType(ContentType.JSON)
                .body(json(tag + " own", own, "WHOLE_ENSEMBLE"))
                .put("/api/sheet-collections/" + ownCollection)
                .then()
                .statusCode(204);
        given().contentType(ContentType.JSON)
                .body("{\"type\":\"SHEET\",\"sheetId\":\"" + sheetId + "\"}")
                .post("/api/sheet-collections/" + ownCollection + "/items")
                .then()
                .statusCode(204);
        given().contentType(ContentType.JSON)
                .body("{\"sheetIds\":[\"" + sheetId + "\"]}")
                .post("/api/sheet-collections/" + ownCollection + "/items/bulk")
                .then()
                .statusCode(200);
        // Move it to another ensemble: no
        given().contentType(ContentType.JSON)
                .body(json(tag + " own", other, "ADMINS_ONLY"))
                .put("/api/sheet-collections/" + ownCollection)
                .then()
                .statusCode(403);
        // Another ensemble's released collection: visible, not writable
        given().get("/api/sheet-collections/" + otherReleased).then().statusCode(200);
        given().contentType(ContentType.JSON)
                .body(json(tag + " taken", other, "WHOLE_ENSEMBLE"))
                .put("/api/sheet-collections/" + otherReleased)
                .then()
                .statusCode(403);
        given().contentType(ContentType.JSON)
                .body("{\"type\":\"SHEET\",\"sheetId\":\"" + sheetId + "\"}")
                .post("/api/sheet-collections/" + otherReleased + "/items")
                .then()
                .statusCode(403);
        given().contentType(ContentType.JSON)
                .body("{\"sheetIds\":[\"" + sheetId + "\"]}")
                .post("/api/sheet-collections/" + otherReleased + "/items/bulk")
                .then()
                .statusCode(403);
        given().contentType(ContentType.JSON)
                .post("/api/sheet-collections/" + ownCollection + "/archive")
                .then()
                .statusCode(204);
        given().contentType(ContentType.JSON)
                .post("/api/sheet-collections/" + otherReleased + "/archive")
                .then()
                .statusCode(403);
        given().contentType(ContentType.JSON)
                .body("{\"name\":\"Copied\"}")
                .post("/api/sheet-collections/" + otherReleased + "/copy")
                .then()
                .statusCode(403);
        given().delete("/api/sheet-collections/" + otherReleased).then().statusCode(403);
        // Another ensemble's unreleased collection: not even visible
        given().get("/api/sheet-collections/" + otherNotReleased).then().statusCode(404);
        given().delete("/api/sheet-collections/" + otherNotReleased).then().statusCode(404);
    }

    @Test
    @TestSecurity(
            user = "conductor1",
            roles = {},
            augmentors = ConductorRoleAugmentor.class)
    @OidcSecurity(claims = @Claim(key = "sub", value = CONDUCTOR))
    void conductor_sharesOnlyTheirEnsemblesCollections() {
        given().contentType(ContentType.JSON)
                .body("{\"resourceType\":\"COLLECTION\",\"resourceId\":\"" + ownCollection + "\"}")
                .post("/api/shares")
                .then()
                .statusCode(200);
        given().contentType(ContentType.JSON)
                .body("{\"resourceType\":\"COLLECTION\",\"resourceId\":\"" + otherReleased + "\"}")
                .post("/api/shares")
                .then()
                .statusCode(403);
        given().contentType(ContentType.JSON)
                .body("{\"resourceType\":\"SHEET\",\"resourceId\":\"" + sheetId + "\"}")
                .post("/api/shares")
                .then()
                .statusCode(403);
        // The share dialog's instrument choice (a 400 for conductors once: PR #388 review)
        given().get("/api/sheet-collections/" + ownCollection + "/instruments")
                .then()
                .statusCode(200);
    }

    @Test
    @TestSecurity(
            user = "conductor1",
            roles = {},
            augmentors = ConductorRoleAugmentor.class)
    @OidcSecurity(claims = @Claim(key = "sub", value = CONDUCTOR))
    void conductor_recomputesTheirEnsemblesCoverage_only() {
        given().contentType(ContentType.JSON)
                .post("/api/ensembles/" + own + "/coverage/compute")
                .then()
                .statusCode(200);
        given().contentType(ContentType.JSON)
                .post("/api/ensembles/" + other + "/coverage/compute")
                .then()
                .statusCode(403);
    }

    @Test
    @TestSecurity(
            user = "conductor2",
            roles = {},
            augmentors = ConductorRoleAugmentor.class)
    @OidcSecurity(claims = @Claim(key = "sub", value = EX_CONDUCTOR))
    void conductorWhoseSeatEnded_writesNothing() {
        given().contentType(ContentType.JSON)
                .body(json(tag + " late", own, null))
                .post("/api/sheet-collections")
                .then()
                .statusCode(403);
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {},
            augmentors = ConductorRoleAugmentor.class)
    @OidcSecurity(claims = @Claim(key = "sub", value = "sub-conductor-access-nobody"))
    void plainMember_writesNothing() {
        given().contentType(ContentType.JSON)
                .body(json(tag + " nope", own, null))
                .post("/api/sheet-collections")
                .then()
                .statusCode(403);
    }
}
