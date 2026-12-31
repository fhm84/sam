package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;

import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.ensembles.CreateEnsembleMembership;
import de.halbmann.sam.api.entity.ensembles.CreateEnsembleVoice;
import de.halbmann.sam.api.entity.ensembles.Ensemble;
import de.halbmann.sam.api.entity.ensembles.EnsembleRole;
import de.halbmann.sam.api.entity.members.Member;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.ensembles.controller.EnsembleMembershipService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.ensembles.controller.EnsembleVoiceService;
import de.halbmann.sam.business.members.controller.MemberService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import jakarta.inject.Inject;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * The member home's collections (access model task 17): {@code /me/collections} lists the
 * collections released to the ensembles of the caller's active seats, inside their visibility
 * window, upcoming dates first; with the trial collection marked and new pieces counted.
 */
@QuarkusTest
class MyCollectionsTest {

    private static final String MEMBER = "sub-my-collections-member";

    @Inject
    SheetCollectionService collectionService;

    @Inject
    SheetService sheetService;

    @Inject
    EnsembleService ensembleService;

    @Inject
    EnsembleVoiceService voiceService;

    @Inject
    EnsembleMembershipService membershipService;

    @Inject
    MemberService memberService;

    private final String tag = "MyCollections" + UUID.randomUUID().toString().substring(0, 8);
    private final List<String> collectionIds = new ArrayList<>();
    private final List<String> ensembleIds = new ArrayList<>();
    private String memberId;
    private String sheetId;
    private String upcoming;
    private String undated;
    private String past;
    private String trial;

    @BeforeEach
    void createData() {
        String own = ensemble(tag + " A");
        String other = ensemble(tag + " B");
        CreateEnsembleVoice voice = new CreateEnsembleVoice();
        voice.setLabel("Trumpet");
        voice.setMinCount(1);
        voice.setTargetCount(1);
        voice.setMaxCount(1);
        String voiceId = voiceService.addVoice(own, voice).getId().toString();
        Member member = new Member();
        member.setName(tag);
        memberId = memberService.addMember(member).getId().toString();
        memberService.linkUser(memberId, MEMBER);
        CreateEnsembleMembership seat = new CreateEnsembleMembership();
        seat.setMemberId(UUID.fromString(memberId));
        seat.setVoiceId(UUID.fromString(voiceId));
        seat.setRole(EnsembleRole.MEMBER);
        membershipService.addMember(own, seat);

        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(tag);
        sheetId = sheetService.addSheet(sheet).getId().toString();

        LocalDate today = LocalDate.now();
        upcoming =
                collection(own, tag + " Concert", CollectionVisibility.WHOLE_ENSEMBLE, today.plusDays(10), null, null);
        undated = collection(own, tag + " A Repertoire", CollectionVisibility.WHOLE_ENSEMBLE, null, null, null);
        past = collection(
                own, tag + " B Last concert", CollectionVisibility.WHOLE_ENSEMBLE, today.minusDays(30), null, null);
        trial = collection(own, tag + " C Zum Anspielen", CollectionVisibility.WHOLE_ENSEMBLE, null, null, null);
        Ensemble withTrial = ensembleService.getEnsemble(own);
        withTrial.setTrialCollectionId(UUID.fromString(trial));
        ensembleService.updateEnsemble(own, withTrial);
        // Not the member's to see on their home page
        collection(own, tag + " Draft", CollectionVisibility.ADMINS_ONLY, null, null, null);
        collection(own, tag + " Not yet", CollectionVisibility.WHOLE_ENSEMBLE, null, today.plusDays(1), null);
        collection(own, tag + " Over", CollectionVisibility.WHOLE_ENSEMBLE, null, null, today.minusDays(1));
        collectionService.archive(
                collection(own, tag + " Archived", CollectionVisibility.WHOLE_ENSEMBLE, today.plusDays(5), null, null));
        collection(other, tag + " Other band", CollectionVisibility.WHOLE_ENSEMBLE, null, null, null);
    }

    @AfterEach
    void deleteData() {
        ensembleIds.forEach(id -> {
            Ensemble ensemble = ensembleService.getEnsemble(id);
            ensemble.setTrialCollectionId(null);
            ensembleService.updateEnsemble(id, ensemble);
        });
        collectionIds.forEach(collectionService::delete);
        sheetService.deleteSheet(sheetId);
        memberService.deleteMember(memberId);
        ensembleIds.forEach(ensembleService::deleteEnsemble);
    }

    private String ensemble(String name) {
        CreateEnsemble ensemble = new CreateEnsemble();
        ensemble.setName(name);
        String id = ensembleService.addEnsemble(ensemble).getId().toString();
        ensembleIds.add(id);
        return id;
    }

    private String collection(
            String ensemble,
            String name,
            CollectionVisibility visibility,
            LocalDate date,
            LocalDate visibleFrom,
            LocalDate visibleUntil) {
        SheetCollection collection = new SheetCollection();
        collection.setName(name);
        collection.setEnsembleId(UUID.fromString(ensemble));
        collection.setVisibility(visibility);
        collection.setDate(date);
        collection.setVisibleFrom(visibleFrom);
        collection.setVisibleUntil(visibleUntil);
        String id = collectionService.add(collection).getId().toString();
        collectionIds.add(id);
        CreateCollectionItem item = new CreateCollectionItem();
        item.setType(CollectionItemType.SHEET);
        item.setSheetId(UUID.fromString(sheetId));
        collectionService.addItem(id, item);
        return id;
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_getsTheCollectionsReleasedToTheirEnsemble_upcomingFirst() {
        given().get("/api/me/collections")
                .then()
                .statusCode(200)
                // Upcoming by date, then the rest by name
                .body("collection.id", contains(upcoming, undated, past, trial))
                .body("find { it.collection.id == '" + trial + "' }.trial", equalTo(true))
                .body("find { it.collection.id == '" + upcoming + "' }.trial", equalTo(false))
                .body("find { it.collection.id == '" + upcoming + "' }.ensembleName", equalTo(tag + " A"))
                .body("find { it.collection.id == '" + trial + "' }.pieceCount", equalTo(1))
                // Added just now: new
                .body("find { it.collection.id == '" + trial + "' }.newPieceCount", equalTo(1));
    }

    @Test
    @TestSecurity(
            user = "admin1",
            roles = {"admin"})
    @OidcSecurity(claims = @Claim(key = "sub", value = "sub-my-collections-no-seat"))
    void loginWithoutSeat_getsNone() {
        given().get("/api/me/collections").then().statusCode(200).body("$", empty());
    }
}
