package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.api.entity.instruments.InstrumentTransposing;
import de.halbmann.sam.api.entity.persons.Person;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import jakarta.json.bind.Jsonb;
import jakarta.json.bind.JsonbBuilder;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** Lists keep their sort when filtered, and paging never repeats or skips rows with equal names. */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class ListSortingTest {

    @Inject
    TestInstruments testInstruments;

    @Test
    void filteredInstrumentList_keepsTheRequestedSort() {
        testInstruments.ensure("sort-test-alpha", "Sort Test Alpha", i -> i.setTransposition(InstrumentTransposing.D));
        testInstruments.ensure("sort-test-omega", "Sort Test Omega", i -> i.setTransposition(InstrumentTransposing.D));
        testInstruments.ensure("sort-test-mid", "Sort Test Mid", i -> i.setTransposition(InstrumentTransposing.D));

        List<String> names = given().queryParam("transposition", "D")
                .queryParam("sortBy", "name")
                .queryParam("sortOrder", "DESC")
                .queryParam("size", -1)
                .get("/api/instruments")
                .then()
                .statusCode(200)
                .extract()
                .jsonPath()
                .getList("data.name", String.class);

        assertEquals(names.stream().sorted(Comparator.reverseOrder()).toList(), names);
    }

    @Test
    void personPages_coverEveryPersonOnceWhenNamesRepeat() throws Exception {
        // Letters only, and deleted afterwards: the name searches of other tests see them otherwise
        // (a random UUID's digits can match a fuzzy search)
        String name = "Paging Twin Quokka";
        Set<String> created = new HashSet<>();
        try {
            walkPages(name, created);
        } finally {
            created.forEach(id -> given().delete("/api/persons/" + id));
        }
    }

    private static void walkPages(final String name, final Set<String> created) throws Exception {
        try (Jsonb jsonb = JsonbBuilder.newBuilder().build()) {
            for (int i = 0; i < 6; i++) {
                Person person = new Person();
                person.setName(name);
                created.add(given().contentType(ContentType.JSON)
                        .body(jsonb.toJson(person))
                        .post("/api/persons")
                        .then()
                        .statusCode(200)
                        .extract()
                        .path("id"));
            }
        }

        // Walk the whole list in small pages: with equal names, only the id tiebreaker makes the
        // pages fit together
        List<String> seen = new ArrayList<>();
        int total = given().queryParam("size", 1)
                .get("/api/persons")
                .then()
                .extract()
                .path("totalCount");
        for (int page = 0; page * 5 < total; page++) {
            seen.addAll(given().queryParam("page", page)
                    .queryParam("size", 5)
                    .get("/api/persons")
                    .then()
                    .statusCode(200)
                    .extract()
                    .jsonPath()
                    .getList("data.id", String.class));
        }
        assertEquals(
                created, new HashSet<>(seen.stream().filter(created::contains).toList()));
        assertEquals(seen.size(), new HashSet<>(seen).size(), "a person appeared on two pages");
    }
}
