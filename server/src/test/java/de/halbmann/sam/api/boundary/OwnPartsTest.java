package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.blankOrNullString;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasItems;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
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
import de.halbmann.sam.api.entity.instruments.Clef;
import de.halbmann.sam.api.entity.instruments.CreateVoiceOption;
import de.halbmann.sam.api.entity.instruments.VoiceOptionType;
import de.halbmann.sam.api.entity.members.Member;
import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.api.entity.sheets.NotationType;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.documents.controller.DocumentStore;
import de.halbmann.sam.business.ensembles.controller.EnsembleMembershipService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.ensembles.controller.EnsembleVoiceService;
import de.halbmann.sam.business.ensembles.controller.VoiceOptionService;
import de.halbmann.sam.business.members.controller.MemberService;
import de.halbmann.sam.business.sheets.controller.InstrumentationService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.TestProfile;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import io.restassured.response.Response;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Own and stand-in parts (access model task 16): {@code /me/access} names the caller's own and
 * stand-in instruments (stand-in = {@code ALTERNATE} / {@code FALLBACK} options of their seats'
 * voices), collection items carry the matching parts, and {@code /sheet-collections/{id}/my-parts}
 * downloads them. With released-only reading on, so a substitute's limits apply too.
 */
@QuarkusTest
@TestProfile(ReleasedOnlyReadTest.ReleasedOnly.class)
class OwnPartsTest {

    private static final String MEMBER = "sub-own-parts-member";
    private static final String SUBSTITUTE = "sub-own-parts-substitute";
    private static final String NO_INSTRUMENT = "sub-own-parts-no-instrument";
    private static final String TRUMPET = "OWN_PARTS_TRUMPET";
    private static final String FLUGELHORN = "OWN_PARTS_FLUGELHORN";
    private static final String CLARINET = "OWN_PARTS_CLARINET";
    private static final String TUBA = "OWN_PARTS_TUBA";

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
    EnsembleVoiceService voiceService;

    @Inject
    VoiceOptionService voiceOptionService;

    @Inject
    EnsembleMembershipService membershipService;

    @Inject
    MemberService memberService;

    @Inject
    DocumentStore documentStore;

    @Inject
    AttachmentLinkService attachmentLinkService;

    private final String tag = "OwnParts" + UUID.randomUUID().toString().substring(0, 8);
    private final List<String> memberIds = new ArrayList<>();
    private final List<String> sheetIds = new ArrayList<>();
    private final List<String> collectionIds = new ArrayList<>();
    private String ensembleId;
    private String collectionId;
    private String hiddenCollectionId;
    private String draftCollectionId;
    private String unreleasedSheetId;
    private String sheetId;
    private String tubaOnlySheetId;
    private String trumpetPart;
    private String flugelhornPart;
    private String clarinetPart;

    @BeforeEach
    void createData() throws Exception {
        testInstruments.ensure(TRUMPET, "Own Parts Trumpet");
        testInstruments.ensure(FLUGELHORN, "Own Parts Flugelhorn");
        testInstruments.ensure(CLARINET, "Own Parts Clarinet");
        testInstruments.ensure(TUBA, "Own Parts Tuba");

        CreateEnsemble ensemble = new CreateEnsemble();
        ensemble.setName(tag);
        ensembleId = ensembleService.addEnsemble(ensemble).getId().toString();
        CreateEnsembleVoice voice = new CreateEnsembleVoice();
        voice.setLabel("1. Trumpet");
        voice.setMinCount(1);
        voice.setTargetCount(1);
        voice.setMaxCount(1);
        String voiceId = voiceService.addVoice(ensembleId, voice).getId().toString();
        option(voiceId, TRUMPET, VoiceOptionType.PRIMARY);
        option(voiceId, FLUGELHORN, VoiceOptionType.ALTERNATE);
        option(voiceId, CLARINET, VoiceOptionType.FALLBACK);
        // A primary option that isn't the seat's instrument is no stand-in
        option(voiceId, TUBA, VoiceOptionType.PRIMARY);
        seat(MEMBER, EnsembleRole.MEMBER, voiceId, TRUMPET);
        seat(SUBSTITUTE, EnsembleRole.SUBSTITUTE, voiceId, TRUMPET);
        // A member seat without an instrument plays the voice's primary instruments
        seat(NO_INSTRUMENT, EnsembleRole.MEMBER, voiceId, null);

        sheetId = sheet(tag);
        trumpetPart = part(sheetId, TRUMPET);
        flugelhornPart = part(sheetId, FLUGELHORN);
        clarinetPart = part(sheetId, CLARINET);
        String tubaPart = part(sheetId, TUBA);
        link(pdf(), "trumpet.pdf", AttachmentType.PART, trumpetPart);
        link(pdf(), "trumpet-score.pdf", AttachmentType.FULL_SCORE, trumpetPart);
        link(pdf(), "flugelhorn.pdf", AttachmentType.PART, flugelhornPart);
        link(text("tuba"), "tuba.txt", AttachmentType.PART, tubaPart);
        tubaOnlySheetId = sheet(tag + " tuba only");
        link(text("tuba only"), "tuba-only.txt", AttachmentType.PART, part(tubaOnlySheetId, TUBA));

        collectionId = collection(tag, CollectionVisibility.WHOLE_ENSEMBLE, sheetId, tubaOnlySheetId);
        // Only librarians and the ensemble's conductors see it
        hiddenCollectionId = collection(tag + " hidden", CollectionVisibility.ADMINS_ONLY, sheetId);
        // A private draft: its creator (the test's login) sees it, but not its unreleased sheet
        unreleasedSheetId = sheet(tag + " unreleased");
        link(pdf(), "unreleased-trumpet.pdf", AttachmentType.PART, part(unreleasedSheetId, TRUMPET));
        draftCollectionId = collection(tag + " draft", CollectionVisibility.PRIVATE, unreleasedSheetId);
    }

    @AfterEach
    void deleteData() {
        collectionIds.forEach(collectionService::delete);
        sheetIds.forEach(sheetService::deleteSheet);
        memberIds.forEach(memberService::deleteMember);
        ensembleService.deleteEnsemble(ensembleId);
    }

    private void option(String voiceId, String instrumentId, VoiceOptionType type) {
        CreateVoiceOption option = new CreateVoiceOption();
        option.setInstrumentId(instrumentId);
        option.setType(type);
        option.setFactor(1.0);
        voiceOptionService.addOption(voiceId, option);
    }

    private void seat(String userId, EnsembleRole role, String voiceId, String instrumentId) {
        Member member = new Member();
        member.setName(tag + " " + userId);
        String memberId = memberService.addMember(member).getId().toString();
        memberIds.add(memberId);
        memberService.linkUser(memberId, userId);
        CreateEnsembleMembership seat = new CreateEnsembleMembership();
        seat.setMemberId(UUID.fromString(memberId));
        seat.setVoiceId(UUID.fromString(voiceId));
        seat.setInstrumentId(instrumentId);
        seat.setRole(role);
        membershipService.addMember(ensembleId, seat);
    }

    private String sheet(String title) {
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(title);
        String id = sheetService.addSheet(sheet).getId().toString();
        sheetIds.add(id);
        return id;
    }

    private String part(String sheet, String instrumentId) {
        CreateInstrumentation part = new CreateInstrumentation();
        part.setInstrumentId(instrumentId);
        part.setNotationType(NotationType.STANDARD);
        part.setClef(Clef.TREBLE);
        return instrumentationService.addInstrumentation(sheet, part).getId().toString();
    }

    private String collection(String name, CollectionVisibility visibility, String... sheets) {
        SheetCollection collection = new SheetCollection();
        collection.setName(name);
        collection.setEnsembleId(UUID.fromString(ensembleId));
        collection.setVisibility(visibility);
        String id = collectionService.add(collection).getId().toString();
        collectionIds.add(id);
        for (String sheet : sheets) {
            addPiece(id, sheet);
        }
        return id;
    }

    private void addPiece(String collection, String sheet) {
        CreateCollectionItem item = new CreateCollectionItem();
        item.setType(CollectionItemType.SHEET);
        item.setSheetId(UUID.fromString(sheet));
        collectionService.addItem(collection, item);
    }

    private void link(byte[] content, String name, AttachmentType type, String... parts) throws Exception {
        for (String part : parts) {
            linkOnce(content, name, type, part);
        }
    }

    private void linkOnce(byte[] content, String name, AttachmentType type, String part) throws Exception {
        String attachment = documentStore
                .save(name, new ByteArrayInputStream(content), type)
                .attachment()
                .getId()
                .toString();
        attachmentLinkService.linkAttachmentToInstrumentation(attachment, part);
    }

    private byte[] text(String content) {
        return (content + " " + UUID.randomUUID()).getBytes(StandardCharsets.UTF_8);
    }

    /** A PDF of its own: uploads are de-duplicated by content. */
    private static byte[] pdf() throws Exception {
        try (PDDocument document = new PDDocument();
                ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            document.addPage(new PDPage());
            document.getDocumentInformation().setTitle(UUID.randomUUID().toString());
            document.save(out);
            return out.toByteArray();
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

    private List<String> myPartsZip(boolean standIn) throws Exception {
        return zipEntries(given().queryParam("standIn", standIn)
                .get("/api/sheet-collections/" + collectionId + "/my-parts")
                .then()
                .statusCode(200)
                .contentType("application/zip")
                .extract()
                .asByteArray());
    }

    private List<String> myPartsZip(String format) throws Exception {
        return zipEntries(given().queryParam("format", format)
                .get("/api/sheet-collections/" + collectionId + "/my-parts")
                .then()
                .statusCode(200)
                .contentType("application/zip")
                .extract()
                .asByteArray());
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_hasOwnAndStandInInstruments() {
        given().get("/api/me/access")
                .then()
                .statusCode(200)
                .body("ownInstrumentIds", contains(TRUMPET))
                .body("standInInstrumentIds", containsInAnyOrder(CLARINET, FLUGELHORN));
    }

    @Test
    @TestSecurity(
            user = "substitute1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = SUBSTITUTE))
    void substitute_hasNoStandIns() {
        given().get("/api/me/access")
                .then()
                .statusCode(200)
                .body("ownInstrumentIds", contains(TRUMPET))
                .body("standInInstrumentIds", empty());
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_seesOwnAndStandInPartsPerPiece() {
        given().get("/api/sheet-collections/" + collectionId + "/items")
                .then()
                .statusCode(200)
                .body("data.find { it.sheetId == '" + sheetId + "' }.myInstrumentations.id", contains(trumpetPart))
                // By instrument name: clarinet before flugelhorn
                .body(
                        "data.find { it.sheetId == '" + sheetId + "' }.standInInstrumentations.id",
                        contains(clarinetPart, flugelhornPart))
                .body("data.find { it.sheetId == '" + tubaOnlySheetId + "' }.myInstrumentations", empty())
                .body("data.find { it.sheetId == '" + tubaOnlySheetId + "' }.standInInstrumentations", empty());
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_downloadsOwnParts_withStandInsOnRequest() throws Exception {
        List<String> own = myPartsZip(false);
        assertEquals(2, own.size(), own.toString());
        assertTrue(own.stream().allMatch(e -> e.contains("Trumpet")), own.toString());
        // Numbered by setlist position, so they keep the order once unpacked
        assertTrue(own.stream().allMatch(e -> e.startsWith("01 - ")), own.toString());

        List<String> withStandIns = myPartsZip(true);
        assertEquals(3, withStandIns.size(), withStandIns.toString());
        assertTrue(withStandIns.stream().anyMatch(e -> e.contains("Flugelhorn")), withStandIns.toString());
        assertTrue(withStandIns.stream().noneMatch(e -> e.contains("Tuba")), withStandIns.toString());
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_downloadsOwnParts_asOneMergedPdf_withContentsInFront() throws Exception {
        String paperOnly = sheet(tag + " on paper");
        part(paperOnly, TRUMPET);
        addPiece(collectionId, paperOnly);

        Response response = given().header("Accept-Language", "de")
                .queryParam("format", "MERGED_PDF")
                .get("/api/sheet-collections/" + collectionId + "/my-parts");
        response.then()
                .statusCode(200)
                .contentType("application/pdf")
                .header("Content-Disposition", containsString(".pdf"));

        try (PDDocument pdf = Loader.loadPDF(response.asByteArray())) {
            // The contents, then the two files filed under the trumpet part
            assertEquals(3, pdf.getNumberOfPages());
            String contents = contentsOf(pdf);
            assertTrue(contents.contains("Erstellt am"), contents);
            assertTrue(contents.contains("Own Parts Trumpet 2"), contents);
            assertTrue(contents.contains("keine Stimme für dich"), contents);
            assertTrue(contents.contains("nur auf Papier"), contents);
            assertFalse(contents.contains("Flugelhorn"), contents);
        }
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void contentsPage_namesNoSheetTheCallerDoesntRead() throws Exception {
        // The draft's own unreleased sheet, plus one the member reads through the released collection
        addPiece(draftCollectionId, sheetId);

        byte[] merged = given().queryParam("format", "MERGED_PDF")
                .get("/api/sheet-collections/" + draftCollectionId + "/my-parts")
                .then()
                .statusCode(200)
                .contentType("application/pdf")
                .extract()
                .asByteArray();

        try (PDDocument pdf = Loader.loadPDF(merged)) {
            String contents = contentsOf(pdf);
            assertTrue(contents.contains("Made on"), contents);
            assertTrue(contents.contains("Own Parts Trumpet"), contents);
            assertFalse(contents.contains("unreleased"), contents);
        }
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void contentsPage_namesThePageOfACombinedScan_forEachOfItsParts() throws Exception {
        // The clarinet part has no other file; the scan itself is in the PDF once
        link(pdf(), "trumpet-and-clarinet.pdf", AttachmentType.PART, trumpetPart, clarinetPart);

        byte[] merged = given().queryParam("format", "MERGED_PDF")
                .queryParam("standIn", true)
                .get("/api/sheet-collections/" + collectionId + "/my-parts")
                .then()
                .statusCode(200)
                .contentType("application/pdf")
                .extract()
                .asByteArray();

        try (PDDocument pdf = Loader.loadPDF(merged)) {
            // Contents, trumpet part and score, flugelhorn part, combined scan
            assertEquals(5, pdf.getNumberOfPages());
            String contents = contentsOf(pdf);
            assertTrue(contents.matches("(?s).*Own Parts Clarinet [2-5]\\s.*"), contents);
            assertFalse(contents.contains("paper only"), contents);
        }
    }

    private static String contentsOf(PDDocument pdf) throws Exception {
        PDFTextStripper stripper = new PDFTextStripper();
        stripper.setSortByPosition(true);
        stripper.setEndPage(1);
        return stripper.getText(pdf);
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void everyListedFormat_canBeDownloaded() {
        List<String> formats = given().get("/api/sheet-collections/parts-formats")
                .then()
                .statusCode(200)
                .body("id", hasItems("ZIP", "MERGED_PDF"))
                .body("label", everyItem(not(blankOrNullString())))
                .extract()
                .path("id");
        for (String format : formats) {
            given().queryParam("format", format)
                    .get("/api/sheet-collections/" + collectionId + "/my-parts")
                    .then()
                    .statusCode(200)
                    .header("Parts-Format", format);
        }
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void unknownFormat_isABadRequest() {
        given().queryParam("format", "NOPE")
                .get("/api/sheet-collections/" + collectionId + "/my-parts")
                .then()
                .statusCode(400);
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_getsNotFound_forACollectionTheyDontSee() {
        given().get("/api/sheet-collections/" + hiddenCollectionId + "/my-parts")
                .then()
                .statusCode(404);
    }

    @Test
    @TestSecurity(
            user = "substitute1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = SUBSTITUTE))
    void substitute_downloadsNoFullScoreFiledUnderTheirPart() throws Exception {
        List<String> own = myPartsZip(true);
        assertEquals(1, own.size(), own.toString());
        assertTrue(own.getFirst().contains("Trumpet"), own.toString());
    }

    @Test
    @TestSecurity(
            user = "admin1",
            roles = {"admin"})
    @OidcSecurity(claims = @Claim(key = "sub", value = "sub-own-parts-no-seat"))
    void loginWithoutSeat_getsNoContent() {
        given().get("/api/sheet-collections/" + collectionId + "/my-parts")
                .then()
                .statusCode(204);
        given().get("/api/sheet-collections/" + collectionId + "/items")
                .then()
                .statusCode(200)
                .body("data.find { it.sheetId == '" + sheetId + "' }.myInstrumentations", empty());
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = NO_INSTRUMENT))
    void seatWithoutInstrument_playsTheVoicesPrimaryInstruments() throws Exception {
        given().get("/api/me/access")
                .then()
                .statusCode(200)
                .body("ownInstrumentIds", containsInAnyOrder(TRUMPET, TUBA))
                .body("standInInstrumentIds", containsInAnyOrder(CLARINET, FLUGELHORN));

        // Tuba parts are text files: no merged PDF, the ZIP instead, with every part
        given().queryParam("format", "MERGED_PDF")
                .get("/api/sheet-collections/" + collectionId + "/my-parts")
                .then()
                .statusCode(200)
                .header("Parts-Format", "ZIP");
        List<String> own = myPartsZip("MERGED_PDF");
        assertEquals(4, own.size(), own.toString());
        assertTrue(own.stream().anyMatch(e -> e.startsWith("02 - ") && e.contains("Tuba")), own.toString());
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void documentFiledUnderSeveralParts_isDownloadedOncePerPiece() throws Exception {
        link(pdf(), "trumpet-and-flugelhorn.pdf", AttachmentType.PART, trumpetPart, flugelhornPart);

        List<String> withStandIns = myPartsZip(true);
        assertEquals(4, withStandIns.size(), withStandIns.toString());
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void sheetsTheCallerDoesntRead_stayOutOfDraftDownloads() {
        given().get("/api/sheet-collections/" + draftCollectionId + "/my-parts")
                .then()
                .statusCode(204);
        given().queryParam("format", "JSON")
                .get("/api/sheet-collections/" + draftCollectionId + "/export")
                .then()
                .statusCode(200)
                .body("items", empty());
    }
}
