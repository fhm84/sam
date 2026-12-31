package de.halbmann.sam.business.collections.boundary;

import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.collections.entity.SheetCollectionEntity;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Which collections a reader sees with released-only reading on (ADR-0021), through the list query
 * ({@link CollectionReader#condition}); every case also checks that {@link CollectionReader#maySee}
 * says the same for each collection.
 */
@QuarkusTest
class CollectionReaderTest {

    private static final String READER = "sub-collection-reader";
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 1);

    @Inject
    SheetCollectionRepository repository;

    @Inject
    SheetCollectionService collectionService;

    @Inject
    EnsembleService ensembleService;

    private final String tag = "Reader " + UUID.randomUUID();
    private final List<String> collections = new ArrayList<>();
    private UUID own;
    private UUID other;

    private String ownReleased;
    private String otherReleased;
    private String ownNotReleased;
    private String otherNotReleased;
    private String myDraft;
    private String someoneElsesDraft;

    @BeforeEach
    void createCollections() {
        own = createEnsemble("own");
        other = createEnsemble("other");
        ownReleased = createCollection("own released", CollectionVisibility.WHOLE_ENSEMBLE, own, null);
        otherReleased = createCollection("other released", CollectionVisibility.WHOLE_ENSEMBLE, other, null);
        ownNotReleased = createCollection("own not released", CollectionVisibility.ADMINS_ONLY, own, null);
        otherNotReleased = createCollection("other not released", CollectionVisibility.ADMINS_ONLY, other, null);
        myDraft = createCollection("my draft", CollectionVisibility.PRIVATE, null, READER);
        someoneElsesDraft = createCollection("their draft", CollectionVisibility.PRIVATE, null, "sub-someone-else");
    }

    @AfterEach
    void deleteData() {
        collections.forEach(collectionService::delete);
        ensembleService.deleteEnsemble(own.toString());
        ensembleService.deleteEnsemble(other.toString());
    }

    private UUID createEnsemble(String name) {
        CreateEnsemble ensemble = new CreateEnsemble();
        ensemble.setName(tag + " " + name);
        return ensembleService.addEnsemble(ensemble).getId();
    }

    private String createCollection(String name, CollectionVisibility visibility, UUID ensemble, String createdBy) {
        SheetCollection collection = new SheetCollection();
        collection.setName(tag + " " + name);
        collection.setVisibility(visibility);
        collection.setEnsembleId(ensemble);
        String id = collectionService.add(collection).getId().toString();
        QuarkusTransaction.requiringNew()
                .run(() -> repository.findById(UUID.fromString(id)).setCreatedBy(createdBy));
        collections.add(id);
        return id;
    }

    private static CollectionReader reader(
            boolean librarian, boolean wholeArchive, Set<UUID> ensembles, Set<UUID> conductorOf) {
        return new CollectionReader(false, librarian, READER, true, wholeArchive, ensembles, conductorOf, TODAY);
    }

    /** The test's collections the reader sees, by the query and by {@code maySee} (must agree). */
    private Set<String> seen(CollectionReader reader) {
        return found(reader, false, reader::maySee);
    }

    /** The ones the reader sees and may change, by the query and by {@code mayWrite} (must agree). */
    private Set<String> writable(CollectionReader reader) {
        return found(
                reader,
                true,
                c -> reader.maySee(c) && reader.mayWrite(c.getEnsembleId(), c.getVisibility(), c.getCreatedBy()));
    }

    private Set<String> found(CollectionReader reader, boolean writableOnly, Predicate<SheetCollectionEntity> rule) {
        return QuarkusTransaction.requiringNew().call(() -> {
            PaginationRequest page = new PaginationRequest();
            page.setSize(100);
            Set<String> byQuery =
                    repository.findCollections(page, tag, null, writableOnly, false, reader).data().stream()
                            .map(c -> c.getId().toString())
                            .collect(Collectors.toCollection(TreeSet::new));
            Set<String> byJava = collections.stream()
                    .map(id -> repository.findById(UUID.fromString(id)))
                    .filter(rule)
                    .map(SheetCollectionEntity::getId)
                    .map(UUID::toString)
                    .collect(Collectors.toCollection(TreeSet::new));
            assertEquals(byJava, byQuery, "The rule in Java and the query disagree");
            return byQuery;
        });
    }

    private static Set<String> setOf(String... ids) {
        return new TreeSet<>(List.of(ids));
    }

    @Test
    void member_seesWhatIsReleasedToTheirEnsemble_andTheirDrafts() {
        assertEquals(setOf(ownReleased, myDraft), seen(reader(false, false, Set.of(own), Set.of())));
    }

    @Test
    void withoutASeat_onlyTheirOwnDrafts() {
        assertEquals(setOf(myDraft), seen(reader(false, false, Set.of(), Set.of())));
    }

    @Test
    void fullArchiveAccess_seesEveryRelease_butNothingUnreleased() {
        assertEquals(setOf(ownReleased, otherReleased, myDraft), seen(reader(false, true, Set.of(own), Set.of())));
    }

    @Test
    void conductor_seesEveryRelease_andTheirEnsemblesUnreleasedOnes() {
        assertEquals(
                setOf(ownReleased, otherReleased, otherNotReleased, myDraft),
                seen(reader(false, true, Set.of(other), Set.of(other))));
    }

    @Test
    void librarian_seesAllButSomeoneElsesDraft() {
        assertEquals(
                setOf(ownReleased, otherReleased, ownNotReleased, otherNotReleased, myDraft),
                seen(reader(true, false, Set.of(), Set.of())));
    }

    @Test
    void conductor_changesTheirEnsemblesCollections_andTheirDrafts() {
        assertEquals(
                setOf(otherReleased, otherNotReleased, myDraft),
                writable(reader(false, true, Set.of(other), Set.of(other))));
    }

    @Test
    void librarian_changesAllTheySee() {
        CollectionReader librarian = reader(true, false, Set.of(), Set.of());
        assertEquals(seen(librarian), writable(librarian));
    }

    @Test
    void conditionParameters_dontClashWithTheSheetRule() {
        Map<String, Object> params = new java.util.HashMap<>();
        reader(false, false, Set.of(own), Set.of(other)).condition("sc.", params);
        Map<String, Object> sheetParams = new java.util.HashMap<>();
        de.halbmann.sam.business.sheets.boundary.SheetReader.releasedTo(Set.of(own), LocalDate.now())
                .condition("s.", sheetParams);
        assertEquals(Set.of(), intersection(params.keySet(), sheetParams.keySet()));
    }

    private static Set<String> intersection(Set<String> a, Set<String> b) {
        Set<String> both = new TreeSet<>(a);
        both.retainAll(b);
        return both;
    }

    private void window(String id, LocalDate from, LocalDate until) {
        QuarkusTransaction.requiringNew().run(() -> {
            SheetCollectionEntity collection = repository.findById(UUID.fromString(id));
            collection.setVisibleFrom(from);
            collection.setVisibleUntil(until);
        });
    }

    @Test
    void member_seesARelease_onlyWithinItsWindow() {
        String current = createCollection("current", CollectionVisibility.WHOLE_ENSEMBLE, own, null);
        String upcoming = createCollection("upcoming", CollectionVisibility.WHOLE_ENSEMBLE, own, null);
        String over = createCollection("over", CollectionVisibility.WHOLE_ENSEMBLE, own, null);
        String lastDay = createCollection("last day", CollectionVisibility.WHOLE_ENSEMBLE, own, null);
        window(current, TODAY.minusWeeks(4), TODAY.plusDays(3));
        window(upcoming, TODAY.plusDays(1), null);
        window(over, null, TODAY.minusDays(1));
        window(lastDay, TODAY.minusDays(7), TODAY);

        assertEquals(setOf(ownReleased, current, lastDay, myDraft), seen(reader(false, false, Set.of(own), Set.of())));
    }

    @Test
    void conductorAndFullArchive_seeReleasesOutsideTheirWindow() {
        String over = createCollection("over", CollectionVisibility.WHOLE_ENSEMBLE, own, null);
        window(over, null, TODAY.minusDays(1));

        assertEquals(true, seen(reader(false, true, Set.of(own), Set.of())).contains(over));
        assertEquals(true, seen(reader(false, true, Set.of(), Set.of(own))).contains(over));
    }
}
