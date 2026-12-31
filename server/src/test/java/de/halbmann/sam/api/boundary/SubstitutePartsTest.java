package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.ensembles.CreateEnsembleMembership;
import de.halbmann.sam.api.entity.ensembles.CreateEnsembleVoice;
import de.halbmann.sam.api.entity.ensembles.EnsembleRole;
import de.halbmann.sam.api.entity.members.Member;
import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.api.entity.sheets.PhysicalCondition;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.documents.controller.DocumentStore;
import de.halbmann.sam.business.ensembles.controller.EnsembleMembershipService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.ensembles.controller.EnsembleVoiceService;
import de.halbmann.sam.business.members.controller.MemberService;
import de.halbmann.sam.business.sheets.controller.InstrumentationService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Substitutes and guests with a login (only {@code SUBSTITUTE} / {@code GUEST} seats) read the
 * released sheets' parts for their own instruments, and the sheets' documents except the full
 * score (ADR-0021, task 15), on every endpoint that returns parts or files. A regular member of the
 * same ensemble still reads every part.
 */
@QuarkusTest
@TestProfile(ReleasedOnlyReadTest.ReleasedOnly.class)
class SubstitutePartsTest {

    private static final String SUBSTITUTE = "sub-substitute-parts-substitute";
    private static final String MEMBER = "sub-substitute-parts-member";
    private static final String TRUMPET = "SUBSTITUTE_TEST_TRUMPET";
    private static final String TUBA = "SUBSTITUTE_TEST_TUBA";

    @Inject
    SheetService sheetService;

    @Inject
    InstrumentationService instrumentationService;

    @Inject
    TestInstruments testInstruments;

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

    @Inject
    EnsembleVoiceService voiceService;

    private final String tag = "SubstituteParts" + UUID.randomUUID().toString().substring(0, 8);
    private final List<String> memberIds = new ArrayList<>();
    private final List<String> extraEnsembles = new ArrayList<>();
    private String ensembleId;
    private String collectionId;
    private String sheetId;
    private String trumpetPart;
    private String tubaPart;
    private String trumpetFile;
    private String tubaFile;
    private String score;
    private String recording;
    private String untyped;
    private String partScore;
    private String tubaOnlySheet;
    private String substituteMemberId;

    @BeforeEach
    void createData() throws Exception {
        instrument(TRUMPET, "Substitute Test Trumpet");
        instrument(TUBA, "Substitute Test Tuba");
        CreateEnsemble ensemble = new CreateEnsemble();
        ensemble.setName(tag);
        ensembleId = ensembleService.addEnsemble(ensemble).getId().toString();
        substituteMemberId = seat(SUBSTITUTE, TRUMPET, EnsembleRole.SUBSTITUTE);
        seat(MEMBER, TUBA, EnsembleRole.MEMBER);

        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(tag);
        sheetId = sheetService.addSheet(sheet).getId().toString();
        trumpetPart = part(TRUMPET);
        tubaPart = part(TUBA);
        trumpetFile = file("trumpet-part.txt", AttachmentType.PART);
        attachmentLinkService.linkAttachmentToInstrumentation(trumpetFile, trumpetPart);
        tubaFile = file("tuba-part.txt", AttachmentType.PART);
        attachmentLinkService.linkAttachmentToInstrumentation(tubaFile, tubaPart);
        score = file("full-score.txt", AttachmentType.FULL_SCORE);
        attachmentLinkService.linkAttachmentToSheet(score, sheetId);
        recording = file("recording.txt", AttachmentType.AUDIO);
        attachmentLinkService.linkAttachmentToSheet(recording, sheetId);
        // Not on the allow-list: an untyped upload may be a score or a combined part PDF
        untyped = file("untyped.txt", AttachmentType.UNSPECIFIED);
        attachmentLinkService.linkAttachmentToSheet(untyped, sheetId);
        // A full score filed under the substitute's own part still shows every other part
        partScore = file("part-score.txt", AttachmentType.FULL_SCORE);
        attachmentLinkService.linkAttachmentToInstrumentation(partScore, trumpetPart);

        CreateSheetMusic tubaOnly = ObjectMother.createSimpleSheetMusic();
        tubaOnly.setTitle(tag + " tuba only");
        tubaOnlySheet = sheetService.addSheet(tubaOnly).getId().toString();
        CreateInstrumentation tubaOnlyPart = new CreateInstrumentation();
        tubaOnlyPart.setInstrumentId(TUBA);
        tubaOnlyPart.setNotationType(de.halbmann.sam.api.entity.sheets.NotationType.STANDARD);
        tubaOnlyPart.setClef(de.halbmann.sam.api.entity.instruments.Clef.TREBLE);
        tubaOnlyPart.setPhysicalCondition(PhysicalCondition.LOST);
        instrumentationService.addInstrumentation(tubaOnlySheet, tubaOnlyPart);

        SheetCollection collection = new SheetCollection();
        collection.setName(tag);
        collection.setEnsembleId(UUID.fromString(ensembleId));
        collection.setVisibility(CollectionVisibility.WHOLE_ENSEMBLE);
        collectionId = collectionService.add(collection).getId().toString();
        CreateCollectionItem item = new CreateCollectionItem();
        item.setType(CollectionItemType.SHEET);
        item.setSheetId(UUID.fromString(sheetId));
        collectionService.addItem(collectionId, item);
        CreateCollectionItem tubaOnlyItem = new CreateCollectionItem();
        tubaOnlyItem.setType(CollectionItemType.SHEET);
        tubaOnlyItem.setSheetId(UUID.fromString(tubaOnlySheet));
        collectionService.addItem(collectionId, tubaOnlyItem);
    }

    @AfterEach
    void deleteData() {
        collectionService.delete(collectionId);
        sheetService.deleteSheet(sheetId);
        sheetService.deleteSheet(tubaOnlySheet);
        memberIds.forEach(memberService::deleteMember);
        ensembleService.deleteEnsemble(ensembleId);
        extraEnsembles.forEach(ensembleService::deleteEnsemble);
    }

    private void instrument(String id, String name) {
        testInstruments.ensure(id, name);
    }

    private String seat(String userId, String instrumentId, EnsembleRole role) {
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
        return memberId;
    }

    private String part(String instrumentId) {
        CreateInstrumentation part = new CreateInstrumentation();
        part.setInstrumentId(instrumentId);
        part.setNotationType(de.halbmann.sam.api.entity.sheets.NotationType.STANDARD);
        part.setClef(de.halbmann.sam.api.entity.instruments.Clef.TREBLE);
        part.setPhysicalLocation("Cabinet " + instrumentId);
        return instrumentationService.addInstrumentation(sheetId, part).getId().toString();
    }

    private String file(String name, AttachmentType type) throws Exception {
        byte[] content = (name + " " + UUID.randomUUID()).getBytes(StandardCharsets.UTF_8);
        return documentStore
                .save(name, new ByteArrayInputStream(content), type)
                .attachment()
                .getId()
                .toString();
    }

    private static void assertHoldsExactly(List<String> entries, String... names) {
        assertEquals(names.length, entries.size(), entries.toString());
        for (String name : names) {
            assertTrue(entries.stream().anyMatch(e -> e.contains(name)), name + " missing in " + entries);
        }
    }

    private static List<String> zipEntries(byte[] zip) throws Exception {
        List<String> names = new ArrayList<>();
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (ZipEntry entry = in.getNextEntry(); entry != null; entry = in.getNextEntry()) {
                names.add(entry.getName());
            }
        }
        return names;
    }

    @Test
    @TestSecurity(
            user = "substitute1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = SUBSTITUTE))
    void substitute_seesOwnPartsAndNoScore_inTheSheetAndItsLists() {
        given().get("/api/sheets/" + sheetId)
                .then()
                .statusCode(200)
                .body("instrumentations.id", contains(trumpetPart))
                .body("instrumentations[0].attachments.id", contains(trumpetFile))
                .body("attachments.id", contains(recording));
        given().get("/api/sheets/" + sheetId + "/instrumentations/" + trumpetPart + "/documents")
                .then()
                .statusCode(200)
                .body("data.id", contains(trumpetFile));
        given().get("/api/sheets/" + sheetId + "/instrumentations")
                .then()
                .statusCode(200)
                .body("id", contains(trumpetPart))
                .body("[0].attachments.id", contains(trumpetFile));
        given().get("/api/sheets/" + sheetId + "/instrumentations/" + trumpetPart)
                .then()
                .statusCode(200)
                .body("attachments.id", contains(trumpetFile));
        given().queryParam("titleStartsWith", tag)
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("data.find { it.id == '" + sheetId + "' }.instrumentations.id", contains(trumpetPart))
                .body("data.find { it.id == '" + sheetId + "' }.attachments.id", contains(recording));
        given().get("/api/me/parts?size=100")
                .then()
                .statusCode(200)
                .body("data.find { it.id == '" + sheetId + "' }.instrumentations.id", contains(trumpetPart))
                .body("data.find { it.id == '" + sheetId + "' }.myInstrumentations.id", contains(trumpetPart))
                // Where the printed copy of their part is, also without access to the whole archive
                .body(
                        "data.find { it.id == '" + sheetId + "' }.myInstrumentations.physicalLocation",
                        contains("Cabinet " + TRUMPET))
                // Not the full score filed under their part, not even its name
                .body(
                        "data.find { it.id == '" + sheetId + "' }.myInstrumentations[0].attachments.id",
                        contains(trumpetFile));
        // The collection's "my parts" column offers these files, too
        given().get("/api/sheet-collections/" + collectionId + "/items")
                .then()
                .statusCode(200)
                .body(
                        "data.find { it.sheetId == '" + sheetId + "' }.myInstrumentations[0].attachments.id",
                        contains(trumpetFile));
        given().get("/api/sheets/" + sheetId + "/documents")
                .then()
                .statusCode(200)
                .body("data.id", contains(recording));
    }

    @Test
    @TestSecurity(
            user = "substitute1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = SUBSTITUTE))
    void substitute_getsNotFound_forOtherPartsAndTheScore() {
        String sheet = "/api/sheets/" + sheetId;
        given().get(sheet + "/instrumentations/" + trumpetPart).then().statusCode(200);
        given().get(sheet + "/instrumentations/" + trumpetPart + "/documents/" + trumpetFile)
                .then()
                .statusCode(200);
        given().get(sheet + "/documents/" + recording).then().statusCode(200);
        given().get("/api/documents/" + trumpetFile).then().statusCode(200);
        given().get("/api/documents/" + recording).then().statusCode(200);
        for (String path : new String[] {
            sheet + "/instrumentations/" + tubaPart,
            sheet + "/instrumentations/" + tubaPart + "/documents",
            sheet + "/instrumentations/" + tubaPart + "/documents/" + tubaFile,
            sheet + "/documents/" + score,
            sheet + "/documents/" + untyped,
            sheet + "/instrumentations/" + trumpetPart + "/documents/" + partScore,
            "/api/documents/" + tubaFile,
            "/api/documents/" + score,
            "/api/documents/" + untyped,
            "/api/documents/" + partScore
        }) {
            assertEquals(404, given().get(path).then().extract().statusCode(), path);
        }
    }

    @Test
    @TestSecurity(
            user = "substitute1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = SUBSTITUTE))
    void substitute_downloadsOnlyOwnPartsAndNoScore_inBundlesAndExports() throws Exception {
        byte[] batch = given().contentType(ContentType.JSON)
                .body(Map.of(
                        "ids", List.of(trumpetFile, tubaFile, score, recording, untyped, partScore), "format", "ZIP"))
                .post("/api/documents/batch")
                .then()
                .statusCode(200)
                .extract()
                .asByteArray();
        // Entries are named after the part's instrument and the document type
        assertHoldsExactly(zipEntries(batch), "Trumpet", "Audio");

        byte[] sheetBundle = given().queryParam("includeInstrumentations", true)
                .get("/api/sheets/" + sheetId + "/documents/batch")
                .then()
                .statusCode(200)
                .extract()
                .asByteArray();
        assertHoldsExactly(zipEntries(sheetBundle), "Trumpet", "Audio");

        for (String export :
                new String[] {"/api/sheets/" + sheetId + "/export", "/api/sheet-collections/" + collectionId + "/export"
                }) {
            List<String> entries = zipEntries(
                    given().get(export).then().statusCode(200).extract().asByteArray());
            assertTrue(entries.stream().anyMatch(e -> e.contains("trumpet-part")), entries.toString());
            assertTrue(entries.stream().anyMatch(e -> e.contains("recording")), entries.toString());
            assertTrue(entries.stream().noneMatch(e -> e.contains("tuba-part")), entries.toString());
            assertTrue(entries.stream().noneMatch(e -> e.contains("full-score")), entries.toString());
            assertTrue(entries.stream().noneMatch(e -> e.contains("untyped")), entries.toString());
            assertTrue(entries.stream().noneMatch(e -> e.contains("part-score")), entries.toString());
        }
        List<String> bulk = zipEntries(given().contentType(ContentType.JSON)
                .body("{\"sheetIds\":[\"" + sheetId + "\"]}")
                .post("/api/sheets/bulk-export")
                .then()
                .statusCode(200)
                .extract()
                .asByteArray());
        assertHoldsExactly(bulk.stream().filter(e -> e.contains("/documents/")).toList(), "trumpet-part", "recording");
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_stillReadsEveryPartAndTheScore() throws Exception {
        given().get("/api/sheets/" + sheetId)
                .then()
                .statusCode(200)
                .body("instrumentations.id", containsInAnyOrder(trumpetPart, tubaPart))
                .body("attachments.id", hasItem(score));
        given().get("/api/sheets/" + sheetId + "/instrumentations/" + trumpetPart + "/documents/" + trumpetFile)
                .then()
                .statusCode(200);
        given().get("/api/documents/" + score).then().statusCode(200);
        // Every file once in the exports, the sheet's own documents included
        for (String export :
                new String[] {"/api/sheets/" + sheetId + "/export", "/api/sheet-collections/" + collectionId + "/export"
                }) {
            List<String> entries = zipEntries(
                    given().get(export).then().statusCode(200).extract().asByteArray());
            assertEquals(
                    6,
                    entries.stream()
                            .filter(e -> e.contains("/documents/") || e.startsWith("documents/"))
                            .count(),
                    entries.toString());
            assertEquals(
                    1, entries.stream().filter(e -> e.contains("recording")).count(), entries.toString());
            assertEquals(
                    1, entries.stream().filter(e -> e.contains("full-score")).count(), entries.toString());
        }
        given().get("/api/sheets/" + sheetId + "/documents")
                .then()
                .statusCode(200)
                .body("data.id", containsInAnyOrder(score, recording, untyped));
    }

    @Test
    @TestSecurity(
            user = "substitute1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = SUBSTITUTE))
    void substitute_withAnEndedTubaSeat_getsNoTubaOnlySheet_inMyPartsOrTheCollectionFilter() {
        // In another ensemble: one seat without a voice per member and ensemble
        CreateEnsemble earlier = new CreateEnsemble();
        earlier.setName(tag + " earlier");
        String earlierId = ensembleService.addEnsemble(earlier).getId().toString();
        CreateEnsembleMembership ended = new CreateEnsembleMembership();
        ended.setMemberId(UUID.fromString(substituteMemberId));
        ended.setInstrumentId(TUBA);
        ended.setRole(EnsembleRole.SUBSTITUTE);
        ended.setActiveUntil(LocalDate.now().minusDays(1));
        membershipService.addMember(earlierId, ended);
        extraEnsembles.add(earlierId);

        given().get("/api/me/parts?size=100")
                .then()
                .statusCode(200)
                .body("data.id", hasItem(sheetId))
                .body("data.id", not(hasItem(tubaOnlySheet)));
        given().queryParam("myPartsOnly", true)
                .get("/api/sheet-collections/" + collectionId + "/items")
                .then()
                .statusCode(200)
                .body("data.sheetId", contains(sheetId));
    }

    @Test
    @TestSecurity(
            user = "substitute1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = SUBSTITUTE))
    void substitute_learnsNothingAboutOtherParts_fromCoverageOrPartCounts() {
        CreateEnsembleVoice voice = new CreateEnsembleVoice();
        voice.setLabel("Tuba");
        voice.setRequired(true);
        voice.setMinCount(1);
        voice.setTargetCount(1);
        voice.setMaxCount(1);
        String voiceId = voiceService.addVoice(ensembleId, voice).getId().toString();
        try {
            given().queryParam("ensemble", ensembleId)
                    .get("/api/sheets/" + sheetId + "/coverage")
                    .then()
                    .statusCode(200)
                    .body("ensembleId", hasItem(ensembleId))
                    .body("details.flatten()", empty());
            // Nor from the coverage for all ensembles
            given().get("/api/sheets/" + sheetId + "/coverage")
                    .then()
                    .statusCode(200)
                    .body("ensembleId", hasItem(ensembleId))
                    .body("details.flatten()", empty());
        } finally {
            voiceService.deleteVoice(voiceId);
        }

        // Counted over the parts they read: no tuba part, one trumpet part
        given().queryParam("titleStartsWith", tag)
                .queryParam("partCount", TUBA + ":GTE:1")
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("totalCount", equalTo(0));
        given().queryParam("titleStartsWith", tag)
                .queryParam("partCount", TUBA + ":EQ:0")
                .queryParam("partCount", TRUMPET + ":EQ:1")
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("data.id", contains(sheetId));
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_stillFiltersByEveryInstrumentsPartCount() {
        given().queryParam("titleStartsWith", tag)
                .queryParam("partCount", TUBA + ":GTE:1")
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("data.id", containsInAnyOrder(sheetId, tubaOnlySheet));
    }

    /** The sheet's lost tuba part isn't theirs to read, so the filter must not tell of it. */
    @Test
    @TestSecurity(
            user = "substitute1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = SUBSTITUTE))
    void substitute_filtersByTheIssuesOfTheirOwnPartsOnly() {
        issues(true).body("totalCount", equalTo(0));
        issues(false).body("data.id", containsInAnyOrder(sheetId, tubaOnlySheet));
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_filtersByEveryPartsIssues() {
        issues(true).body("data.id", contains(tubaOnlySheet));
        issues(false).body("data.id", contains(sheetId));
    }

    private ValidatableResponse issues(boolean hasIssues) {
        return given().queryParam("titleStartsWith", tag)
                .queryParam("hasIssues", hasIssues)
                .get("/api/sheets")
                .then()
                .statusCode(200);
    }
}
