package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.everyItem;
import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.ensembles.CreateEnsembleMembership;
import de.halbmann.sam.api.entity.ensembles.CreateEnsembleVoice;
import de.halbmann.sam.api.entity.ensembles.EnsembleRole;
import de.halbmann.sam.api.entity.instruments.CreateInstrument;
import de.halbmann.sam.api.entity.instruments.CreateVoiceOption;
import de.halbmann.sam.api.entity.instruments.InstrumentTransposing;
import de.halbmann.sam.api.entity.instruments.VoiceOptionType;
import de.halbmann.sam.api.entity.members.Member;
import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.ensembles.controller.CoverageSnapshotService;
import de.halbmann.sam.business.ensembles.controller.EnsembleMembershipService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.ensembles.controller.EnsembleVoiceService;
import de.halbmann.sam.business.ensembles.controller.VoiceOptionService;
import de.halbmann.sam.business.instruments.controller.InstrumentService;
import de.halbmann.sam.business.members.controller.MemberService;
import de.halbmann.sam.business.sheets.controller.InstrumentationService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.sam.security.ConductorRoleAugmentor;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import io.restassured.path.json.JsonPath;
import jakarta.inject.Inject;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * The coverage reports of an ensemble: the counts, the gaps per voice and the pieces that lack one
 * required voice. The ensemble needs a flute and a tuba, and would like a horn. The other tests'
 * sheets have no part for these instruments, so they lack every voice.
 */
@QuarkusTest
class EnsembleCoverageReportTest {

    private static final String CONDUCTOR = "sub-coverage-report-conductor";

    @Inject
    EnsembleService ensembleService;

    @Inject
    EnsembleVoiceService voiceService;

    @Inject
    VoiceOptionService optionService;

    @Inject
    EnsembleMembershipService membershipService;

    @Inject
    MemberService memberService;

    @Inject
    InstrumentService instrumentService;

    @Inject
    InstrumentationService instrumentationService;

    @Inject
    SheetService sheetService;

    @Inject
    CoverageSnapshotService snapshotService;

    private final String tag = UUID.randomUUID().toString().substring(0, 8).toUpperCase();
    private final List<String> instruments = new ArrayList<>();
    private final List<String> sheets = new ArrayList<>();
    private String ensemble;
    private String other;
    private String memberId;

    @BeforeEach
    void createData() {
        ensemble = ensemble("A");
        other = ensemble("B");
        String flute = voice("Flute", true, 1);
        String tuba = voice("Tuba", true, 1);
        String horn = voice("Horn", false, 1);

        sheet("Complete", flute, tuba, horn);
        sheet("Playable", flute, tuba);
        sheet("Tuba missing", flute);
        sheet("Only the tuba missing", flute, horn);
        sheet("Everything missing");
        snapshotService.compute(ensemble);

        Member member = new Member();
        member.setName("Conductor " + tag);
        memberId = memberService.addMember(member).getId().toString();
        memberService.linkUser(memberId, CONDUCTOR);
        CreateEnsembleMembership seat = new CreateEnsembleMembership();
        seat.setMemberId(UUID.fromString(memberId));
        seat.setRole(EnsembleRole.CONDUCTOR);
        membershipService.addMember(ensemble, seat);
    }

    @AfterEach
    void deleteData() {
        memberService.deleteMember(memberId);
        List.of(ensemble, other).forEach(ensembleService::deleteEnsemble);
        sheets.forEach(sheetService::deleteSheet);
        instruments.forEach(instrumentService::deleteInstrument);
    }

    private String ensemble(String name) {
        CreateEnsemble create = new CreateEnsemble();
        create.setName(name + " " + tag);
        return ensembleService.addEnsemble(create).getId().toString();
    }

    /** A voice with an instrument of its own, whose ID is returned. */
    private String voice(String label, boolean required, double weight) {
        CreateInstrument instrument = new CreateInstrument();
        instrument.setId(label.toUpperCase() + "_" + tag);
        instrument.setName(label);
        instrument.setTransposition(InstrumentTransposing.C);
        instrumentService.addInstrument(instrument);
        instruments.add(instrument.getId());

        CreateVoiceOption option = new CreateVoiceOption();
        option.setInstrumentId(instrument.getId());
        option.setType(VoiceOptionType.PRIMARY);
        option.setFactor(1);
        optionService.addOption(voiceWithoutOption(label, required, weight), option);
        return instrument.getId();
    }

    private String voiceWithoutOption(String label, boolean required, double weight) {
        CreateEnsembleVoice voice = new CreateEnsembleVoice();
        voice.setLabel(label);
        voice.setRequired(required);
        voice.setMinCount(1);
        voice.setTargetCount(1);
        voice.setMaxCount(1);
        voice.setWeight(weight);
        return voiceService.addVoice(ensemble, voice).getId().toString();
    }

    private void sheet(String title, String... instrumentIds) {
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(title + " " + tag);
        String id = sheetService.addSheet(sheet).getId().toString();
        sheets.add(id);
        for (String instrumentId : instrumentIds) {
            CreateInstrumentation part = new CreateInstrumentation();
            part.setInstrumentId(instrumentId);
            instrumentationService.addInstrumentation(id, part);
        }
    }

    private JsonPath report(String name) {
        return given().get("/api/ensembles/{e}/coverage/" + name, ensemble)
                .then()
                .statusCode(200)
                .extract()
                .jsonPath();
    }

    @Test
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    void counts_coverTheWholeArchive() {
        JsonPath counts = report("counts");

        assertEquals(1, counts.getInt("complete"));
        assertEquals(1, counts.getInt("playable"));
        assertEquals(counts.getInt("total") - 2, counts.getInt("incomplete"));
    }

    @Test
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    void gaps_countEachVoice_mostOftenMissingFirst() {
        voiceWithoutOption("Drums", false, 0.01);
        snapshotService.compute(ensemble);
        int total = report("counts").getInt("total");

        JsonPath gaps = report("gaps");

        assertEquals(List.of("Drums", "Tuba", "Horn", "Flute"), gaps.getList("voiceLabel"));
        assertEquals(List.of(total, total - 2, total - 2, total - 4), gaps.getList("missingCount"));
        // Only a required voice keeps a piece from being playable
        assertEquals(List.of(0, 2, 0, 0), gaps.getList("onlyGapCount"));
        assertEquals(List.of(false, true, false, true), gaps.getList("required"));
        assertEquals(List.of(true, false, false, false), gaps.getList("withoutOptions"));
    }

    @Test
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    void recommendations_nameTheVoicesThatMakeTheMostPiecesPlayable() {
        int total = report("counts").getInt("total");

        JsonPath recommendations = report("recommendations");

        // The horn isn't required, so it keeps no piece from being playable
        assertEquals(List.of(List.of("Tuba"), List.of("Flute", "Tuba")), recommendations.getList("voices.voiceLabel"));
        assertEquals(List.of(2, total - 2), recommendations.getList("playableCount"));
    }

    @Test
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    void nearComplete_listsPiecesThatLackOneRequiredVoice_bestCoveredFirst() {
        given().get("/api/ensembles/{e}/coverage/near-complete", ensemble)
                .then()
                .statusCode(200)
                .body("totalCount", equalTo(2))
                .body("data.title", contains("Only the tuba missing " + tag, "Tuba missing " + tag))
                .body("data.voiceLabel", everyItem(equalTo("Tuba")));
        given().queryParam("page", 1)
                .queryParam("size", 1)
                .get("/api/ensembles/{e}/coverage/near-complete", ensemble)
                .then()
                .body("totalCount", equalTo(2))
                .body("data.sheetId", contains(sheets.get(2)));
        for (var expected : Map.of("Tuba", 2, "Flute", 0).entrySet()) {
            String voiceId = report("gaps").getString("find { it.voiceLabel == '" + expected.getKey() + "' }.voiceId");
            given().queryParam("voice", voiceId)
                    .get("/api/ensembles/{e}/coverage/near-complete", ensemble)
                    .then()
                    .statusCode(200)
                    .body("totalCount", equalTo(expected.getValue()));
        }
    }

    @Test
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    void ensembleWithoutVoices_hasEmptyReports_andAnUnknownOneIsNotFound() {
        given().get("/api/ensembles/{e}/coverage/counts", other)
                .then()
                .statusCode(200)
                .body("total", equalTo(0));
        for (String report : List.of("counts", "gaps", "recommendations", "near-complete")) {
            given().get("/api/ensembles/{e}/coverage/" + report, UUID.randomUUID())
                    .then()
                    .statusCode(404);
        }
    }

    @Test
    @TestSecurity(
            user = "conductor1",
            roles = {},
            augmentors = ConductorRoleAugmentor.class)
    @OidcSecurity(claims = @Claim(key = "sub", value = CONDUCTOR))
    void conductor_getsTheirEnsemblesReports_only() {
        for (String report : List.of("counts", "gaps", "recommendations", "near-complete")) {
            given().get("/api/ensembles/{e}/coverage/" + report, ensemble)
                    .then()
                    .statusCode(200);
            given().get("/api/ensembles/{e}/coverage/" + report, other).then().statusCode(403);
        }
    }
}
