package de.halbmann.sam.business.sheets.boundary;

import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.api.boundary.ObjectMother;
import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * {@link SheetReader}'s JPQL and native SQL forms state the same rule: for every reader, both
 * return the same sheets (released to one of its ensembles, within the collection's window).
 */
@QuarkusTest
class SheetReaderTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 1);

    @Inject
    EntityManager entityManager;

    @Inject
    SheetService sheetService;

    @Inject
    SheetCollectionService collectionService;

    @Inject
    EnsembleService ensembleService;

    private final String tag = "SheetReader " + UUID.randomUUID();
    private final List<String> sheets = new ArrayList<>();
    private final List<String> collections = new ArrayList<>();
    private UUID own;
    private UUID other;

    @BeforeEach
    void createData() {
        own = createEnsemble("own");
        other = createEnsemble("other");
        release(own, CollectionVisibility.WHOLE_ENSEMBLE, null, null);
        release(other, CollectionVisibility.WHOLE_ENSEMBLE, null, null);
        release(own, CollectionVisibility.ADMINS_ONLY, null, null);
        release(own, CollectionVisibility.WHOLE_ENSEMBLE, TODAY.minusDays(3), TODAY);
        release(own, CollectionVisibility.WHOLE_ENSEMBLE, TODAY.plusDays(1), null);
        release(own, CollectionVisibility.WHOLE_ENSEMBLE, null, TODAY.minusDays(1));
        sheet();
    }

    @AfterEach
    void deleteData() {
        collections.forEach(collectionService::delete);
        sheets.forEach(sheetService::deleteSheet);
        ensembleService.deleteEnsemble(own.toString());
        ensembleService.deleteEnsemble(other.toString());
    }

    private UUID createEnsemble(String name) {
        CreateEnsemble ensemble = new CreateEnsemble();
        ensemble.setName(tag + " " + name);
        return ensembleService.addEnsemble(ensemble).getId();
    }

    private UUID sheet() {
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(tag + " " + sheets.size());
        String id = sheetService.addSheet(sheet).getId().toString();
        sheets.add(id);
        return UUID.fromString(id);
    }

    /** A new sheet in a new collection of the ensemble with this visibility and window. */
    private void release(UUID ensemble, CollectionVisibility visibility, LocalDate from, LocalDate until) {
        SheetCollection collection = new SheetCollection();
        collection.setName(tag + " " + collections.size());
        collection.setEnsembleId(ensemble);
        collection.setVisibility(visibility);
        collection.setVisibleFrom(from);
        collection.setVisibleUntil(until);
        String id = collectionService.add(collection).getId().toString();
        collections.add(id);
        CreateCollectionItem item = new CreateCollectionItem();
        item.setType(CollectionItemType.SHEET);
        item.setSheetId(sheet());
        collectionService.addItem(id, item);
    }

    private Set<UUID> byJpql(SheetReader reader) {
        return QuarkusTransaction.requiringNew().call(() -> {
            Map<String, Object> params = new HashMap<>();
            params.put("tag", tag + "%");
            String readable = reader.condition("s.", params);
            var query = entityManager.createQuery(
                    "select s.id from SheetMusicEntity s where s.title like :tag"
                            + (readable == null ? "" : " and " + readable),
                    UUID.class);
            params.forEach(query::setParameter);
            return new TreeSet<>(query.getResultList());
        });
    }

    @SuppressWarnings("unchecked")
    private Set<UUID> bySql(SheetReader reader) {
        return QuarkusTransaction.requiringNew().call(() -> {
            Map<String, Object> params = new HashMap<>();
            params.put("tag", tag + "%");
            String readable = reader.sqlCondition("s.id", params);
            var query = entityManager.createNativeQuery(
                    "select s.id from sheets s where s.title like :tag" + (readable == null ? "" : " and " + readable),
                    UUID.class);
            params.forEach(query::setParameter);
            return new TreeSet<UUID>((List<UUID>) query.getResultList());
        });
    }

    private void bothForms(SheetReader reader, int expected) {
        Set<UUID> jpql = byJpql(reader);
        assertEquals(jpql, bySql(reader), "JPQL and SQL forms disagree");
        assertEquals(expected, jpql.size());
    }

    @Test
    void memberOfOneEnsemble_readsItsReleasesWithinTheirWindows() {
        // released, and released with a window that ends today
        bothForms(SheetReader.releasedTo(Set.of(own), TODAY), 2);
    }

    @Test
    void memberOfBothEnsembles() {
        bothForms(SheetReader.releasedTo(Set.of(own, other), TODAY), 3);
    }

    @Test
    void theWindowMovesWithTheDay() {
        // a day later: the window that ended today is over, the one starting tomorrow has begun
        bothForms(SheetReader.releasedTo(Set.of(own), TODAY.plusDays(1)), 2);
        bothForms(SheetReader.releasedTo(Set.of(own), TODAY.minusDays(1)), 3);
    }

    @Test
    void withoutASeat_nothing() {
        bothForms(SheetReader.releasedTo(Set.of(), TODAY), 0);
    }

    @Test
    void wholeArchive_everything() {
        bothForms(SheetReader.WHOLE_ARCHIVE, 7);
    }
}
