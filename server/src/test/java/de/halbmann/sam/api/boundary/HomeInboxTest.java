package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.ensembles.CreateEnsembleMembership;
import de.halbmann.sam.api.entity.ensembles.CreateEnsembleVoice;
import de.halbmann.sam.api.entity.eventlog.EventType;
import de.halbmann.sam.api.entity.home.ActivityEntry;
import de.halbmann.sam.api.entity.home.ActivityType;
import de.halbmann.sam.api.entity.home.InboxStats;
import de.halbmann.sam.api.entity.instruments.CreateInstrument;
import de.halbmann.sam.api.entity.instruments.InstrumentTransposing;
import de.halbmann.sam.api.entity.members.Member;
import de.halbmann.sam.api.entity.members.MembershipStatus;
import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.ensembles.controller.EnsembleMembershipService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.ensembles.controller.EnsembleVoiceService;
import de.halbmann.sam.business.eventlog.controller.EventLogService;
import de.halbmann.sam.business.instruments.controller.InstrumentService;
import de.halbmann.sam.business.members.controller.MemberService;
import de.halbmann.sam.business.sheets.controller.InstrumentationService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The librarian's inbox: what waits, and what happened lately, without who did it. */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class HomeInboxTest {

    @Inject
    EntityManager entityManager;

    @Inject
    EnsembleService ensembleService;

    @Inject
    EnsembleVoiceService voiceService;

    @Inject
    EnsembleMembershipService membershipService;

    @Inject
    MemberService memberService;

    @Inject
    SheetService sheetService;

    @Inject
    InstrumentService instrumentService;

    @Inject
    InstrumentationService instrumentationService;

    @Inject
    EventLogService eventLogService;

    private final String tag = UUID.randomUUID().toString().substring(0, 8);
    private final List<String> members = new ArrayList<>();
    private final List<String> sheets = new ArrayList<>();
    private String ensemble;

    @BeforeEach
    void startWithoutActivity() {
        // Other tests' sheets and events would share the entries of today
        QuarkusTransaction.requiringNew().run(() -> {
            entityManager
                    .createNativeQuery("update sheets set created = created - interval '60 days'"
                            + " where created > now() - interval '31 days'")
                    .executeUpdate();
            entityManager
                    .createNativeQuery("delete from event_log where eventtype in"
                            + " ('MEMBER_JOINED', 'MEMBER_LEFT', 'DOCUMENT_CLASSIFICATION_APPLIED')")
                    .executeUpdate();
        });
        CreateEnsemble create = new CreateEnsemble();
        create.setName("Band " + tag);
        ensemble = ensembleService.addEnsemble(create).getId().toString();
    }

    @AfterEach
    void deleteData() {
        members.forEach(memberService::deleteMember);
        sheets.forEach(sheetService::deleteSheet);
        ensembleService.deleteEnsemble(ensemble);
    }

    @Test
    void joining_isTheFirstSeat_leavingTheLastOne() {
        String member = member("Anna");
        String first = seat(member);
        CreateEnsembleVoice voice = new CreateEnsembleVoice();
        voice.setLabel("Tuba");
        voice.setTargetCount(1);
        voice.setMaxCount(1);
        String second = seat(member, voiceService.addVoice(ensemble, voice).getId());

        ActivityEntry joined = only(ActivityType.MEMBERS_JOINED);
        assertEquals("Anna " + tag, joined.getName());
        assertEquals(member, joined.getEntityId().toString());
        assertEquals("Band " + tag, joined.getEnsembleName());
        assertEquals(LocalDate.now(), joined.getDay());
        assertEquals(1, events(EventType.MEMBER_JOINED, member));

        membershipService.deleteMember(ensemble, first);
        assertEquals(0, events(EventType.MEMBER_LEFT, member));
        membershipService.deleteMember(ensemble, second);
        assertEquals(1, events(EventType.MEMBER_LEFT, member));
        assertEquals("Anna " + tag, only(ActivityType.MEMBERS_LEFT).getName());
    }

    @Test
    void leavingTheBand_leavesItsEnsembles_untilTheMemberIsBack() {
        String member = member("Ben");
        String seat = seat(member);

        status(member, "Ben", MembershipStatus.PAUSED);
        assertEquals(0, events(EventType.MEMBER_LEFT, member));
        status(member, "Ben", MembershipStatus.FORMER);
        status(member, "Ben", MembershipStatus.FORMER);
        assertEquals(1, events(EventType.MEMBER_LEFT, member));

        status(member, "Ben", MembershipStatus.ACTIVE);
        assertEquals(2, events(EventType.MEMBER_JOINED, member));

        status(member, "Ben", MembershipStatus.FORMER);
        membershipService.deleteMember(ensemble, seat);
        assertEquals(2, events(EventType.MEMBER_LEFT, member), "a former member's seat is only tidied up");
    }

    @Test
    void severalOnOneDay_areOneEntryWithoutNames() {
        seat(member("Anna"));
        seat(member("Ben"));

        ActivityEntry joined = only(ActivityType.MEMBERS_JOINED);
        assertEquals(2, joined.getCount());
        assertNull(joined.getName());
        assertNull(joined.getEntityId());
    }

    @Test
    void erasingAMember_removesWhatTheLogSaysAboutThem() {
        String member = member("Carla");
        seat(member);

        memberService.deleteMember(member);
        members.clear();

        assertEquals(0, events(EventType.MEMBER_JOINED, member));
        assertEquals(0, events(EventType.MEMBER_LEFT, member));
    }

    @Test
    void newSheets_areCountedAndListed_oldOnesNot() {
        assertEquals(0, stats().getNewSheets());
        String sheet = sheet("March");
        assertEquals(1, stats().getNewSheets());
        assertEquals("March " + tag, only(ActivityType.SHEETS_ADDED).getName());

        sheet("Waltz");
        assertEquals(2, only(ActivityType.SHEETS_ADDED).getCount());

        age(sheet, 8);
        assertEquals(1, stats().getNewSheets());
        assertEquals(
                List.of("Waltz " + tag, "March " + tag),
                Arrays.stream(activity()).map(ActivityEntry::getName).toList(),
                "one entry per day, the newest first");

        age(sheet, 30);
        assertEquals("Waltz " + tag, only(ActivityType.SHEETS_ADDED).getName());
    }

    @Test
    void appliedClassification_namesItsSheet_whileThereIsOne() {
        String sheet = sheet("March");
        classified(sheet);
        ActivityEntry entry = only(ActivityType.DOCUMENTS_CLASSIFIED);
        assertEquals("March " + tag, entry.getName());
        assertEquals(sheet, entry.getEntityId().toString());

        classified(sheet);
        entry = only(ActivityType.DOCUMENTS_CLASSIFIED);
        assertEquals(2, entry.getCount());
        assertEquals("March " + tag, entry.getName(), "two documents of one sheet");

        sheetService.deleteSheet(sheet);
        sheets.clear();
        classified("");
        entry = only(ActivityType.DOCUMENTS_CLASSIFIED);
        assertEquals(3, entry.getCount());
        assertNull(entry.getName());
        assertNull(entry.getEntityId());
    }

    @Test
    void downloadsAndShares_stayWithTheAdmin() {
        String sheet = sheet("March");
        for (EventType type : List.of(
                EventType.DOCUMENT_DOWNLOAD,
                EventType.SHEET_EXPORT,
                EventType.SHARE_CREATED,
                EventType.SHARE_ACCESSED)) {
            eventLogService.log(type, "sheet", UUID.fromString(sheet), Map.of());
        }

        only(ActivityType.SHEETS_ADDED);
        assertEquals(1, activity().length);
        String body = given().get("/api/home/activity").asString();
        assertFalse(body.contains("librarian1"), body);
    }

    @Test
    void missingLocations_countOnlyOnceTheArchiveUsesThem() {
        // Other tests' parts may have a location
        QuarkusTransaction.requiringNew()
                .run(() -> entityManager
                        .createNativeQuery("update instrumentations set physicallocation = null")
                        .executeUpdate());
        CreateInstrument instrument = new CreateInstrument();
        instrument.setId("INBOX_" + tag);
        instrument.setName("Inbox " + tag);
        instrument.setTransposition(InstrumentTransposing.C);
        instrumentService.addInstrument(instrument);
        String instrumentId = instrument.getId();
        String sheet = sheet("March");
        part(sheet, instrumentId, "1", " ");
        assertNull(stats().getPartsWithoutLocation());

        part(sheet, instrumentId, "2", "Cabinet A");
        Long missing = stats().getPartsWithoutLocation();
        assertNotNull(missing);
        assertTrue(missing >= 1);
        part(sheet, instrumentId, "3", null);
        assertEquals(missing + 1, stats().getPartsWithoutLocation());

        sheetService.deleteSheet(sheet);
        sheets.clear();
        instrumentService.deleteInstrument(instrumentId);
    }

    // ── Helpers ─────────────────────────────────────────────────────────────────

    private static InboxStats stats() {
        return given().get("/api/home/inbox-stats")
                .then()
                .statusCode(200)
                .extract()
                .as(InboxStats.class);
    }

    private static ActivityEntry[] activity() {
        return given().get("/api/home/activity")
                .then()
                .statusCode(200)
                .extract()
                .as(ActivityEntry[].class);
    }

    private static ActivityEntry only(ActivityType type) {
        List<ActivityEntry> entries = Arrays.stream(activity())
                .filter(entry -> entry.getType() == type)
                .toList();
        assertEquals(1, entries.size(), () -> type + " in " + entries);
        return entries.getFirst();
    }

    private String member(String name) {
        Member member = new Member();
        member.setName(name + " " + tag);
        String id = memberService.addMember(member).getId().toString();
        members.add(id);
        return id;
    }

    private void status(String memberId, String name, MembershipStatus status) {
        Member member = new Member();
        member.setName(name + " " + tag);
        member.setStatus(status);
        memberService.updateMember(memberId, member);
    }

    private String seat(String memberId) {
        return seat(memberId, null);
    }

    private String seat(String memberId, UUID voiceId) {
        CreateEnsembleMembership seat = new CreateEnsembleMembership();
        seat.setVoiceId(voiceId);
        seat.setMemberId(UUID.fromString(memberId));
        return membershipService.addMember(ensemble, seat).getId().toString();
    }

    private String sheet(String title) {
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(title + " " + tag);
        String id = sheetService.addSheet(sheet).getId().toString();
        sheets.add(id);
        return id;
    }

    private void part(String sheet, String instrument, String label, String location) {
        CreateInstrumentation part = new CreateInstrumentation();
        part.setInstrumentId(instrument);
        part.setPartLabel(label);
        part.setPhysicalLocation(location);
        instrumentationService.addInstrumentation(sheet, part);
    }

    private void classified(String sheetId) {
        eventLogService.log(
                EventType.DOCUMENT_CLASSIFICATION_APPLIED, "document", UUID.randomUUID(), Map.of("sheetId", sheetId));
    }

    private void age(String sheetId, int days) {
        QuarkusTransaction.requiringNew()
                .run(() -> entityManager
                        .createNativeQuery("update sheets set created = created - make_interval(days => :days)"
                                + " where id = cast(:id as uuid)")
                        .setParameter("days", days)
                        .setParameter("id", sheetId)
                        .executeUpdate());
    }

    private long events(EventType type, String memberId) {
        return ((Number) entityManager
                        .createNativeQuery("select count(*) from event_log where eventtype = :type"
                                + " and entitytype = 'member' and entityid = cast(:id as uuid)")
                        .setParameter("type", type.name())
                        .setParameter("id", memberId)
                        .getSingleResult())
                .longValue();
    }
}
