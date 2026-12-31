package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasItem;
import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.ensembles.CreateEnsembleMembership;
import de.halbmann.sam.api.entity.ensembles.EnsembleRole;
import de.halbmann.sam.api.entity.instruments.Clef;
import de.halbmann.sam.api.entity.members.Member;
import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.api.entity.sheets.NotationType;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.documents.controller.DocumentStore;
import de.halbmann.sam.business.ensembles.controller.EnsembleMembershipService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.members.controller.MemberService;
import de.halbmann.sam.business.sheets.controller.InstrumentationService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.sam.security.ConductorRoleAugmentor;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import io.restassured.http.ContentType;
import io.restassured.path.json.JsonPath;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * With released-only reading on, as in production: does everyone still find what they need? Each
 * test walks the way the UI does, from the start page to the file, and takes the next step's ID from
 * the answer before. What stays hidden on which endpoint is checked in detail by {@link
 * ReleasedOnlyReadTest} and {@link SubstitutePartsTest}.
 *
 * <p>One ensemble with a released concert, and a sooner one that isn't released yet, each with a
 * piece of its own for trumpet and tuba.
 */
@QuarkusTest
@TestProfile(ReleasedOnlyReadTest.ReleasedOnly.class)
class ReleasedOnlyWalkthroughTest {

    private static final String MEMBER = "sub-walkthrough-member";
    private static final String SUBSTITUTE = "sub-walkthrough-substitute";
    private static final String CONDUCTOR = "sub-walkthrough-conductor";
    private static final String TRUMPET = "WALKTHROUGH_TRUMPET";
    private static final String TUBA = "WALKTHROUGH_TUBA";

    @Inject
    TestInstruments testInstruments;

    @Inject
    SheetService sheetService;

    @Inject
    InstrumentationService instrumentationService;

    @Inject
    SheetCollectionService collectionService;

    @Inject
    EnsembleService ensembleService;

    @Inject
    EnsembleMembershipService membershipService;

    @Inject
    MemberService memberService;

    @Inject
    DocumentStore documentStore;

    @Inject
    AttachmentLinkService attachmentLinkService;

    private final String tag = "Walkthrough" + UUID.randomUUID().toString().substring(0, 8);
    private final List<String> memberIds = new ArrayList<>();
    private String ensembleId;
    private String releasedSheet;
    private String plannedSheet;
    private String releasedConcert;
    private String plannedConcert;
    private String tubaFile;

    @BeforeEach
    void createData() throws Exception {
        testInstruments.ensure(TRUMPET, "Walkthrough Trumpet");
        testInstruments.ensure(TUBA, "Walkthrough Tuba");
        CreateEnsemble ensemble = new CreateEnsemble();
        ensemble.setName(tag);
        ensembleId = ensembleService.addEnsemble(ensemble).getId().toString();
        seat(MEMBER, EnsembleRole.MEMBER, TRUMPET);
        seat(SUBSTITUTE, EnsembleRole.SUBSTITUTE, TRUMPET);
        seat(CONDUCTOR, EnsembleRole.CONDUCTOR, null);

        releasedSheet = sheet(tag + " released");
        part(releasedSheet, TRUMPET);
        tubaFile = part(releasedSheet, TUBA);
        plannedSheet = sheet(tag + " planned");
        part(plannedSheet, TRUMPET);
        releasedConcert = concert("released", CollectionVisibility.WHOLE_ENSEMBLE, 10, releasedSheet);
        plannedConcert = concert("planned", CollectionVisibility.ADMINS_ONLY, 5, plannedSheet);
    }

    @AfterEach
    void deleteData() {
        collectionService.delete(releasedConcert);
        collectionService.delete(plannedConcert);
        sheetService.deleteSheet(releasedSheet);
        sheetService.deleteSheet(plannedSheet);
        memberIds.forEach(memberService::deleteMember);
        ensembleService.deleteEnsemble(ensembleId);
    }

    private void seat(String userId, EnsembleRole role, String instrumentId) {
        Member member = new Member();
        member.setName(tag + " " + role);
        String memberId = memberService.addMember(member).getId().toString();
        memberIds.add(memberId);
        memberService.linkUser(memberId, userId);
        CreateEnsembleMembership seat = new CreateEnsembleMembership();
        seat.setMemberId(UUID.fromString(memberId));
        seat.setInstrumentId(instrumentId);
        seat.setRole(role);
        membershipService.addMember(ensembleId, seat);
    }

    private String sheet(String title) {
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(title);
        return sheetService.addSheet(sheet).getId().toString();
    }

    /** Adds a part with a file; returns the file's ID. */
    private String part(String sheetId, String instrumentId) throws Exception {
        CreateInstrumentation part = new CreateInstrumentation();
        part.setInstrumentId(instrumentId);
        part.setNotationType(NotationType.STANDARD);
        part.setClef(Clef.TREBLE);
        String partId =
                instrumentationService.addInstrumentation(sheetId, part).getId().toString();
        String fileId = documentStore
                .save(
                        instrumentId + ".txt",
                        new ByteArrayInputStream(
                                (instrumentId + " " + UUID.randomUUID()).getBytes(StandardCharsets.UTF_8)),
                        AttachmentType.PART)
                .attachment()
                .getId()
                .toString();
        attachmentLinkService.linkAttachmentToInstrumentation(fileId, partId);
        return fileId;
    }

    private String concert(String name, CollectionVisibility visibility, int inDays, String sheetId) {
        SheetCollection concert = new SheetCollection();
        concert.setName(tag + " " + name);
        concert.setType(CollectionType.SETLIST);
        concert.setEnsembleId(UUID.fromString(ensembleId));
        concert.setVisibility(visibility);
        concert.setDate(LocalDate.now().plusDays(inDays));
        String id = collectionService.add(concert).getId().toString();
        CreateCollectionItem item = new CreateCollectionItem();
        item.setType(CollectionItemType.SHEET);
        item.setSheetId(UUID.fromString(sheetId));
        collectionService.addItem(id, item);
        return id;
    }

    // ── The steps, as the UI takes them ───────────────────────────────────

    private static JsonPath read(String path) {
        return given().get(path).then().statusCode(200).extract().jsonPath();
    }

    private static void assertHidden(String path) {
        assertEquals(404, given().get(path).statusCode(), path);
    }

    /**
     * Start page → next concert → its programme → own part → the file, then everything at once. For
     * whoever plays the trumpet, as a member or as a substitute.
     *
     * @return the piece the way led to
     */
    private String findOwnPartForTheNextConcert() {
        given().get("/api/me/access")
                .then()
                .statusCode(200)
                .body("wholeArchive", equalTo(false))
                .body("activeSeat", equalTo(true))
                .body("ownInstrumentIds", contains(TRUMPET));

        String concert = read("/api/me/collections/next-concert").getString("collection.id");
        assertEquals(releasedConcert, concert, "the sooner concert isn't released yet");
        assertEquals(List.of(concert), read("/api/me/collections").getList("collection.id"));

        JsonPath programme = read("/api/sheet-collections/" + concert + "/items");
        assertEquals(1, programme.getList("data").size());
        String ownFile = programme.getString("data[0].myInstrumentations[0].attachments[0].id");
        given().get("/api/documents/" + ownFile).then().statusCode(200);
        given().get("/api/sheet-collections/" + concert + "/my-parts")
                .then()
                .statusCode(200)
                .contentType("application/zip");

        String sheet = programme.getString("data[0].sheetId");
        assertEquals(
                List.of(sheet), read("/api/me/parts?size=100").getList("data.id"), "My Parts has the same piece only");
        return sheet;
    }

    // ── Who walks it ──────────────────────────────────────────────────────

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_findsTheirPart_andTheOthersOfThePiece() {
        String sheet = findOwnPartForTheNextConcert();

        given().get("/api/sheets/" + sheet)
                .then()
                .statusCode(200)
                .body("instrumentations.instrument.id", containsInAnyOrder(TRUMPET, TUBA));
        given().get("/api/documents/" + tubaFile).then().statusCode(200);

        assertHidden("/api/sheets/" + plannedSheet);
        assertHidden("/api/sheet-collections/" + plannedConcert);
    }

    @Test
    @TestSecurity(
            user = "substitute1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = SUBSTITUTE))
    void substitute_findsTheirPart_andNoOther() {
        String sheet = findOwnPartForTheNextConcert();

        given().get("/api/sheets/" + sheet)
                .then()
                .statusCode(200)
                .body("instrumentations.instrument.id", contains(TRUMPET));

        assertHidden("/api/documents/" + tubaFile);
        assertHidden("/api/sheets/" + plannedSheet);
        assertHidden("/api/sheet-collections/" + plannedConcert);
    }

    @Test
    @TestSecurity(
            user = "conductor1",
            roles = {},
            augmentors = ConductorRoleAugmentor.class)
    @OidcSecurity(claims = @Claim(key = "sub", value = CONDUCTOR))
    void conductor_findsThePlannedConcert_andReleasesIt() {
        given().get("/api/me/access")
                .then()
                .statusCode(200)
                .body("wholeArchive", equalTo(true))
                .body("conductorOf", contains(ensembleId));

        JsonPath next = read("/api/me/collections/next-concert");
        assertEquals(plannedConcert, next.getString("collection.id"));
        String concert = "/api/sheet-collections/" + plannedConcert;
        String sheet = read(concert + "/items").getString("data[0].sheetId");
        JsonPath piece = read("/api/sheets/" + sheet);
        given().get("/api/documents/" + piece.getString("instrumentations[0].attachments[0].id"))
                .then()
                .statusCode(200);
        // Looks for more pieces in the whole archive
        given().queryParam("titleStartsWith", tag)
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("data.id", containsInAnyOrder(releasedSheet, plannedSheet));

        Map<String, Object> released = read(concert).getMap("$");
        released.put("visibility", CollectionVisibility.WHOLE_ENSEMBLE.name());
        given().contentType(ContentType.JSON).body(released).put(concert).then().statusCode(204);
        given().get("/api/me/collections").then().statusCode(200).body("collection.id", hasItem(plannedConcert));
    }

    @Test
    @TestSecurity(
            user = "visitor1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = "sub-walkthrough-no-seat"))
    void loginWithoutSeat_findsNothing_butGetsAnswers() {
        given().get("/api/me/access")
                .then()
                .statusCode(200)
                .body("wholeArchive", equalTo(false))
                .body("activeSeat", equalTo(false));
        given().get("/api/me/collections/next-concert").then().statusCode(204);
        given().get("/api/me/collections").then().statusCode(200).body("$", empty());
        given().get("/api/me/parts").then().statusCode(200).body("data", empty());
        given().get("/api/sheets").then().statusCode(200).body("data", empty());
        assertHidden("/api/sheets/" + releasedSheet);
        assertHidden("/api/sheet-collections/" + releasedConcert);
    }

    @Test
    @TestSecurity(
            user = "admin1",
            roles = {"admin"})
    void admin_seesThatReadingIsRestricted() {
        given().get("/api/admin/access").then().statusCode(200).body("releasedOnly", equalTo(true));
    }
}
