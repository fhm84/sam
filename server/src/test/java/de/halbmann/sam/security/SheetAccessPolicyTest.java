package de.halbmann.sam.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.api.boundary.ObjectMother;
import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.ensembles.CreateEnsembleMembership;
import de.halbmann.sam.api.entity.ensembles.EnsembleRole;
import de.halbmann.sam.api.entity.members.Member;
import de.halbmann.sam.api.entity.members.MembershipStatus;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.ensembles.controller.EnsembleMembershipService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.members.controller.MemberService;
import de.halbmann.sam.business.sheets.boundary.SheetReader;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import jakarta.inject.Inject;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Which sheets a caller reads (ADR-0021): their seats come from the member linked to the login,
 * and with {@code sam.access.released-only} on, a member without a whole-archive role reads only
 * the sheets in collections released to their ensembles. Test data is created through the
 * services, independent of the caller.
 */
@QuarkusTest
class SheetAccessPolicyTest {

    private static final String MEMBER_SUB = "sub-access-member";

    @Inject
    AccessContext access;

    @Inject
    SheetAccessPolicy policy;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    SheetService sheetService;

    @Inject
    SheetCollectionService collectionService;

    @Inject
    de.halbmann.sam.business.collections.boundary.SheetCollectionRepository collectionRepository;

    @Inject
    EnsembleService ensembleService;

    @Inject
    EnsembleMembershipService membershipService;

    @Inject
    MemberService memberService;

    @Inject
    de.halbmann.sam.api.boundary.TestInstruments testInstruments;

    private final String tag = "Access " + UUID.randomUUID();
    private final List<String> sheets = new ArrayList<>();
    private final List<String> collections = new ArrayList<>();
    private UUID ownEnsemble;
    private UUID otherEnsemble;
    private String memberId;

    @BeforeEach
    void createData() {
        ownEnsemble = createEnsemble("own");
        otherEnsemble = createEnsemble("other");
        Member member = new Member();
        member.setName(tag);
        memberId = memberService.addMember(member).getId().toString();
        memberService.linkUser(memberId, MEMBER_SUB);
    }

    @AfterEach
    void deleteData() {
        collections.forEach(collectionService::delete);
        sheets.forEach(sheetService::deleteSheet);
        memberService.deleteMember(memberId);
        ensembleService.deleteEnsemble(ownEnsemble.toString());
        ensembleService.deleteEnsemble(otherEnsemble.toString());
    }

    private UUID createEnsemble(String name) {
        CreateEnsemble ensemble = new CreateEnsemble();
        ensemble.setName(tag + " " + name);
        return ensembleService.addEnsemble(ensemble).getId();
    }

    private void seat(UUID ensemble, EnsembleRole role) {
        seat(ensemble, role, null);
    }

    private void seat(UUID ensemble, EnsembleRole role, LocalDate activeUntil) {
        CreateEnsembleMembership seat = new CreateEnsembleMembership();
        seat.setMemberId(UUID.fromString(memberId));
        seat.setRole(role);
        if (role == EnsembleRole.SUBSTITUTE || role == EnsembleRole.GUEST) {
            // Substitute and guest seats need an instrument
            seat.setInstrumentId(testInstruments.ensure("ACCESS_TEST_INSTRUMENT", "Access Test Instrument"));
        }
        seat.setActiveUntil(activeUntil);
        membershipService.addMember(ensemble.toString(), seat);
    }

    private void grantFullArchive() {
        Member member = memberService.getMember(memberId);
        member.setFullArchiveAccess(true);
        memberService.updateMember(memberId, member);
    }

    private UUID sheet() {
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(tag + " " + sheets.size());
        String id = sheetService.addSheet(sheet).getId().toString();
        sheets.add(id);
        return UUID.fromString(id);
    }

    /** A new sheet in a new collection of {@code ensemble} with this visibility. */
    private UUID sheetIn(UUID ensemble, CollectionVisibility visibility) {
        SheetCollection collection = new SheetCollection();
        collection.setName(tag + " collection " + collections.size());
        collection.setEnsembleId(ensemble);
        collection.setVisibility(visibility);
        String collectionId = collectionService.add(collection).getId().toString();
        collections.add(collectionId);
        UUID sheet = sheet();
        CreateCollectionItem item = new CreateCollectionItem();
        item.setType(CollectionItemType.SHEET);
        item.setSheetId(sheet);
        collectionService.addItem(collectionId, item);
        return sheet;
    }

    private boolean readable(UUID sheet, SheetReader reader) {
        return sheetRepository.isReadable(sheet, reader);
    }

    /** The policy with the switch on; the injected one has it off, as configured. */
    private SheetAccessPolicy releasedOnly() {
        SheetAccessPolicy switchedOn = new SheetAccessPolicy();
        switchedOn.access = access;
        switchedOn.releasedOnly = true;
        return switchedOn;
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER_SUB))
    void member_readsOnlyWhatIsReleasedToTheirEnsemble() {
        seat(ownEnsemble, EnsembleRole.MEMBER);
        UUID released = sheetIn(ownEnsemble, CollectionVisibility.WHOLE_ENSEMBLE);
        UUID notReleased = sheetIn(ownEnsemble, null);
        UUID librariansOnly = sheetIn(ownEnsemble, CollectionVisibility.ADMINS_ONLY);
        UUID draft = sheetIn(ownEnsemble, CollectionVisibility.PRIVATE);
        UUID otherBand = sheetIn(otherEnsemble, CollectionVisibility.WHOLE_ENSEMBLE);
        UUID inNoCollection = sheet();

        assertEquals(List.of(new Seat(ownEnsemble, EnsembleRole.MEMBER, null, List.of())), access.seats());
        assertFalse(access.readsWholeArchive());
        SheetReader reader = releasedOnly().reader();
        assertEquals(SheetReader.releasedTo(Set.of(ownEnsemble), LocalDate.now()), reader);
        assertTrue(readable(released, reader));
        for (UUID hidden : List.of(notReleased, librariansOnly, draft, otherBand, inNoCollection)) {
            assertFalse(readable(hidden, reader), "hidden sheet readable");
        }
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER_SUB))
    void switchOff_everyoneReadsTheWholeArchive() {
        seat(ownEnsemble, EnsembleRole.MEMBER);
        UUID inNoCollection = sheet();

        assertEquals(SheetReader.WHOLE_ARCHIVE, policy.reader());
        assertTrue(readable(inNoCollection, policy.reader()));
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER_SUB))
    void conductor_readsTheWholeArchive() {
        seat(ownEnsemble, EnsembleRole.CONDUCTOR);

        assertTrue(access.isConductor());
        assertEquals(SheetReader.WHOLE_ARCHIVE, releasedOnly().reader());
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER_SUB))
    void formerMember_hasNoSeats_andReadsNothing() {
        seat(ownEnsemble, EnsembleRole.MEMBER);
        Member former = memberService.getMember(memberId);
        former.setStatus(MembershipStatus.FORMER);
        memberService.updateMember(memberId, former);
        UUID released = sheetIn(ownEnsemble, CollectionVisibility.WHOLE_ENSEMBLE);

        assertFalse(access.hasActiveSeat());
        assertFalse(readable(released, releasedOnly().reader()));
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER_SUB))
    void pausedMember_hasNoActiveSeats_untilActiveAgain() {
        seat(ownEnsemble, EnsembleRole.MEMBER);
        Member member = memberService.getMember(memberId);
        member.setStatus(MembershipStatus.PAUSED);
        memberService.updateMember(memberId, member);
        UUID released = sheetIn(ownEnsemble, CollectionVisibility.WHOLE_ENSEMBLE);

        assertFalse(access.hasActiveSeat());
        assertFalse(readable(released, releasedOnly().reader()));
    }

    @Test
    @TestSecurity(
            user = "musician2",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = "sub-access-unlinked"))
    void loginWithoutMember_readsNothing() {
        seat(ownEnsemble, EnsembleRole.MEMBER);
        UUID released = sheetIn(ownEnsemble, CollectionVisibility.WHOLE_ENSEMBLE);

        assertTrue(access.seats().isEmpty());
        assertFalse(readable(released, releasedOnly().reader()));
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER_SUB))
    void seatEndingToday_counts_seatEndedYesterday_doesNot() {
        seat(ownEnsemble, EnsembleRole.SUBSTITUTE, LocalDate.now());
        seat(otherEnsemble, EnsembleRole.SUBSTITUTE, LocalDate.now().minusDays(1));

        assertEquals(Set.of(ownEnsemble), access.ensembleIds());
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER_SUB))
    void fullArchiveAccess_readsTheWholeArchive() {
        seat(ownEnsemble, EnsembleRole.MEMBER);
        grantFullArchive();

        assertTrue(access.hasFullArchiveAccess());
        assertEquals(SheetReader.WHOLE_ARCHIVE, releasedOnly().reader());
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER_SUB))
    void fullArchiveAccess_withoutAnActiveSeat_readsNothing() {
        seat(ownEnsemble, EnsembleRole.MEMBER, LocalDate.now().minusDays(1));
        grantFullArchive();

        assertFalse(access.hasFullArchiveAccess());
        assertEquals(
                SheetReader.releasedTo(Set.of(), LocalDate.now()),
                releasedOnly().reader());
    }

    @Test
    void outsideARequest_failsInsteadOfReadingEverything() throws Exception {
        SheetAccessPolicy switchedOn = releasedOnly();
        // A thread of its own has no request context, like a background job
        var outcome = CompletableFuture.supplyAsync(() -> {
                    try {
                        return switchedOn.reader();
                    } catch (IllegalStateException e) {
                        return null;
                    }
                })
                .get();
        assertNull(outcome);
    }

    @Test
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    void librarian_readsTheWholeArchive_withoutASeat() {
        assertEquals(SheetReader.WHOLE_ARCHIVE, releasedOnly().reader());
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = MEMBER_SUB))
    void member_readsAReleasedSheet_onlyWithinTheCollectionsWindow() {
        seat(ownEnsemble, EnsembleRole.MEMBER);
        UUID current = sheetIn(ownEnsemble, CollectionVisibility.WHOLE_ENSEMBLE);
        UUID over = sheetIn(ownEnsemble, CollectionVisibility.WHOLE_ENSEMBLE);
        LocalDate today = LocalDate.now();
        windowOfLastCollection(null, today.minusDays(1));
        SheetReader reader = releasedOnly().reader();

        assertTrue(readable(current, reader));
        assertFalse(readable(over, reader));
        assertFalse(readable(over, SheetReader.releasedTo(Set.of(ownEnsemble), today)));
        assertTrue(readable(over, SheetReader.releasedTo(Set.of(ownEnsemble), today.minusDays(1))));
    }

    private void windowOfLastCollection(LocalDate from, LocalDate until) {
        String id = collections.get(collections.size() - 1);
        io.quarkus.narayana.jta.QuarkusTransaction.requiringNew().run(() -> {
            var collection = collectionRepository.findById(UUID.fromString(id));
            collection.setVisibleFrom(from);
            collection.setVisibleUntil(until);
        });
    }
}
