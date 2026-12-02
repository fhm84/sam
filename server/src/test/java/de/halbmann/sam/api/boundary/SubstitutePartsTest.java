package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.hasItem;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.ensembles.CreateEnsembleMembership;
import de.halbmann.sam.api.entity.ensembles.EnsembleRole;
import de.halbmann.sam.api.entity.instruments.CreateInstrument;
import de.halbmann.sam.api.entity.instruments.InstrumentFilterRequest;
import de.halbmann.sam.api.entity.members.Member;
import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.documents.controller.DocumentStore;
import de.halbmann.sam.business.ensembles.controller.EnsembleMembershipService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.instruments.controller.InstrumentService;
import de.halbmann.sam.business.members.controller.MemberService;
import de.halbmann.sam.business.sheets.controller.InstrumentationService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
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
    DocumentStore documentStore;

    @Inject
    AttachmentLinkService attachmentLinkService;

    private final String tag = "SubstituteParts" + UUID.randomUUID().toString().substring(0, 8);
    private final List<String> memberIds = new ArrayList<>();
    private String ensembleId;
    private String collectionId;
    private String sheetId;
    private String trumpetPart;
    private String tubaPart;
    private String trumpetFile;
    private String tubaFile;
    private String score;
    private String recording;

    @BeforeEach
    void createData() throws Exception {
        instrument(TRUMPET, "Substitute Test Trumpet");
        instrument(TUBA, "Substitute Test Tuba");
        CreateEnsemble ensemble = new CreateEnsemble();
        ensemble.setName(tag);
        ensembleId = ensembleService.addEnsemble(ensemble).getId().toString();
        seat(SUBSTITUTE, TRUMPET, EnsembleRole.SUBSTITUTE);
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

        SheetCollection collection = new SheetCollection();
        collection.setName(tag);
        collection.setEnsembleId(UUID.fromString(ensembleId));
        collection.setVisibility(CollectionVisibility.WHOLE_ENSEMBLE);
        collectionId = collectionService.add(collection).getId().toString();
        CreateCollectionItem item = new CreateCollectionItem();
        item.setType(CollectionItemType.SHEET);
        item.setSheetId(UUID.fromString(sheetId));
        collectionService.addItem(collectionId, item);
    }

    @AfterEach
    void deleteData() {
        collectionService.delete(collectionId);
        sheetService.deleteSheet(sheetId);
        memberIds.forEach(memberService::deleteMember);
        ensembleService.deleteEnsemble(ensembleId);
    }

    private void instrument(String id, String name) {
        boolean exists = instrumentService.findInstruments(new InstrumentFilterRequest()).getData().stream()
                .anyMatch(i -> id.equals(i.getId()));
        if (!exists) {
            CreateInstrument instrument = new CreateInstrument();
            instrument.setId(id);
            instrument.setName(name);
            instrumentService.addInstrument(instrument);
        }
    }

    private void seat(String userId, String instrumentId, EnsembleRole role) {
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

    private String part(String instrumentId) {
        CreateInstrumentation part = new CreateInstrumentation();
        part.setInstrumentId(instrumentId);
        part.setNotationType(de.halbmann.sam.api.entity.sheets.NotationType.STANDARD);
        part.setClef(de.halbmann.sam.api.entity.instruments.Clef.TREBLE);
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
                .body("attachments.id", contains(recording));
        given().get("/api/sheets/" + sheetId + "/instrumentations")
                .then()
                .statusCode(200)
                .body("id", contains(trumpetPart));
        given().queryParam("titleStartsWith", tag)
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("data[0].instrumentations.id", contains(trumpetPart))
                .body("data[0].attachments.id", contains(recording));
        given().get("/api/me/parts?size=100")
                .then()
                .statusCode(200)
                .body("data.find { it.id == '" + sheetId + "' }.instrumentations.id", contains(trumpetPart))
                .body("data.find { it.id == '" + sheetId + "' }.myInstrumentations.id", contains(trumpetPart));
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
            "/api/documents/" + tubaFile,
            "/api/documents/" + score
        }) {
            given().get(path).then().statusCode(404);
        }
    }

    @Test
    @TestSecurity(
            user = "substitute1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = SUBSTITUTE))
    void substitute_downloadsOnlyOwnPartsAndNoScore_inBundlesAndExports() throws Exception {
        byte[] batch = given().contentType(ContentType.JSON)
                .body(Map.of("ids", List.of(trumpetFile, tubaFile, score, recording), "format", "ZIP"))
                .post("/api/documents/batch")
                .then()
                .statusCode(200)
                .extract()
                .asByteArray();
        assertEquals(2, zipEntries(batch).size(), zipEntries(batch).toString());

        byte[] sheetBundle = given().queryParam("includeInstrumentations", true)
                .get("/api/sheets/" + sheetId + "/documents/batch")
                .then()
                .statusCode(200)
                .extract()
                .asByteArray();
        assertEquals(2, zipEntries(sheetBundle).size(), zipEntries(sheetBundle).toString());

        for (String export :
                new String[] {"/api/sheets/" + sheetId + "/export", "/api/sheet-collections/" + collectionId + "/export"
                }) {
            List<String> entries = zipEntries(
                    given().get(export).then().statusCode(200).extract().asByteArray());
            assertTrue(entries.stream().anyMatch(e -> e.contains("trumpet-part")), entries.toString());
            assertTrue(entries.stream().anyMatch(e -> e.contains("recording")), entries.toString());
            assertTrue(entries.stream().noneMatch(e -> e.contains("tuba-part")), entries.toString());
            assertTrue(entries.stream().noneMatch(e -> e.contains("full-score")), entries.toString());
        }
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
                    4,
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
                .body("data.id", containsInAnyOrder(score, recording));
    }
}
