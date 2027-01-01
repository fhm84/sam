package de.halbmann.sam.business.persons.boundary;

import static io.restassured.RestAssured.given;
import static org.junit.jupiter.api.Assertions.*;

import de.halbmann.sam.api.entity.persons.Person;
import de.halbmann.sam.api.entity.persons.PersonMatch;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/**
 * The persons offered for a name the AI read from a scan: similar names by trigram similarity, run
 * against the real database since the query is native SQL.
 */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class PersonCandidatesTest {

    @Inject
    PersonRepository personRepository;

    private final List<String> createdIds = new ArrayList<>();

    @AfterEach
    void deleteCreatedData() {
        createdIds.forEach(id -> given().delete("/api/persons/{id}", id));
        createdIds.clear();
    }

    /** Letters only: digits would make unrelated names similar to each other. */
    private final String surname = UUID.randomUUID().toString().replaceAll("[0-9-]", "") + "mosch";

    @Test
    void candidates_areSimilarNames_bestMatchFirst() {
        String exact = createPerson("Ernst " + surname);
        String similar = createPerson("Ernst Otto " + surname);
        String other = createPerson("Quirin Zyx");

        List<PersonMatch> matches = candidates("ERNST " + surname, 0.5, 10);

        List<String> ids = matches.stream().map(match -> match.id().toString()).toList();
        assertEquals(exact, ids.getFirst());
        assertEquals("Ernst " + surname, matches.getFirst().name());
        assertEquals(1.0, matches.getFirst().score(), 0.001, "upper and lower case don't matter");
        assertTrue(ids.contains(similar));
        assertFalse(ids.contains(other));
        assertTrue(matches.stream().allMatch(match -> match.score() >= 0.5));
    }

    @Test
    void candidates_respectThresholdAndLimit() {
        String exact = createPerson("Ernst " + surname);
        createPerson("Ernst Otto " + surname);

        assertEquals(1, candidates("Ernst " + surname, 0.1, 1).size());
        assertEquals(
                List.of(exact),
                candidates("Ernst " + surname, 0.99, 10).stream()
                        .map(match -> match.id().toString())
                        .toList());
    }

    private List<PersonMatch> candidates(String name, double threshold, int limit) {
        return QuarkusTransaction.requiringNew().call(() -> personRepository.findCandidates(name, threshold, limit));
    }

    private String createPerson(String name) {
        Person person = new Person();
        person.setName(name);
        String id = given().contentType(ContentType.JSON)
                .body(person)
                .post("/api/persons")
                .then()
                .statusCode(200)
                .extract()
                .path("id");
        createdIds.add(id);
        return id;
    }
}
