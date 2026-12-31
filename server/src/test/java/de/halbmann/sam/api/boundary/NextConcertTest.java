package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;

import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.ensembles.CreateEnsembleMembership;
import de.halbmann.sam.api.entity.ensembles.CreateEnsembleVoice;
import de.halbmann.sam.api.entity.ensembles.EnsembleRole;
import de.halbmann.sam.api.entity.members.Member;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.ensembles.controller.CoverageSnapshotService;
import de.halbmann.sam.business.ensembles.controller.EnsembleMembershipService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.ensembles.controller.EnsembleVoiceService;
import de.halbmann.sam.business.members.controller.MemberService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * {@code /me/collections/next-concert}: the soonest dated setlist of the caller's ensembles, seen by
 * the read rules; the librarian and the admin get another ensemble's when theirs have none.
 */
@QuarkusTest
class NextConcertTest {

    private static final String MEMBER = "sub-next-concert-member";
    private static final String CONDUCTOR = "sub-next-concert-conductor";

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

    @Inject
    CoverageSnapshotService coverageSnapshotService;

    private final String tag = "NextConcert" + UUID.randomUUID().toString().substring(0, 8);
    private final LocalDate today = LocalDate.now();
    private final List<String> collectionIds = new ArrayList<>();
    private final List<String> memberIds = new ArrayList<>();
    private String own;
    private String other;
    private String sheetId;

    @BeforeEach
    void createData() {
        own = ensemble(tag + " A");
        other = ensemble(tag + " B");
        CreateEnsembleVoice voice = new CreateEnsembleVoice();
        voice.setLabel("Trumpet");
        voice.setRequired(true);
        voice.setMinCount(1);
        voice.setTargetCount(1);
        voice.setMaxCount(1);
        String voiceId = voiceService.addVoice(own, voice).getId().toString();
        seat(MEMBER, EnsembleRole.MEMBER, voiceId);
        seat(CONDUCTOR, EnsembleRole.CONDUCTOR, null);
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(tag);
        sheet.setDuration(Duration.ofMinutes(4));
        sheetId = sheetService.addSheet(sheet).getId().toString();
        // The voice was added first: its background run must not be what the tests rely on
        coverageSnapshotService.compute(own);

        // None of these is a member's next concert
        setlist(own, today.minusDays(1), null, c -> c.setName(tag + " Yesterday"));
        setlist(own, null, null, c -> c.setName(tag + " Undated"));
        setlist(own, today, null, c -> c.setType(CollectionType.FOLDER));
        setlist(own, today, null, c -> c.setVisibility(CollectionVisibility.PRIVATE));
        setlist(own, today.plusDays(1), null, c -> c.setVisibleFrom(today.plusDays(1)));
        collectionService.archive(setlist(own, today, null, c -> c.setName(tag + " Archived")));
        setlist(other, today, LocalTime.MIDNIGHT, c -> {});
    }

    @AfterEach
    void deleteData() {
        collectionIds.forEach(collectionService::delete);
        sheetService.deleteSheet(sheetId);
        memberIds.forEach(memberService::deleteMember);
        List.of(own, other).forEach(ensembleService::deleteEnsemble);
    }

    private String ensemble(String name) {
        CreateEnsemble ensemble = new CreateEnsemble();
        ensemble.setName(name);
        return ensembleService.addEnsemble(ensemble).getId().toString();
    }

    private void seat(String userId, EnsembleRole role, String voiceId) {
        Member member = new Member();
        member.setName(tag + " " + role);
        String memberId = memberService.addMember(member).getId().toString();
        memberIds.add(memberId);
        memberService.linkUser(memberId, userId);
        CreateEnsembleMembership seat = new CreateEnsembleMembership();
        seat.setMemberId(UUID.fromString(memberId));
        seat.setVoiceId(voiceId == null ? null : UUID.fromString(voiceId));
        seat.setRole(role);
        membershipService.addMember(own, seat);
    }

    /** A released setlist with the piece in it, changed by {@code change} before it is saved. */
    private String setlist(String ensemble, LocalDate date, LocalTime start, Consumer<SheetCollection> change) {
        SheetCollection collection = new SheetCollection();
        collection.setName(tag);
        collection.setType(CollectionType.SETLIST);
        collection.setEnsembleId(UUID.fromString(ensemble));
        collection.setVisibility(CollectionVisibility.WHOLE_ENSEMBLE);
        collection.setDate(date);
        collection.setStartTime(start);
        change.accept(collection);
        String id = collectionService.add(collection).getId().toString();
        collectionIds.add(id);
        CreateCollectionItem piece = new CreateCollectionItem();
        piece.setType(CollectionItemType.SHEET);
        piece.setSheetId(UUID.fromString(sheetId));
        collectionService.addItem(id, piece);
        CreateCollectionItem interval = new CreateCollectionItem();
        interval.setType(CollectionItemType.TEXT);
        interval.setTextContent("Interval");
        interval.setDuration(Duration.ofMinutes(20));
        collectionService.addItem(id, interval);
        return id;
    }

    private static ValidatableResponse nextConcert() {
        return given().get("/api/me/collections/next-concert").then();
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void member_getsTheSoonestReleasedSetlistOfTheirEnsemble() {
        nextConcert().statusCode(204);

        String evening = setlist(own, today.plusDays(10), LocalTime.of(19, 30), c -> c.setVenue("Town hall"));
        setlist(own, today.plusDays(10), null, c -> {});
        setlist(own, today.plusDays(30), LocalTime.of(10, 0), c -> {});
        setlist(own, today.plusDays(2), null, c -> c.setVisibility(CollectionVisibility.ADMINS_ONLY));

        nextConcert()
                .statusCode(200)
                .body("collection.id", equalTo(evening))
                .body("collection.venue", equalTo("Town hall"))
                .body("collection.items", hasSize(0))
                .body("ensembleName", equalTo(tag + " A"))
                .body("pieceCount", equalTo(1))
                .body("duration", equalTo("PT24M"))
                .body("endsAt", equalTo("19:54:00"))
                .body("piecesWithoutDuration", equalTo(0))
                // How well it is covered is for those who plan it
                .body("incompletePieces", nullValue());
    }

    @Test
    @TestSecurity(
            user = "conductor1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = CONDUCTOR))
    void conductor_alsoGetsOneNotReleasedYet_withItsCoverage() {
        String planned = setlist(own, today, null, c -> c.setVisibility(CollectionVisibility.ADMINS_ONLY));

        nextConcert()
                .statusCode(200)
                .body("collection.id", equalTo(planned))
                .body("collection.visibility", equalTo("ADMINS_ONLY"))
                .body("incompletePieces", equalTo(1));
    }

    @Test
    @TestSecurity(
            user = "conductor1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = CONDUCTOR))
    void conductor_getsNoneOutsideItsVisibilityWindow() {
        assertWindowIsKept();
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER))
    void memberWithFullArchiveAccess_getsNoneOutsideItsVisibilityWindow() {
        String memberId = memberIds.getFirst();
        Member member = memberService.getMember(memberId);
        member.setFullArchiveAccess(true);
        memberService.updateMember(memberId, member);

        assertWindowIsKept();
    }

    /** Reading the whole archive doesn't make a hidden concert the next one. */
    private void assertWindowIsKept() {
        // The one of tomorrow is visible from tomorrow on
        nextConcert().statusCode(204);

        setlist(own, today.plusDays(2), null, c -> c.setVisibleUntil(today.minusDays(1)));
        String visible = setlist(own, today.plusDays(30), null, c -> {});

        nextConcert().statusCode(200).body("collection.id", equalTo(visible));
    }

    @Test
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    @OidcSecurity(claims = @Claim(key = "sub", value = "sub-next-concert-no-seat"))
    void librarianWithoutSeat_getsAnyEnsembles() {
        nextConcert()
                .statusCode(200)
                .body("collection.date", equalTo(today.toString()))
                .body("ensembleName", equalTo(tag + " B"))
                // An ensemble without voices has no coverage
                .body("incompletePieces", nullValue());
    }

    @Test
    @TestSecurity(
            user = "musician2",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = "sub-next-concert-no-seat"))
    void loginWithoutSeat_getsNone() {
        nextConcert().statusCode(204);
    }

    @Test
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    void venue_isSavedChangedAndLimited() {
        String id = collectionIds.getFirst();
        for (String venue : List.of("Town hall", "x".repeat(255))) {
            putVenue(id, venue).statusCode(204);
            given().get("/api/sheet-collections/{id}", id).then().body("venue", equalTo(venue));
        }
        putVenue(id, "x".repeat(256)).statusCode(400);
    }

    private ValidatableResponse putVenue(String id, String venue) {
        return given().contentType(ContentType.JSON)
                .body(Map.of("name", "Venue", "type", "SETLIST", "ensembleId", own, "venue", venue))
                .put("/api/sheet-collections/{id}", id)
                .then();
    }
}
