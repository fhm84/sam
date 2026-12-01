package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;

import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.ensembles.CreateEnsembleMembership;
import de.halbmann.sam.api.entity.instruments.CreateInstrument;
import de.halbmann.sam.api.entity.instruments.InstrumentTransposing;
import de.halbmann.sam.api.entity.members.Member;
import de.halbmann.sam.api.entity.persons.Person;
import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.documents.controller.DocumentStore;
import de.halbmann.sam.business.ensembles.controller.EnsembleMembershipService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.instruments.controller.InstrumentService;
import de.halbmann.sam.business.members.controller.MemberService;
import de.halbmann.sam.business.persons.controller.PersonService;
import de.halbmann.sam.business.sheets.boundary.FavoriteRepository;
import de.halbmann.sam.business.sheets.controller.InstrumentationService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * With released-only reading on (ADR-0021), a member reads a sheet only when a collection released
 * to their ensemble contains it, on every endpoint that returns sheets, parts or their files. Two
 * sheets with the same composer and the member's instrument: one released, one not.
 */
@QuarkusTest
@TestProfile(ReleasedOnlyReadTest.ReleasedOnly.class)
class ReleasedOnlyReadTest {

    public static class ReleasedOnly implements QuarkusTestProfile {
        @Override
        public Map<String, String> getConfigOverrides() {
            return Map.of("sam.access.released-only", "true");
        }
    }

    private static final String MEMBER = "sub-released-only-member";
    private static final String INSTRUMENT = "RELEASE_TEST_HORN";

    @Inject
    SheetService sheetService;

    @Inject
    InstrumentationService instrumentationService;

    @Inject
    InstrumentService instrumentService;

    @Inject
    SheetCollectionService collectionService;

    @Inject
    EnsembleService ensembleService;

    @Inject
    EnsembleMembershipService membershipService;

    @Inject
    MemberService memberService;

    @Inject
    PersonService personService;

    @Inject
    DocumentStore documentStore;

    @Inject
    AttachmentLinkService attachmentLinkService;

    @Inject
    FavoriteRepository favoriteRepository;

    private final String tag = "ReleasedOnly" + UUID.randomUUID().toString().substring(0, 8);
    private String ensembleId;
    private String memberId;
    private String collectionId;
    private String composerId;
    private String released;
    private String hidden;
    private String releasedPart;
    private String hiddenPart;
    private String releasedAttachment;
    private String hiddenAttachment;

    @BeforeEach
    void createData() throws Exception {
        if (instrumentService
                .findInstruments(new de.halbmann.sam.api.entity.instruments.InstrumentFilterRequest())
                .getData()
                .stream()
                .noneMatch(i -> INSTRUMENT.equals(i.getId()))) {
            CreateInstrument horn = new CreateInstrument();
            horn.setId(INSTRUMENT);
            horn.setName("Release Test Horn");
            horn.setTransposition(InstrumentTransposing.F);
            instrumentService.addInstrument(horn);
        }
        CreateEnsemble ensemble = new CreateEnsemble();
        ensemble.setName(tag);
        ensembleId = ensembleService.addEnsemble(ensemble).getId().toString();
        Member member = new Member();
        member.setName(tag + " member");
        memberId = memberService.addMember(member).getId().toString();
        memberService.linkUser(memberId, MEMBER);
        CreateEnsembleMembership seat = new CreateEnsembleMembership();
        seat.setMemberId(UUID.fromString(memberId));
        seat.setInstrumentId(INSTRUMENT);
        membershipService.addMember(ensembleId, seat);

        Person composer = new Person();
        composer.setName(tag + " composer");
        released = createSheet(tag + " released", composer);
        composerId = sheetService.getSheet(released).getComposer().getId().toString();
        Person sameComposer = new Person();
        sameComposer.setId(UUID.fromString(composerId));
        hidden = createSheet(tag + " hidden", sameComposer);
        releasedPart = addPart(released);
        hiddenPart = addPart(hidden);
        releasedAttachment = attach(releasedPart);
        hiddenAttachment = attach(hiddenPart);

        SheetCollection collection = new SheetCollection();
        collection.setName(tag + " released");
        collection.setEnsembleId(UUID.fromString(ensembleId));
        collection.setVisibility(CollectionVisibility.WHOLE_ENSEMBLE);
        collectionId = collectionService.add(collection).getId().toString();
        CreateCollectionItem item = new CreateCollectionItem();
        item.setType(CollectionItemType.SHEET);
        item.setSheetId(UUID.fromString(released));
        collectionService.addItem(collectionId, item);
    }

    @AfterEach
    void deleteData() {
        collectionService.delete(collectionId);
        sheetService.deleteSheet(released);
        sheetService.deleteSheet(hidden);
        memberService.deleteMember(memberId);
        ensembleService.deleteEnsemble(ensembleId);
    }

    private String createSheet(String title, Person composer) {
        CreateSheetMusic sheet = ObjectMother.createSheetMusicWithComposer(composer);
        sheet.setTitle(title);
        return sheetService.addSheet(sheet).getId().toString();
    }

    private String addPart(String sheetId) {
        CreateInstrumentation part = new CreateInstrumentation();
        part.setInstrumentId(INSTRUMENT);
        part.setPartLabel("1");
        part.setNotationType(de.halbmann.sam.api.entity.sheets.NotationType.STANDARD);
        part.setClef(de.halbmann.sam.api.entity.instruments.Clef.TREBLE);
        return instrumentationService.addInstrumentation(sheetId, part).getId().toString();
    }

    private String attach(String partId) throws Exception {
        String attachmentId = documentStore
                .save(
                        "part-" + UUID.randomUUID() + ".txt",
                        new ByteArrayInputStream(("part " + UUID.randomUUID()).getBytes(StandardCharsets.UTF_8)),
                        AttachmentType.PART)
                .attachment()
                .getId()
                .toString();
        attachmentLinkService.linkAttachmentToInstrumentation(attachmentId, partId);
        return attachmentId;
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_findsOnlyTheReleasedSheet_inListsSearchExploreAndCredits() {
        given().queryParam("titleStartsWith", tag)
                .queryParam("size", 50)
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("data.id", hasItem(released))
                .body("data.id", not(hasItem(hidden)))
                .body("totalCount", equalTo(1));
        given().queryParam("query", tag)
                .queryParam("size", 50)
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("data.id", hasItem(released))
                .body("data.id", not(hasItem(hidden)));
        given().get("/api/sheets/explore").then().statusCode(200).body("recentlyAdded.id", not(hasItem(hidden)));
        given().get("/api/me/parts?size=100")
                .then()
                .statusCode(200)
                .body("data.id", hasItem(released))
                .body("data.id", not(hasItem(hidden)));
        given().get("/api/persons/" + composerId + "/credits")
                .then()
                .statusCode(200)
                .body("sheetId", hasItem(released))
                .body("sheetId", not(hasItem(hidden)));
        // Only released sheets come up as the surprise pick: this member has exactly one
        for (int i = 0; i < 5; i++) {
            given().get("/api/sheets/explore/surprise").then().statusCode(200).body("id", equalTo(released));
        }
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_getsNotFound_forTheHiddenSheet_itsPartsAndFiles() {
        given().get("/api/sheets/" + released).then().statusCode(200);
        given().get("/api/sheets/" + released + "/instrumentations").then().statusCode(200);
        for (String path : new String[] {
            "",
            "/instrumentations",
            "/instrumentations/" + hiddenPart,
            "/instrumentations/" + hiddenPart + "/documents",
            "/instrumentations/" + hiddenPart + "/documents/" + hiddenAttachment,
            "/documents",
            "/collections",
            "/export",
            "/coverage?ensembleId=" + ensembleId
        }) {
            given().get("/api/sheets/" + hidden + path).then().statusCode(404);
        }
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_favouritesOnlyReleasedSheets() {
        given().contentType(ContentType.JSON)
                .post("/api/sheets/" + released + "/favorite")
                .then()
                .statusCode(204);
        given().contentType(ContentType.JSON)
                .post("/api/sheets/" + hidden + "/favorite")
                .then()
                .statusCode(404);
        // A favourite from while the sheet was released doesn't list it once it is withdrawn
        QuarkusTransaction.requiringNew().run(() -> favoriteRepository.add(MEMBER, UUID.fromString(hidden)));
        try {
            given().queryParam("titleStartsWith", tag)
                    .queryParam("favorite", true)
                    .get("/api/sheets")
                    .then()
                    .statusCode(200)
                    .body("data.id", contains(released));
            // My data names only the readable one and counts the other
            given().get("/api/me/member")
                    .then()
                    .statusCode(200)
                    .body("favorites.sheetId", contains(released))
                    .body("hiddenFavorites", equalTo(1));
        } finally {
            QuarkusTransaction.requiringNew().run(() -> favoriteRepository.deleteAllOf(List.of(MEMBER)));
        }
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_cantReachAHiddenPart_throughTheReleasedSheetsPath() {
        String viaReleased = "/api/sheets/" + released + "/instrumentations/" + hiddenPart;
        given().get(viaReleased).then().statusCode(404);
        given().get(viaReleased + "/documents").then().statusCode(404);
        given().get(viaReleased + "/documents/" + hiddenAttachment).then().statusCode(404);
        given().get("/api/sheets/" + released + "/instrumentations/" + releasedPart + "/documents/"
                        + releasedAttachment)
                .then()
                .statusCode(200);
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_getsNotFound_forAHiddenFile_byItsIdAlone() throws Exception {
        given().get("/api/documents/" + hiddenAttachment).then().statusCode(404);
        given().get("/api/documents/" + releasedAttachment).then().statusCode(200);
        // An attachment linked to nothing: only for whole-archive readers
        String orphan = documentStore
                .save(
                        "orphan-" + UUID.randomUUID() + ".txt",
                        new ByteArrayInputStream(("orphan " + UUID.randomUUID()).getBytes(StandardCharsets.UTF_8)),
                        AttachmentType.OTHER)
                .attachment()
                .getId()
                .toString();
        try {
            given().get("/api/documents/" + orphan).then().statusCode(404);
            given().contentType(ContentType.JSON)
                    .body("{\"ids\":[\"" + orphan + "\"]}")
                    .post("/api/documents/batch")
                    .then()
                    .statusCode(204);
        } finally {
            attachmentLinkService.deleteAttachment(orphan);
        }
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_batchDownload_leavesTheHiddenSheetsFilesOut() {
        given().contentType(ContentType.JSON)
                .body("{\"ids\":[\"" + hiddenAttachment + "\"]}")
                .post("/api/documents/batch")
                .then()
                .statusCode(204);
        given().contentType(ContentType.JSON)
                .body("{\"ids\":[\"" + releasedAttachment + "\",\"" + hiddenAttachment + "\"]}")
                .post("/api/documents/batch")
                .then()
                .statusCode(200);
    }

    @Test
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    void librarian_readsBoth_butAPartOnlyThroughItsOwnSheet() {
        given().get("/api/sheets/" + hidden).then().statusCode(200);
        given().queryParam("titleStartsWith", tag)
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("totalCount", equalTo(2));
        given().get("/api/sheets/" + released + "/instrumentations/" + hiddenPart)
                .then()
                .statusCode(404);
        given().get("/api/sheets/" + hidden + "/instrumentations/" + hiddenPart)
                .then()
                .statusCode(200);
    }

    /** A member of another ensemble, for the member list tests; deleted again by the caller. */
    private String[] otherEnsembleWithMember() {
        CreateEnsemble other = new CreateEnsemble();
        other.setName(tag + " other");
        String otherEnsemble = ensembleService.addEnsemble(other).getId().toString();
        Member stranger = new Member();
        stranger.setName(tag + " stranger");
        String strangerId = memberService.addMember(stranger).getId().toString();
        CreateEnsembleMembership seat = new CreateEnsembleMembership();
        seat.setMemberId(UUID.fromString(strangerId));
        membershipService.addMember(otherEnsemble, seat);
        return new String[] {otherEnsemble, strangerId};
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_seesOnlyTheMembersOfTheirOwnEnsembles() {
        String[] other = otherEnsembleWithMember();
        try {
            given().queryParam("size", 200)
                    .get("/api/members")
                    .then()
                    .statusCode(200)
                    .body("data.id", hasItem(memberId))
                    .body("data.id", not(hasItem(other[1])));
            // The name search is native SQL: same rule
            given().queryParam("name", tag)
                    .get("/api/members")
                    .then()
                    .statusCode(200)
                    .body("data.id", hasItem(memberId))
                    .body("data.id", not(hasItem(other[1])));
            given().get("/api/members/" + memberId).then().statusCode(200);
            given().get("/api/members/" + other[1]).then().statusCode(404);
            given().get("/api/ensembles/" + ensembleId + "/members").then().statusCode(200);
            given().get("/api/ensembles/" + other[0] + "/members").then().statusCode(404);
        } finally {
            memberService.deleteMember(other[1]);
            ensembleService.deleteEnsemble(other[0]);
        }
    }

    @Test
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    void librarian_seesEveryMember() {
        String[] other = otherEnsembleWithMember();
        try {
            given().queryParam("name", tag)
                    .get("/api/members")
                    .then()
                    .statusCode(200)
                    .body("data.id", hasItem(memberId))
                    .body("data.id", hasItem(other[1]));
            given().get("/api/members/" + other[1]).then().statusCode(200);
            given().get("/api/ensembles/" + other[0] + "/members").then().statusCode(200);
        } finally {
            memberService.deleteMember(other[1]);
            ensembleService.deleteEnsemble(other[0]);
        }
    }
}
