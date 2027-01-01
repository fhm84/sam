package de.halbmann.sam.business.sheets.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import io.restassured.path.json.JsonPath;
import io.restassured.specification.RequestSpecification;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * The narrowing filters of {@code GET /api/sheets}, and its order. {@link #matching} asks for the
 * plain list and for a full-text search, which are two queries, and wants the same sheets of both.
 * All titles of a test share a made-up word, so other tests' sheets stay out.
 */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class SheetFilterTest {

    private final String word = "Zq" + UUID.randomUUID().toString().replaceAll("[^a-f]", "") + "zq";
    /** Saving a sheet turns its tags into lower case. */
    private final String tagWord = word.toLowerCase(Locale.ROOT);

    private final List<String> created = new ArrayList<>();

    @AfterEach
    void removeTestData() {
        // Last created first: ensembles and sheets use the instruments and persons made before them
        created.reversed().forEach(path -> given().delete(path));
    }

    @Test
    void difficulty_isOneOfTheChosenLevels() {
        String easy = sheet("easy", Map.of("difficultyLevel", 2));
        String hard = sheet("hard", Map.of("difficultyLevel", 5));
        sheet("medium", Map.of("difficultyLevel", 3));
        sheet("unknown", Map.of());

        assertEquals(Set.of(easy), matching("difficulty", "EASY"));
        assertEquals(Set.of(easy, hard), matching("difficulty", List.of("easy", "DIFFICULT")));
    }

    @Test
    void duration_countsBothEndsIn_andLeavesOutSheetsWithoutOne() {
        String three = sheet("3:00", Map.of("duration", "PT3M"));
        String four = sheet("4:00", Map.of("duration", "PT4M"));
        String five = sheet("5:00", Map.of("duration", "PT5M"));
        sheet("unknown", Map.of());

        assertEquals(Set.of(four, five), matching("durationMin", 240));
        assertEquals(Set.of(three, four), matching("durationMax", 240));
        assertEquals(Set.of(four), matching("durationMin", 181, "durationMax", 299));
    }

    @Test
    void tags_matchAnyOrAll() {
        String advent = sheet("advent", Map.of("tags", List.of("advent " + tagWord)));
        String church = sheet("church", Map.of("tags", List.of("church " + tagWord)));
        String both = sheet("both", Map.of("tags", List.of("advent " + tagWord, "church " + tagWord, "third")));
        sheet("none", Map.of());
        List<String> tags = List.of("advent " + tagWord, "church " + tagWord);

        assertEquals(Set.of(advent, both), matching("tag", tags.getFirst()));
        assertEquals(Set.of(advent, church, both), matching("tag", tags));
        assertEquals(Set.of(both), matching("tag", tags, "tagMatch", "ALL"));
    }

    @Test
    void tagList_countsTheSheets() {
        sheet("one", Map.of("tags", List.of("first " + tagWord, "second " + tagWord)));
        sheet("two", Map.of("tags", List.of("first " + tagWord)));

        JsonPath tags =
                given().get("/api/sheets/tags").then().statusCode(200).extract().jsonPath();

        assertEquals(2, tags.getInt("find { it.tag == 'first " + tagWord + "' }.count"));
        assertEquals(1, tags.getInt("find { it.tag == 'second " + tagWord + "' }.count"));
    }

    @Test
    void coverage_isTheChosenEnsembles() {
        String flute = instrument();
        String ensemble = ensembleThatNeeds(flute);
        String other = ensembleThatNeeds(instrument());
        String covered = sheet("covered", Map.of());
        part(covered, flute, null);
        String uncovered = sheet("uncovered", Map.of());

        assertEquals(Set.of(covered), matching("ensemble", ensemble, "coverageStatus", "COMPLETE"));
        assertEquals(Set.of(uncovered), matching("ensemble", ensemble, "coverageStatus", "INCOMPLETE"));
        assertEquals(
                Set.of(covered, uncovered),
                matching("ensemble", ensemble, "coverageStatus", List.of("COMPLETE", "INCOMPLETE")));
        assertEquals(Set.of(covered, uncovered), matching("ensemble", other, "coverageStatus", "INCOMPLETE"));
    }

    @Test
    void issues_areBadPartsAndTheEnsemblesIncompleteCoverage() {
        String flute = instrument();
        String ensemble = ensembleThatNeeds(flute);
        String good = sheet("good", Map.of());
        part(good, flute, "WORN");
        String damaged = sheet("damaged", Map.of());
        part(damaged, flute, "GOOD");
        part(damaged, flute, "DAMAGED");
        String lost = sheet("lost", Map.of());
        part(lost, flute, "LOST");
        String uncovered = sheet("uncovered", Map.of());

        assertEquals(Set.of(damaged, lost), matching("hasIssues", true));
        assertEquals(Set.of(good, uncovered), matching("hasIssues", false));
        assertEquals(Set.of(damaged, lost, uncovered), matching("hasIssues", true, "ensemble", ensemble));
        assertEquals(Set.of(good), matching("hasIssues", false, "ensemble", ensemble));
    }

    @Test
    void everyFilterAtOnce_stillFindsTheSheet() {
        String composer = person("Composer " + word);
        String flute = instrument();
        String ensemble = ensembleThatNeeds(flute);
        String wanted = sheet(
                "wanted",
                Map.of(
                        "composer",
                        Map.of("id", composer, "name", "Composer " + word),
                        "genre",
                        "MARCH",
                        "difficultyLevel",
                        3,
                        "duration",
                        "PT4M",
                        "tags",
                        List.of("tag " + tagWord)));
        part(wanted, flute, "DAMAGED");
        sheet("other", Map.of("genre", "MARCH", "difficultyLevel", 3));

        assertEquals(
                Set.of(wanted),
                matching(
                        "title",
                        word + " wanted",
                        "composer",
                        "Composer " + word,
                        "genre",
                        "MARCH",
                        "difficulty",
                        "MEDIUM",
                        "durationMin",
                        200,
                        "durationMax",
                        300,
                        "tag",
                        "tag " + tagWord,
                        "ensemble",
                        ensemble,
                        "coverageStatus",
                        "COMPLETE",
                        "hasIssues",
                        true,
                        "favorite",
                        false,
                        "partCount",
                        flute + ":EQ:1"));
    }

    @Test
    void composerOrder_keepsSheetsWithoutAComposer_last() {
        String anna = person("Anna " + word);
        String bert = person("Bert " + word);
        String byBert = sheet("1", Map.of("composer", Map.of("id", bert, "name", "Bert " + word)));
        String byAnna = sheet("2", Map.of("composer", Map.of("id", anna, "name", "Anna " + word)));
        String alsoByAnna = sheet("3", Map.of("composer", Map.of("id", anna, "name", "Anna " + word)));
        String byNobody = sheet("0", Map.of());

        assertEquals(List.of(byAnna, alsoByAnna, byBert, byNobody), sorted("composer", "ASC"));
        assertEquals(List.of(byBert, byAnna, alsoByAnna, byNobody), sorted("composer", "DESC"));
    }

    @Test
    void durationOrder_putsSheetsWithoutOneLast() {
        String shorter = sheet("2", Map.of("duration", "PT2M"));
        String longer = sheet("1", Map.of("duration", "PT6M"));
        String unknown = sheet("0", Map.of());

        assertEquals(List.of(shorter, longer, unknown), sorted("duration", "ASC"));
        assertEquals(List.of(longer, shorter, unknown), sorted("duration", "DESC"));
    }

    @ParameterizedTest
    @CsvSource({
        "difficulty, IMPOSSIBLE",
        "tagMatch, SOME",
        "genre, NOISE",
        "coverageStatus, GREAT",
        "notPlayedSince, 31.01.2025",
        "sortBy, composer.name"
    })
    void unknownValues_areRejected(String parameter, String value) {
        given().queryParam(parameter, value)
                .get("/api/sheets")
                .then()
                .statusCode(400)
                .body(containsString(value));
    }

    @Test
    void coverageWithoutAnEnsemble_isRejected() {
        given().queryParam("coverageStatus", "COMPLETE")
                .get("/api/sheets")
                .then()
                .statusCode(400)
                .body(containsString("ensemble"));
    }

    // ── helpers ──────────────────────────────────────────

    private Set<String> matching(Object... parameterThenValue) {
        Set<String> listed = ids(request(parameterThenValue).queryParam("titleStartsWith", word));
        Set<String> found = ids(request(parameterThenValue).queryParam("q", word));
        assertEquals(listed, found, "the list and the search differ");
        return listed;
    }

    private static Set<String> ids(RequestSpecification request) {
        JsonPath page =
                request.get("/api/sheets").then().statusCode(200).extract().jsonPath();
        List<String> ids = page.getList("data.id", String.class);
        assertEquals(ids.size(), page.getInt("totalCount"));
        return Set.copyOf(ids);
    }

    private static RequestSpecification request(Object... parameterThenValue) {
        RequestSpecification request = given().queryParam("size", 100);
        for (int i = 0; i < parameterThenValue.length; i += 2) {
            Object value = parameterThenValue[i + 1];
            request.queryParam(
                    (String) parameterThenValue[i], value instanceof Collection<?> values ? values : List.of(value));
        }
        return request;
    }

    private List<String> sorted(String field, String order) {
        return request("titleStartsWith", word, "sortBy", field, "sortOrder", order)
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .extract()
                .jsonPath()
                .getList("data.id", String.class);
    }

    private String sheet(String title, Map<String, Object> fields) {
        Map<String, Object> sheet = new HashMap<>(fields);
        sheet.put("title", word + " " + title);
        return create("/api/sheets", sheet);
    }

    private void part(String sheet, String instrument, String condition) {
        Map<String, Object> part = new HashMap<>(Map.of("instrumentId", instrument));
        if (condition != null) {
            part.put("physicalCondition", condition);
            part.put("partLabel", condition);
        }
        post("/api/sheets/" + sheet + "/instrumentations", part);
    }

    private String person(String name) {
        return create("/api/persons", Map.of("name", name));
    }

    private String instrument() {
        String id = "FILTER-" + UUID.randomUUID().toString().toUpperCase(Locale.ROOT);
        post("/api/instruments", Map.of("id", id, "name", "Filter flute"));
        created.add("/api/instruments/" + id);
        return id;
    }

    /** Sheets created afterwards have their coverage at once. */
    private String ensembleThatNeeds(String instrument) {
        String ensemble = create("/api/ensembles", Map.of("name", "Filter " + UUID.randomUUID()));
        String voice = post(
                "/api/ensembles/" + ensemble + "/voices",
                Map.of("label", "Flutes", "required", true, "minCount", 1, "targetCount", 1, "weight", 1.0));
        post(
                "/api/ensembles/" + ensemble + "/voices/" + voice + "/options",
                Map.of("instrumentId", instrument, "type", "PRIMARY", "factor", 1.0));
        return ensemble;
    }

    private String create(String path, Map<String, Object> body) {
        String id = post(path, body);
        created.add(path + "/" + id);
        return id;
    }

    private static String post(String path, Map<String, Object> body) {
        return given().contentType(ContentType.JSON)
                .body(body)
                .post(path)
                .then()
                .statusCode(200)
                .extract()
                .path("id");
    }
}
