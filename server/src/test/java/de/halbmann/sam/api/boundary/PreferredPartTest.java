package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.empty;
import static org.junit.jupiter.api.Assertions.assertEquals;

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
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.regex.MatchResult;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Which of the caller's parts their seat prefers, in My Parts, a collection and "Download my parts":
 * a piece with the 1st, 2nd and 3rd trumpet, and one with the 1st and 3rd only.
 */
@QuarkusTest
@TestSecurity(
        user = "musician1",
        roles = {})
@OidcSecurity(claims = @Claim(key = "sub", value = PreferredPartTest.MEMBER))
class PreferredPartTest {

    static final String MEMBER = "sub-preferred-part-member";

    private static final String TRUMPET = "PREFERRED_PART_TRUMPET";
    private static final String FLUGELHORN = "PREFERRED_PART_FLUGELHORN";

    @Inject
    SheetCollectionService collectionService;

    @Inject
    SheetService sheetService;

    @Inject
    InstrumentationService instrumentationService;

    @Inject
    TestInstruments testInstruments;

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

    private final String tag = "PreferredPart";
    private String bigBand;
    private String youthBand;
    private String memberId;
    private String full;
    private String full1;
    private String full2;
    private String full3;
    private String withoutSecond;
    private String withoutSecond1;
    private String withoutSecond3;
    private String bigBandConcert;
    private String youthBandConcert;

    @BeforeEach
    void createData() throws Exception {
        testInstruments.ensure(TRUMPET, "Preferred Part Trumpet");
        testInstruments.ensure(FLUGELHORN, "Preferred Part Flugelhorn");
        bigBand = ensemble(tag + " Big band");
        youthBand = ensemble(tag + " Youth band");
        Member member = new Member();
        member.setName(tag);
        memberId = memberService.addMember(member).getId().toString();
        memberService.linkUser(memberId, MEMBER);

        full = sheet("Full");
        full1 = part(full, TRUMPET, "1.", true);
        full2 = part(full, TRUMPET, "2.", true);
        full3 = part(full, TRUMPET, "3.", true);
        withoutSecond = sheet("Without second");
        withoutSecond1 = part(withoutSecond, TRUMPET, "1.", true);
        withoutSecond3 = part(withoutSecond, TRUMPET, "3.", true);
        bigBandConcert = collection(bigBand);
        youthBandConcert = collection(youthBand);
    }

    @AfterEach
    void deleteData() {
        List.of(bigBandConcert, youthBandConcert).forEach(collectionService::delete);
        List.of(full, withoutSecond).forEach(sheetService::deleteSheet);
        memberService.deleteMember(memberId);
        List.of(bigBand, youthBand).forEach(ensembleService::deleteEnsemble);
    }

    @Test
    void firstNumberThePieceHas_isPreferred_besideAllOwnParts() {
        seat(bigBand, TRUMPET, List.of(2, 3));

        for (ValidatableResponse pieces : List.of(myParts(), items(bigBandConcert))) {
            pieces.body(piece(full) + ".myInstrumentations.id", contains(full1, full2, full3))
                    .body(piece(full) + ".preferredPartIds", contains(full2))
                    .body(piece(withoutSecond) + ".myInstrumentations.id", contains(withoutSecond1, withoutSecond3))
                    .body(piece(withoutSecond) + ".preferredPartIds", contains(withoutSecond3));
        }
    }

    @Test
    void withoutAList_orWhenNoNumberFits_nothingIsPreferred() throws Exception {
        seat(bigBand, TRUMPET, List.of());
        seat(youthBand, TRUMPET, List.of(4));

        for (ValidatableResponse pieces : List.of(myParts(), items(bigBandConcert), items(youthBandConcert))) {
            pieces.body(piece(full) + ".myInstrumentations.id", contains(full1, full2, full3))
                    .body(piece(full) + ".preferredPartIds", empty());
        }
        for (String concert : List.of(bigBandConcert, youthBandConcert)) {
            assertEquals(List.of("1.", "2.", "3.", "1.", "3."), downloaded(concert, ""));
        }
    }

    @Test
    void eachEnsemblesCollection_goesByTheSeatThere_myPartsByAll() throws Exception {
        seat(bigBand, TRUMPET, List.of(2, 3));
        seat(youthBand, TRUMPET, List.of(1));

        items(bigBandConcert).body(piece(full) + ".preferredPartIds", contains(full2));
        items(youthBandConcert).body(piece(full) + ".preferredPartIds", contains(full1));
        assertEquals(List.of("2.", "3."), downloaded(bigBandConcert, ""));
        assertEquals(List.of("1.", "1."), downloaded(youthBandConcert, ""));

        myParts()
                .body(piece(full) + ".preferredPartIds", contains(full1, full2))
                // Both of its parts are preferred: nothing to choose
                .body(piece(withoutSecond) + ".preferredPartIds", empty());
    }

    @Test
    void instrumentNotPlayedInTheCollectionsEnsemble_goesByTheSeatElsewhere() throws Exception {
        String flugelhorn1 = part(full, FLUGELHORN, "1.", false);
        String flugelhorn2 = part(full, FLUGELHORN, "2.", false);
        seat(bigBand, TRUMPET, List.of(2, 3));
        seat(youthBand, FLUGELHORN, List.of());

        // The flugelhorn has no list, so both of its parts stay
        items(youthBandConcert)
                .body(piece(full) + ".preferredPartIds", containsInAnyOrder(full2, flugelhorn1, flugelhorn2));
    }

    @Test
    void download_hasThePreferredParts_orAllOwnPartsOnRequest() throws Exception {
        seat(bigBand, TRUMPET, List.of(2, 3));

        assertEquals(List.of("2.", "3."), downloaded(bigBandConcert, ""));
        assertEquals(List.of("1.", "2.", "3.", "1.", "3."), downloaded(bigBandConcert, "?allOwnParts=true"));
    }

    @Test
    void download_withStandIns_addsAllOfTheirParts() throws Exception {
        part(full, FLUGELHORN, "1.", true);
        part(full, FLUGELHORN, "2.", true);
        CreateEnsembleMembership seat = newSeat(List.of(2, 3));
        seat.setInstrumentId(TRUMPET);
        seat.setVoiceId(voice(bigBand, FLUGELHORN, VoiceOptionType.ALTERNATE));
        membershipService.addMember(bigBand, seat);

        assertEquals(List.of("2.", "3."), downloaded(bigBandConcert, ""));
        assertEquals(
                List.of("1.", "2.", "2.", "3."),
                downloaded(bigBandConcert, "?standIn=true").stream().sorted().toList());
    }

    @Test
    void preferredPartWithoutAFile_isNotSwappedForAnother() throws Exception {
        seat(bigBand, FLUGELHORN, List.of(2));
        part(full, FLUGELHORN, "1.", true);
        String second = part(full, FLUGELHORN, "2.", false);
        part(withoutSecond, FLUGELHORN, "1.", true);

        items(bigBandConcert).body(piece(full) + ".preferredPartIds", contains(second));
        // Only the other piece's single part; the contents page of the PDF names the missing one
        assertEquals(List.of("1."), downloaded(bigBandConcert, ""));
    }

    @Test
    void seatWithoutAnInstrument_prefersOfItsVoicesPrimaryInstrument() throws Exception {
        CreateEnsembleMembership seat = newSeat(List.of(3));
        seat.setVoiceId(voice(bigBand, TRUMPET, VoiceOptionType.PRIMARY));
        membershipService.addMember(bigBand, seat);

        items(bigBandConcert).body(piece(full) + ".preferredPartIds", contains(full3));
        assertEquals(List.of("3.", "3."), downloaded(bigBandConcert, ""));
    }

    @Test
    void endedSeat_hasNoSay() {
        CreateEnsembleMembership ended = newSeat(List.of(1));
        ended.setInstrumentId(TRUMPET);
        ended.setActiveUntil(LocalDate.now().minusDays(1));
        membershipService.addMember(youthBand, ended);
        seat(bigBand, TRUMPET, List.of(2));

        myParts().body(piece(full) + ".preferredPartIds", contains(full2));
    }

    @Test
    void substitute_hasAPreferredPart_too() throws Exception {
        CreateEnsembleMembership substitute = newSeat(List.of(3, 1));
        substitute.setInstrumentId(TRUMPET);
        substitute.setRole(EnsembleRole.SUBSTITUTE);
        membershipService.addMember(bigBand, substitute);

        items(bigBandConcert).body(piece(full) + ".preferredPartIds", contains(full3));
        assertEquals(List.of("3.", "3."), downloaded(bigBandConcert, ""));
    }

    @Test
    void myData_showsThePreferredPartsOfEachSeat() {
        seat(bigBand, TRUMPET, List.of(2, 3));
        seat(youthBand, TRUMPET, List.of());

        given().get("/api/me/member")
                .then()
                .statusCode(200)
                .body("seats.find { it.ensembleId == '" + bigBand + "' }.preferredParts", contains(2, 3))
                .body("seats.find { it.ensembleId == '" + youthBand + "' }.preferredParts", empty());
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    private static ValidatableResponse myParts() {
        return given().get("/api/me/parts?size=100").then().statusCode(200);
    }

    private static ValidatableResponse items(String collectionId) {
        return given().get("/api/sheet-collections/{id}/items", collectionId)
                .then()
                .statusCode(200);
    }

    /** The piece in a page of My Parts ({@code id}) or of a collection's items ({@code sheetId}). */
    private static String piece(String sheetId) {
        return "data.find { it.sheetId == '" + sheetId + "' || it.id == '" + sheetId + "' }";
    }

    /** The part labels of the files in the ZIP of "Download my parts", in its order. */
    private static List<String> downloaded(String collectionId, String query) throws Exception {
        byte[] zip = given().get("/api/sheet-collections/{id}/my-parts" + query, collectionId)
                .then()
                .statusCode(200)
                .extract()
                .asByteArray();
        List<String> labels = new ArrayList<>();
        Pattern label = Pattern.compile("(Trumpet|Flugelhorn) (\\d\\.)");
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (ZipEntry entry = in.getNextEntry(); entry != null; entry = in.getNextEntry()) {
                labels.add(label.matcher(entry.getName())
                        .results()
                        .map((MatchResult match) -> match.group(2))
                        .findFirst()
                        .orElse(entry.getName()));
            }
        }
        return labels;
    }

    private String ensemble(String name) {
        CreateEnsemble ensemble = new CreateEnsemble();
        ensemble.setName(name);
        return ensembleService.addEnsemble(ensemble).getId().toString();
    }

    private UUID voice(String ensembleId, String instrumentId, VoiceOptionType type) {
        CreateEnsembleVoice voice = new CreateEnsembleVoice();
        voice.setLabel("Trumpet");
        UUID voiceId = voiceService.addVoice(ensembleId, voice).getId();
        CreateVoiceOption option = new CreateVoiceOption();
        option.setInstrumentId(instrumentId);
        option.setType(type);
        voiceOptionService.addOption(voiceId.toString(), option);
        return voiceId;
    }

    private void seat(String ensembleId, String instrumentId, List<Integer> preferredParts) {
        CreateEnsembleMembership seat = newSeat(preferredParts);
        seat.setInstrumentId(instrumentId);
        membershipService.addMember(ensembleId, seat);
    }

    private CreateEnsembleMembership newSeat(List<Integer> preferredParts) {
        CreateEnsembleMembership seat = new CreateEnsembleMembership();
        seat.setMemberId(UUID.fromString(memberId));
        seat.setPreferredParts(preferredParts);
        return seat;
    }

    private String sheet(String title) {
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(tag + " " + title + " " + UUID.randomUUID());
        return sheetService.addSheet(sheet).getId().toString();
    }

    private String part(String sheetId, String instrumentId, String label, boolean withFile) throws Exception {
        CreateInstrumentation part = new CreateInstrumentation();
        part.setInstrumentId(instrumentId);
        part.setPartLabel(label);
        part.setNotationType(NotationType.STANDARD);
        part.setClef(Clef.TREBLE);
        String id =
                instrumentationService.addInstrumentation(sheetId, part).getId().toString();
        if (withFile) {
            byte[] content = UUID.randomUUID().toString().getBytes(StandardCharsets.UTF_8);
            UUID file = documentStore
                    .save("part.txt", new ByteArrayInputStream(content), AttachmentType.PART)
                    .attachment()
                    .getId();
            attachmentLinkService.linkAttachmentToInstrumentation(file.toString(), id);
        }
        return id;
    }

    private String collection(String ensembleId) {
        SheetCollection collection = new SheetCollection();
        collection.setName(tag);
        collection.setEnsembleId(UUID.fromString(ensembleId));
        collection.setVisibility(CollectionVisibility.WHOLE_ENSEMBLE);
        String id = collectionService.add(collection).getId().toString();
        Consumer<String> add = sheetId -> {
            CreateCollectionItem item = new CreateCollectionItem();
            item.setType(CollectionItemType.SHEET);
            item.setSheetId(UUID.fromString(sheetId));
            collectionService.addItem(id, item);
        };
        add.accept(full);
        add.accept(withoutSecond);
        return id;
    }
}
