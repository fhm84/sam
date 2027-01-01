package de.halbmann.sam.business.sheets.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.equalTo;
import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.api.boundary.ObjectMother;
import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.api.entity.shared.SortOrder;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.collections.boundary.CollectionReader;
import de.halbmann.sam.business.collections.boundary.Performances;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository.SheetPerformance;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.sheets.boundary.SheetFilter.NotPlayedFilter;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.path.json.JsonPath;
import io.restassured.response.ValidatableResponse;
import io.restassured.specification.RequestSpecification;
import jakarta.inject.Inject;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * "Last played" in the sheet list: the date, the order by it and the filter "not played since"
 * (ADR-0025). All titles share a made-up word, so other tests' sheets stay out.
 */
@QuarkusTest
@TestSecurity(user = "admin1", roles = "admin")
class SheetLastPlayedTest {

    private static final LocalDate TODAY = LocalDate.now();

    private static final String MY_LOGIN = "sub-last-played";

    @Inject
    SheetCollectionService collectionService;

    @Inject
    SheetCollectionRepository collectionRepository;

    @Inject
    SheetService sheetService;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    EnsembleService ensembleService;

    private final String word = "Zq" + UUID.randomUUID().toString().replaceAll("[^a-f]", "") + "zq";
    private final Map<String, UUID> sheets = new HashMap<>();
    private final List<String> collections = new ArrayList<>();
    private UUID band;
    private UUID youth;

    @BeforeEach
    void createData() {
        band = ensemble("band");
        youth = ensemble("youth");
    }

    @AfterEach
    void deleteData() {
        collections.forEach(collectionService::delete);
        sheets.values().forEach(id -> sheetService.deleteSheet(id.toString()));
        ensembleService.deleteEnsemble(band.toString());
        ensembleService.deleteEnsemble(youth.toString());
    }

    @Test
    void theList_saysWhenEachSheetWasLastPlayed() {
        played(TODAY.minusYears(3), band, "often");
        played(TODAY.minusYears(1), youth, "often");
        setlist(TODAY.plusDays(5), band, CollectionVisibility.ADMINS_ONLY, "often");
        setlist(TODAY.minusDays(5), band, CollectionVisibility.PRIVATE, "often");
        sheet("never");

        assertEquals(lastPlayed("often", TODAY.minusYears(1)), lastPlayed(list()));
        assertEquals(lastPlayed("often", TODAY.minusYears(3)), lastPlayed(list().queryParam("ensemble", band)));
        assertEquals(
                lastPlayed("often", TODAY.minusYears(1)),
                lastPlayed(given().queryParam("size", 100).queryParam("q", word)));
    }

    @Test
    void theOrder_putsSheetsNeverPlayedLast_andTiesByTitle() {
        sheet("0 never");
        played(TODAY.minusDays(3), band, "3 same day", "2 same day");
        played(TODAY.minusYears(3), band, "1 long ago", "4 lately");
        played(TODAY.minusDays(1), youth, "4 lately");

        sorted("DESC")
                .body("data.title", contains(titles("4 lately", "2 same day", "3 same day", "1 long ago", "0 never")));
        sorted("ASC")
                .body("data.title", contains(titles("1 long ago", "2 same day", "3 same day", "4 lately", "0 never")))
                .body("totalCount", equalTo(5));
        // The second page goes on where the first one ends
        list().queryParam("size", 2)
                .queryParam("page", 1)
                .queryParam("sortBy", "lastPlayed")
                .queryParam("sortOrder", "DESC")
                .queryParam("ensemble", band)
                .queryParam("notPlayedSince", TODAY.minusDays(3).toString())
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("totalCount", equalTo(3))
                .body("data.title", contains(titles("0 never")));
    }

    @Test
    void notPlayedSince_keepsNeverPlayedSheets_andCountsTheDayItself() {
        UUID longAgo = sheet("long ago");
        UUID lately = sheet("lately");
        UUID never = sheet("never");
        sheet("both");
        played(TODAY.minusYears(3), band, "long ago", "both");
        played(TODAY.minusDays(10), youth, "lately", "both");

        assertEquals(Set.of(longAgo, never), notPlayedSince(TODAY.minusYears(1), null));
        assertEquals(Set.of(longAgo, never), notPlayedSince(TODAY.minusDays(10), null));
        assertEquals(Set.of(longAgo, lately, never, sheets.get("both")), notPlayedSince(TODAY.minusDays(9), null));
        assertEquals(Set.of(never), notPlayedSince(TODAY.minusYears(9), null));
        // Only the band's own concerts
        assertEquals(Set.of(lately, never), notPlayedSince(TODAY.minusYears(9), band));
    }

    @Test
    void theConcertsOfSeveralSheets_comeLatestFirst_eachOnce() {
        played(TODAY.minusYears(1), band, "march", "march", "waltz");
        played(TODAY.minusDays(2), band, "march");
        played(TODAY.minusDays(1), youth, "march");
        setlist(TODAY.plusDays(1), band, CollectionVisibility.ADMINS_ONLY, "waltz");
        UUID never = sheet("never");

        Map<UUID, List<SheetPerformance>> concerts = collectionService.findPerformances(
                List.of(sheet("march"), sheet("waltz"), never), collectionService.performances(band));

        assertEquals(
                Map.of(
                        sheet("march"),
                        List.of(
                                new SheetPerformance(sheet("march"), TODAY.minusDays(2), word),
                                new SheetPerformance(sheet("march"), TODAY.minusYears(1), word)),
                        sheet("waltz"),
                        List.of(new SheetPerformance(sheet("waltz"), TODAY.minusYears(1), word))),
                concerts);
    }

    @Test
    void everyReader_getsTheirOwnAnswer_fromTheListAndTheSearchAlike() {
        LocalDate day = TODAY.minusDays(10);
        setlist(day, band, CollectionVisibility.WHOLE_ENSEMBLE, "released to the band");
        setlist(day, youth, CollectionVisibility.WHOLE_ENSEMBLE, "released to the youth");
        setlist(day, band, CollectionVisibility.ADMINS_ONLY, "band, not released");
        setlist(day, youth, CollectionVisibility.ADMINS_ONLY, "youth, not released");
        // A past release that members no longer see
        String over = setlist(day, band, CollectionVisibility.WHOLE_ENSEMBLE, "window over");
        QuarkusTransaction.requiringNew()
                .run(() -> collectionRepository.findById(UUID.fromString(over)).setVisibleUntil(day));
        // A draft is no performance, not even to its creator
        String draft = setlist(day, null, CollectionVisibility.PRIVATE, "my draft");
        QuarkusTransaction.requiringNew()
                .run(() -> collectionRepository.findById(UUID.fromString(draft)).setCreatedBy(MY_LOGIN));

        assertEquals(Set.of("released to the band"), playedFor(member(false, Set.of(band), Set.of())));
        assertEquals(Set.of(), playedFor(member(false, Set.of(), Set.of())));
        Set<String> released = Set.of("released to the band", "released to the youth", "window over");
        assertEquals(released, playedFor(member(true, Set.of(band), Set.of())));
        assertEquals(with(released, "youth, not released"), playedFor(member(true, Set.of(youth), Set.of(youth))));
        Set<String> all = with(released, "youth, not released", "band, not released");
        assertEquals(
                all, playedFor(new CollectionReader(false, true, MY_LOGIN, true, false, Set.of(), Set.of(), TODAY)));
        assertEquals(all, playedFor(new CollectionReader(true, false, null, true, false, Set.of(), Set.of(), TODAY)));
    }

    // ── helpers ──────────────────────────────────────────

    private static CollectionReader member(boolean wholeArchive, Set<UUID> ensembles, Set<UUID> conductorOf) {
        return new CollectionReader(false, false, MY_LOGIN, true, wholeArchive, ensembles, conductorOf, TODAY);
    }

    private static Set<String> with(Set<String> names, String... more) {
        Set<String> all = new HashSet<>(names);
        all.addAll(List.of(more));
        return all;
    }

    /** The sheets this reader sees as played: by the date, the list's filter and the search's. */
    private Set<String> playedFor(CollectionReader reader) {
        return QuarkusTransaction.requiringNew().call(() -> {
            Performances performances = new Performances(reader, null);
            Set<String> byDate = named(collectionRepository
                    .findLastPlayed(sheets.values(), performances)
                    .keySet());
            SheetFilter filter = SheetFilter.builder()
                    .titleStartsWith(word)
                    .notPlayed(new NotPlayedFilter(TODAY.minusYears(1), performances))
                    .build();
            PaginationRequest page = new PaginationRequest();
            page.setSize(100);
            page.setSortBy(new String[] {"lastPlayed"});
            page.setSortOrder(SortOrder.DESC);
            Set<UUID> listed =
                    sheetRepository
                            .findSheetEntities(page, filter, performances, SheetReader.WHOLE_ARCHIVE)
                            .data()
                            .stream()
                            .map(SheetMusicEntity::getId)
                            .collect(Collectors.toSet());
            Set<UUID> found = sheetRepository.searchSheets(word, filter, SheetReader.WHOLE_ARCHIVE, 0, 100).stream()
                    .map(row -> ((SheetMusicEntity) row[0]).getId())
                    .collect(Collectors.toSet());
            assertEquals(listed, found, "the list and the search differ");
            Set<UUID> played = new HashSet<>(sheets.values());
            played.removeAll(listed);
            assertEquals(byDate, named(played), "the date and the filter differ");
            return byDate;
        });
    }

    private Set<String> named(Set<UUID> ids) {
        return sheets.entrySet().stream()
                .filter(sheet -> ids.contains(sheet.getValue()))
                .map(Map.Entry::getKey)
                .collect(Collectors.toSet());
    }

    private Set<UUID> notPlayedSince(LocalDate since, UUID ensemble) {
        Set<UUID> listed = ids(list(), since, ensemble);
        assertEquals(
                listed,
                ids(given().queryParam("size", 100).queryParam("q", word), since, ensemble),
                "the list and the search differ");
        return listed;
    }

    private static Set<UUID> ids(RequestSpecification request, LocalDate since, UUID ensemble) {
        if (ensemble != null) {
            request.queryParam("ensemble", ensemble);
        }
        JsonPath page = json(request.queryParam("notPlayedSince", since.toString()));
        List<UUID> ids = page.getList("data.id", UUID.class);
        assertEquals(ids.size(), page.getInt("totalCount"));
        return Set.copyOf(ids);
    }

    private static Map<String, String> lastPlayed(String sheet, LocalDate day) {
        return Map.of(sheet, day.toString());
    }

    /** The dates in the answer by sheet, for those that have one. */
    private Map<String, String> lastPlayed(RequestSpecification request) {
        List<Map<String, Object>> rows = json(request).getList("data");
        assertEquals(sheets.size(), rows.size());
        return rows.stream()
                .filter(row -> row.get("lastPlayed") != null)
                .collect(Collectors.toMap(row -> ((String) row.get("title")).substring(word.length() + 1), row ->
                        (String) row.get("lastPlayed")));
    }

    private static JsonPath json(RequestSpecification request) {
        return request.get("/api/sheets").then().statusCode(200).extract().jsonPath();
    }

    private RequestSpecification list() {
        return given().queryParam("titleStartsWith", word);
    }

    private ValidatableResponse sorted(String order) {
        return list().queryParam("sortBy", "lastPlayed")
                .queryParam("sortOrder", order)
                .get("/api/sheets")
                .then()
                .statusCode(200);
    }

    private String[] titles(String... names) {
        return Arrays.stream(names).map(name -> word + " " + name).toArray(String[]::new);
    }

    private UUID ensemble(String name) {
        CreateEnsemble ensemble = new CreateEnsemble();
        ensemble.setName(word + " " + name);
        return ensembleService.addEnsemble(ensemble).getId();
    }

    private UUID sheet(String name) {
        return sheets.computeIfAbsent(name, key -> {
            CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
            sheet.setTitle(word + " " + key);
            return sheetService.addSheet(sheet).getId();
        });
    }

    private void played(LocalDate date, UUID ensemble, String... names) {
        setlist(date, ensemble, CollectionVisibility.ADMINS_ONLY, names);
    }

    private String setlist(LocalDate date, UUID ensemble, CollectionVisibility visibility, String... names) {
        SheetCollection collection = new SheetCollection();
        collection.setName(word);
        collection.setType(CollectionType.SETLIST);
        collection.setDate(date);
        collection.setVisibility(visibility);
        collection.setEnsembleId(ensemble);
        String id = collectionService.add(collection).getId().toString();
        collections.add(id);
        for (String name : names) {
            CreateCollectionItem item = new CreateCollectionItem();
            item.setType(CollectionItemType.SHEET);
            item.setSheetId(sheet(name));
            collectionService.addItem(id, item);
        }
        return id;
    }
}
