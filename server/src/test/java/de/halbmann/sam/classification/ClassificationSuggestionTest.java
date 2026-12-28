package de.halbmann.sam.classification;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import de.halbmann.sam.api.boundary.ObjectMother;
import de.halbmann.sam.api.boundary.TestInstruments;
import de.halbmann.sam.api.entity.instruments.InstrumentTransposing;
import de.halbmann.sam.business.persons.boundary.PersonRepository;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.sam.classification.boundary.ClassificationService;
import de.halbmann.sam.classification.entity.SheetAnalyzerResult;
import de.halbmann.sam.classification.entity.SheetAnalyzerResult.DocumentType;
import de.halbmann.sam.classification.entity.SheetAnalyzerResult.InstrumentationAnalyzerResult;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusMock;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * What classifying suggests and what applying creates: among instruments of the same name the
 * detected transposition decides, equal matches without one are uncertain, the part number fills
 * a missing part label (#457), and a person is only created for a new sheet (#458).
 */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class ClassificationSuggestionTest {

    /** A name no other test instrument is similar to, shared by three keys. */
    private static final String HORN = "Klassifikationshorn";

    private static final String HORN_BB = "CLASSIFICATION_HORN_BB";
    private static final String HORN_EB = "CLASSIFICATION_HORN_EB";
    private static final String HORN_F = "CLASSIFICATION_HORN_F";

    @Inject
    TestInstruments testInstruments;

    @Inject
    SheetService sheetService;

    @Inject
    PersonRepository personRepository;

    private String title;
    private String composer;
    private InstrumentationAnalyzerResult detected;
    private DocumentType documentType;
    private List<String> uncertain;
    private final List<String> sheetIds = new ArrayList<>();
    private final List<String> personNames = new ArrayList<>();

    @BeforeEach
    void setUp() {
        testInstruments.ensure(HORN_BB, HORN, i -> i.setTransposition(InstrumentTransposing.Bb));
        testInstruments.ensure(HORN_EB, HORN, i -> i.setTransposition(InstrumentTransposing.Eb));
        testInstruments.ensure(HORN_F, HORN, i -> i.setTransposition(InstrumentTransposing.F));

        ClassificationService llm = mock(ClassificationService.class);
        when(llm.analyzePdf(any()))
                .thenAnswer(inv -> new SheetAnalyzerResult(
                        title, null, null, composer, null, null, null, null, null, detected, documentType, uncertain));
        QuarkusMock.installMockForType(llm, ClassificationService.class);
    }

    @AfterEach
    void cleanUp() {
        sheetIds.forEach(sheetService::deleteSheet);
        sheetIds.clear();
        QuarkusTransaction.requiringNew()
                .run(() -> personNames.forEach(
                        name -> personRepository.findByName(name).ifPresent(personRepository::delete)));
        personNames.clear();
    }

    @Test
    void theDetectedTransposition_picksTheInstrument_andThePartNumberTheLabel() {
        detected = new InstrumentationAnalyzerResult(HORN, null, "2", "in F", null, null);

        given().post("/api/documents/{id}/classify", upload())
                .then()
                .statusCode(200)
                .body("instrumentCandidates[0].id", is(HORN_F))
                .body("instrumentCandidates[0].score", is(1.0f))
                .body("suggested.instrumentId", is(HORN_F))
                .body("suggested.partLabel", is("2"));
    }

    @Test
    void aKeyInThePartLabel_alsoDecides() {
        detected = new InstrumentationAnalyzerResult(HORN, HORN + " in Es 1", "1", null, null, null);

        given().post("/api/documents/{id}/classify", upload())
                .then()
                .statusCode(200)
                .body("suggested.instrumentId", is(HORN_EB))
                .body("suggested.partLabel", is(HORN + " in Es 1"));
    }

    @Test
    void sameNameWithoutTransposition_isUncertain_andSuggestsNoInstrument() {
        detected = new InstrumentationAnalyzerResult(HORN, null, null, null, null, null);

        List<Number> scores = given().post("/api/documents/{id}/classify", upload())
                .then()
                .statusCode(200)
                .body("suggested.instrumentId", nullValue())
                .body("suggested.instrumentName", nullValue())
                .extract()
                .path("instrumentCandidates.score");

        for (Number score : scores.subList(0, 3)) {
            assertEquals(1.0 / 3, score.doubleValue(), 0.01);
        }
    }

    @Test
    void anAlias_findsItsInstrument() {
        String alias = "Zweitnamenbass";
        String id = testInstruments.ensure(
                "CLASSIFICATION_ALIAS", "Quietschkommode", i -> i.setAliases(List.of("Drittname", alias)));
        detected = new InstrumentationAnalyzerResult(alias, null, null, null, null, null);

        given().post("/api/documents/{id}/classify", upload())
                .then()
                .statusCode(200)
                .body("instrumentCandidates[0].id", is(id))
                .body("suggested.instrumentId", is(id));
    }

    @Test
    void theDocumentType_becomesTheAttachmentType() {
        documentType = DocumentType.SCORE;
        given().post("/api/documents/{id}/classify", upload())
                .then()
                .statusCode(200)
                .body("suggested.attachmentType", is("FULL_SCORE"));

        documentType = DocumentType.PART;
        given().post("/api/documents/{id}/classify", upload()).then().body("suggested.attachmentType", is("PART"));

        documentType = null;
        given().post("/api/documents/{id}/classify", upload()).then().body("suggested.attachmentType", nullValue());
    }

    @Test
    void uncertainFields_areNamed_ifTheyHaveAValue() {
        title = "Unsure March " + UUID.randomUUID();
        detected = new InstrumentationAnalyzerResult(HORN, null, "2", null, null, null);
        uncertain = Arrays.asList("part_label", " TITLE", "COMPOSER", "no such field", null);

        given().post("/api/documents/{id}/classify", upload())
                .then()
                .statusCode(200)
                .body("uncertainFields", contains("TITLE", "PART_LABEL"));

        uncertain = null;
        given().post("/api/documents/{id}/classify", upload()).then().body("uncertainFields", hasSize(0));
    }

    @Test
    void aNewSheetTheArchiveHas_isRefused_andNothingIsCreated() {
        String twice = "Classified twice " + UUID.randomUUID();
        String composer = person("Twice Composer");
        String sheet = classified(twice, composer);
        String document = upload();

        given().contentType(ContentType.JSON)
                .body(Map.of("title", twice.toUpperCase(Locale.ROOT), "composerName", composer))
                .post("/api/documents/{id}/apply", document)
                .then()
                .statusCode(409)
                .body("message", containsString(twice));

        // The document is still free for the piece it belongs to
        given().contentType(ContentType.JSON)
                .body(Map.of("sheetId", sheet))
                .post("/api/documents/{id}/apply", document)
                .then()
                .statusCode(200);
    }

    @Test
    void piecesWithTheSameOrASimilarTitle_areOffered_andTheComposerPicksTheMatch() {
        title = "Zwillingspolka " + UUID.randomUUID();
        composer = person("Later Composer");
        String other = classified(title, person("Other Composer"));
        String similar = classified(title + " Nr. 2", null);

        // One piece of the title: the match, whoever wrote it
        sheetCandidates().body("matchedSheetId", is(other)).body("sheetCandidates.id", contains(other, similar));

        String matching = classified(title, composer);
        sheetCandidates()
                .body("matchedSheetId", is(matching))
                .body("suggested.sheetId", is(matching))
                .body("sheetCandidates.id", contains(matching, other, similar))
                .body("sheetCandidates[0].composer", is(composer))
                .body("sheetCandidates[0].score", is(1.0f));

        composer = null;
        sheetCandidates().body("suggested.sheetId", nullValue()).body("sheetCandidates", hasSize(3));
    }

    @Test
    void tagsAndNotes_areAddedToWhatTheSheetHas() {
        String sheet = given().contentType(ContentType.JSON)
                .body(Map.of(
                        "title",
                        "Tagged " + UUID.randomUUID(),
                        "tags",
                        List.of("Open Air", " "),
                        "notes",
                        " Page 2 torn "))
                .post("/api/documents/{id}/apply", upload())
                .then()
                .statusCode(200)
                .extract()
                .path("sheetId");
        sheetIds.add(sheet);
        given().get("/api/sheets/{id}", sheet)
                .then()
                .body("tags", contains("open air"))
                .body("additionalNotes", is("Page 2 torn"));

        given().contentType(ContentType.JSON)
                .body(Map.of("sheetId", sheet, "tags", List.of("open air", "Opener"), "notes", "Handwritten"))
                .post("/api/documents/{id}/apply", upload())
                .then()
                .statusCode(200);
        given().get("/api/sheets/{id}", sheet)
                .then()
                .body("tags", containsInAnyOrder("open air", "opener"))
                .body("additionalNotes", is("Page 2 torn\nHandwritten"));

        given().contentType(ContentType.JSON)
                .body(Map.of("sheetId", sheet))
                .post("/api/documents/{id}/apply", upload())
                .then()
                .statusCode(200);
        given().get("/api/sheets/{id}", sheet)
                .then()
                .body("tags", hasSize(2))
                .body("additionalNotes", is("Page 2 torn\nHandwritten"));
    }

    private ValidatableResponse sheetCandidates() {
        return given().post("/api/documents/{id}/classify", upload()).then().statusCode(200);
    }

    /** A new piece as applying a classification creates it. */
    private String classified(String title, String composer) {
        Map<String, String> request = new HashMap<>();
        request.put("title", title);
        request.put("composerName", composer);
        String id = given().contentType(ContentType.JSON)
                .body(request)
                .post("/api/documents/{id}/apply", upload())
                .then()
                .statusCode(200)
                .extract()
                .path("sheetId");
        sheetIds.add(id);
        return id;
    }

    @Test
    void applyingToAnExistingSheet_createsNoPerson() {
        String sheet = sheet();
        String composer = person("Unused Composer");
        String arranger = person("Unused Arranger");

        given().contentType(ContentType.JSON)
                .body(Map.of("sheetId", sheet, "composerName", composer, "arrangerName", arranger))
                .post("/api/documents/{id}/apply", upload())
                .then()
                .statusCode(200)
                .body("sheetId", is(sheet));

        assertTrue(personRepository.findByName(composer).isEmpty());
        assertTrue(personRepository.findByName(arranger).isEmpty());
    }

    @Test
    void applyingToANewSheet_stillCreatesItsComposer() {
        String composer = person("New Composer");

        String sheet = given().contentType(ContentType.JSON)
                .body(Map.of("title", "Classified " + UUID.randomUUID(), "composerName", composer))
                .post("/api/documents/{id}/apply", upload())
                .then()
                .statusCode(200)
                .extract()
                .path("sheetId");
        sheetIds.add(sheet);

        assertTrue(personRepository.findByName(composer).isPresent());
    }

    private String sheet() {
        var sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle("Classification target " + UUID.randomUUID());
        String id = sheetService.addSheet(sheet).getId().toString();
        sheetIds.add(id);
        return id;
    }

    private String person(String prefix) {
        String name = prefix + " " + UUID.randomUUID();
        personNames.add(name);
        return name;
    }

    /** A "PDF" of unique text content: classify only reads its MIME type and hands it to the fake. */
    private String upload() {
        byte[] content = ("%PDF-1.4\n% " + UUID.randomUUID()).getBytes(StandardCharsets.UTF_8);
        return given().multiPart("file", "scan.pdf", content, "application/pdf")
                .post("/api/documents")
                .then()
                .statusCode(200)
                .extract()
                .path("document.id");
    }
}
