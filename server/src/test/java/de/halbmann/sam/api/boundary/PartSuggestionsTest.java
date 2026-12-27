package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.hamcrest.Matchers.nullValue;

import de.halbmann.sam.api.entity.instruments.Clef;
import de.halbmann.sam.api.entity.instruments.VoiceOptionType;
import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.sheets.controller.InstrumentationService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** {@code GET /sheets/{id}/instrumentations/suggestions}: the parts to take over for a sheet. */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class PartSuggestionsTest {

    @Inject
    TestInstruments testInstruments;

    @Inject
    SheetService sheetService;

    @Inject
    InstrumentationService instrumentationService;

    private final List<String> sheets = new ArrayList<>();
    private String publisher;
    private String flute;
    private String horn;
    private String trombone;

    @BeforeEach
    void createInstruments() {
        publisher = "Verlag " + UUID.randomUUID();
        flute = testInstruments.ensure("SUGGEST_FLUTE", "Flöte");
        horn = testInstruments.ensure("SUGGEST_HORN", "Horn");
        trombone = testInstruments.ensure("SUGGEST_TROMBONE", "Posaune");
    }

    @AfterEach
    void deleteSheets() {
        sheets.forEach(sheetService::deleteSheet);
    }

    @Test
    void thePublishersUsualPartsComeInScoreOrder() {
        // Five sheets: the flute in all, the first horn in three, the second in two, the trombone in one
        sheet(publisher, part(horn, "2.", null), part(horn, "1.", null), part(flute, null, Clef.TREBLE));
        sheet(publisher, part(horn, "2.", null), part(horn, "1.", null), part(flute, "", Clef.TREBLE));
        sheet("  " + publisher.toUpperCase() + " ", part(horn, "1.", null), part(flute, null, Clef.BASS));
        sheet(publisher, part(trombone, "1.", Clef.BASS), part(flute, null, Clef.TREBLE));
        sheet(publisher, part(flute, null, Clef.TREBLE));
        // Without parts it doesn't count, and neither do the sheet's own
        sheet(publisher);
        String sheet = sheet(publisher, part(trombone, "3.", null));

        suggest(sheet, Map.of())
                .statusCode(200)
                .body("basis", equalTo("PUBLISHER"))
                .body("sheetCount", equalTo(5))
                .body("parts.instrument.id", contains(flute, horn, horn, trombone))
                .body("parts.partLabel", contains(null, "1.", "2.", "1."))
                .body("parts.usual", contains(true, true, false, false))
                .body("parts.section", contains("WOODWIND", "BRASS", "BRASS", "BRASS"))
                .body("parts[0].clef", equalTo("TREBLE"));
    }

    @Test
    void aPublisherWithFewSheetsGetsThePartsUsualInTheArchive() {
        for (int i = 0; i < 4; i++) {
            sheet(publisher, part(flute, null, null));
        }
        for (String sheet : List.of(sheet(publisher), sheet(null))) {
            suggest(sheet, Map.of())
                    .statusCode(200)
                    .body("basis", equalTo("ARCHIVE"))
                    .body("sheetCount", greaterThanOrEqualTo(4));
        }
    }

    @Test
    void anotherSheetsPartsAreAllTakenOver() {
        String other = sheet(null, part(trombone, null, Clef.BASS), part(horn, "2.", null), part(horn, "1.", null));

        suggest(sheet(null), Map.of("fromSheet", other))
                .statusCode(200)
                .body("basis", equalTo("SHEET"))
                .body("parts.instrument.id", contains(horn, horn, trombone))
                .body("parts.partLabel", contains("1.", "2.", null))
                .body("parts.usual", contains(true, true, true))
                .body("parts[2].clef", equalTo("BASS"));
    }

    @Test
    void anEnsemblesVoicesGiveAPartPerInstrument() {
        String ensemble = create("/api/ensembles", Map.of("name", "Suggest " + UUID.randomUUID()));
        voice(ensemble, "Low brass", Map.of(trombone, VoiceOptionType.PRIMARY, horn, VoiceOptionType.ALTERNATE));
        voice(ensemble, "Horns", Map.of(horn, VoiceOptionType.PRIMARY));
        voice(ensemble, "Flutes", Map.of(flute, VoiceOptionType.FALLBACK));
        try {
            suggest(sheet(null), Map.of("fromEnsemble", ensemble))
                    .statusCode(200)
                    .body("basis", equalTo("ENSEMBLE"))
                    .body("sheetCount", nullValue())
                    .body("parts.instrument.id", contains(flute, horn, trombone))
                    .body("parts.usual", contains(false, true, true));
        } finally {
            given().delete("/api/ensembles/" + ensemble).then().statusCode(204);
        }
    }

    @Test
    void whatDoesNotExistIsNotFound() {
        String sheet = sheet(null);
        String missing = UUID.randomUUID().toString();
        suggest(missing, Map.of()).statusCode(404);
        suggest(missing, Map.of("fromSheet", sheet)).statusCode(404);
        suggest(sheet, Map.of("fromSheet", missing)).statusCode(404);
        suggest(sheet, Map.of("fromEnsemble", missing)).statusCode(404);
    }

    @Test
    void theSheetsPartsAreListedInScoreOrder() {
        String sheet = sheet(
                null,
                part(horn, "2.", null),
                part(trombone, null, null),
                part(horn, "1.", null),
                part(flute, null, null));
        given().get("/api/sheets/" + sheet + "/instrumentations")
                .then()
                .statusCode(200)
                .body("instrument.id", contains(flute, horn, horn, trombone))
                .body("partLabel", contains(null, "1.", "2.", null));
    }

    private static ValidatableResponse suggest(final String sheet, final Map<String, String> from) {
        return given().queryParams(from)
                .get("/api/sheets/" + sheet + "/instrumentations/suggestions")
                .then();
    }

    private String sheet(final String publisher, final CreateInstrumentation... parts) {
        CreateSheetMusic sheet = new CreateSheetMusic();
        sheet.setTitle("Part suggestions " + UUID.randomUUID());
        sheet.setPublisher(publisher);
        String id = sheetService.addSheet(sheet).getId().toString();
        sheets.add(id);
        instrumentationService.addInstrumentations(id, List.of(parts));
        return id;
    }

    private static CreateInstrumentation part(final String instrument, final String label, final Clef clef) {
        CreateInstrumentation part = new CreateInstrumentation();
        part.setInstrumentId(instrument);
        part.setPartLabel(label);
        part.setClef(clef);
        return part;
    }

    private static void voice(
            final String ensemble, final String label, final Map<String, VoiceOptionType> instruments) {
        String voices = "/api/ensembles/" + ensemble + "/voices";
        String voice = create(voices, Map.of("label", label));
        instruments.forEach((instrument, type) ->
                create(voices + "/" + voice + "/options", Map.of("instrumentId", instrument, "type", type)));
    }

    private static String create(final String path, final Map<String, Object> body) {
        return given().contentType(ContentType.JSON)
                .body(body)
                .post(path)
                .then()
                .extract()
                .path("id");
    }
}
