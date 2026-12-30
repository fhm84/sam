package de.halbmann.sam.business.home;

import de.halbmann.sam.api.entity.eventlog.EventType;
import de.halbmann.sam.api.entity.home.ActivityEntry;
import de.halbmann.sam.api.entity.home.ActivityType;
import de.halbmann.sam.api.entity.home.InboxStats;
import de.halbmann.sam.business.documents.boundary.DocumentRepository;
import de.halbmann.sam.business.ensembles.boundary.EnsembleRepository;
import de.halbmann.sam.business.ensembles.controller.MembershipLog;
import de.halbmann.sam.business.eventlog.boundary.EventLogRepository;
import de.halbmann.sam.business.eventlog.entity.EventLogEntity;
import de.halbmann.sam.business.members.boundary.MemberRepository;
import de.halbmann.sam.business.sheets.boundary.InstrumentationRepository;
import de.halbmann.sam.business.sheets.boundary.SheetReader;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.security.SheetAccessPolicy;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/** The music librarian's inbox: what waits, and what happened in the archive lately. */
@ApplicationScoped
@Transactional
public class HomeService {

    private static final int NEW_SHEET_DAYS = 7;

    private static final int ACTIVITY_DAYS = 30;

    private static final int MAX_ENTRIES = 10;

    /**
     * The only events that go into the activity. Downloads, exports and share links stay with the
     * admin: they show what single members do.
     */
    private static final Map<EventType, ActivityType> SHOWN_EVENTS = Map.of(
            EventType.DOCUMENT_CLASSIFICATION_APPLIED, ActivityType.DOCUMENTS_CLASSIFIED,
            EventType.MEMBER_JOINED, ActivityType.MEMBERS_JOINED,
            EventType.MEMBER_LEFT, ActivityType.MEMBERS_LEFT);

    @Inject
    SheetAccessPolicy sheetAccessPolicy;

    @Inject
    DocumentRepository documentRepository;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    InstrumentationRepository instrumentationRepository;

    @Inject
    EventLogRepository eventLogRepository;

    @Inject
    MemberRepository memberRepository;

    @Inject
    EnsembleRepository ensembleRepository;

    /** One thing that happened; {@code entityId} is the sheet or member, {@code null} if unknown. */
    private record Happening(ActivityType type, OffsetDateTime at, UUID entityId, UUID ensembleId) {}

    /** What makes one entry of several happenings. */
    private record Group(ActivityType type, LocalDate day, UUID ensembleId) {}

    public InboxStats inboxStats() {
        var locations = instrumentationRepository.countLocations();
        InboxStats stats = new InboxStats();
        stats.setUnassignedDocuments(documentRepository.countUnlinked());
        stats.setNewSheets(sheetRepository
                .findAddedSince(daysAgo(NEW_SHEET_DAYS), sheetAccessPolicy.reader())
                .size());
        stats.setPartsWithoutLocation(locations.known() == 0 ? null : locations.missing());
        return stats;
    }

    public List<ActivityEntry> activity() {
        SheetReader reader = sheetAccessPolicy.reader();
        List<Happening> happenings = new ArrayList<>();
        sheetRepository
                .findAddedSince(daysAgo(ACTIVITY_DAYS), reader)
                .forEach(sheet -> happenings.add(new Happening(
                        ActivityType.SHEETS_ADDED, sheet.created().atOffset(ZoneOffset.UTC), sheet.id(), null)));
        eventLogRepository
                .findSince(SHOWN_EVENTS.keySet(), daysAgo(ACTIVITY_DAYS))
                .forEach(event -> happenings.add(toHappening(event)));

        // Newest first, so each group stands where its newest happening is
        return happenings.stream()
                .sorted(Comparator.comparing(Happening::at).reversed())
                .collect(Collectors.groupingBy(HomeService::groupOf, LinkedHashMap::new, Collectors.toList()))
                .entrySet()
                .stream()
                .limit(MAX_ENTRIES)
                .map(group -> toEntry(group.getKey(), group.getValue(), reader))
                .toList();
    }

    private static OffsetDateTime daysAgo(final int days) {
        return OffsetDateTime.now().minusDays(days);
    }

    private static Happening toHappening(final EventLogEntity event) {
        ActivityType type = SHOWN_EVENTS.get(event.getEventType());
        return type == ActivityType.DOCUMENTS_CLASSIFIED
                ? new Happening(type, event.getOccurredAt(), idIn(event, "sheetId"), null)
                : new Happening(
                        type, event.getOccurredAt(), event.getEntityId(), idIn(event, MembershipLog.ENSEMBLE_ID));
    }

    /** An ID in the event's details; {@code null} if it has none (the log stores "" for no sheet). */
    private static UUID idIn(final EventLogEntity event, final String key) {
        Object id = event.getMetadata() == null ? null : event.getMetadata().get(key);
        return id == null || id.toString().isEmpty() ? null : UUID.fromString(id.toString());
    }

    private static Group groupOf(final Happening happening) {
        return new Group(
                happening.type(),
                happening.at().atZoneSameInstant(ZoneId.systemDefault()).toLocalDate(),
                happening.ensembleId());
    }

    private ActivityEntry toEntry(final Group group, final List<Happening> happenings, final SheetReader reader) {
        ActivityEntry entry = new ActivityEntry();
        entry.setType(group.type());
        entry.setDay(group.day());
        entry.setEnsembleId(group.ensembleId());
        if (group.ensembleId() != null) {
            ensembleRepository
                    .findByIdOptional(group.ensembleId())
                    .ifPresent(ensemble -> entry.setEnsembleName(ensemble.getName()));
        }
        boolean members = group.type() == ActivityType.MEMBERS_JOINED || group.type() == ActivityType.MEMBERS_LEFT;
        Set<UUID> entities = happenings.stream()
                .map(Happening::entityId)
                .filter(id -> id != null)
                .collect(Collectors.toSet());
        // Someone who joined, left and joined again on one day is one member
        entry.setCount(members ? entities.size() : happenings.size());
        if (entities.size() == 1) {
            UUID id = entities.iterator().next();
            var name = members
                    ? memberRepository
                            .findByIdOptional(id)
                            .map(member -> member.getPerson().getName())
                    : sheetRepository.findTitle(id, reader);
            name.ifPresent(found -> {
                entry.setEntityId(id);
                entry.setName(found);
            });
        }
        return entry;
    }
}
