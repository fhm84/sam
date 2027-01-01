package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.response.Response;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.StreamSupport;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * The GEMA setlists of a period ({@code GET /sheet-collections/gema-setlists}): one workbook per
 * concert, the same as the concert's own.
 */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class GemaSetlistsTest {

    private static final LocalDate YESTERDAY = LocalDate.now().minusDays(1);
    private static final LocalDate FROM = YESTERDAY.minusDays(30);

    @Inject
    SheetCollectionService collectionService;

    @Inject
    SheetService sheetService;

    @Inject
    EnsembleService ensembleService;

    private final String tag = "Gema " + UUID.randomUUID();
    private final List<String> collections = new ArrayList<>();
    private final List<UUID> ensembles = new ArrayList<>();
    private UUID band;
    private String march;
    private String waltz;

    @BeforeEach
    void createSheetsAndEnsemble() {
        march = sheet("march " + tag);
        waltz = sheet("waltz " + tag);
        band = ensemble("band");
    }

    @AfterEach
    void deleteData() {
        collections.forEach(collectionService::delete);
        List.of(march, waltz).forEach(sheetService::deleteSheet);
        ensembles.forEach(id -> ensembleService.deleteEnsemble(id.toString()));
    }

    @Test
    void oneWorkbookPerConcert_theEarliestFirst_theSameAsItsOwn() throws IOException {
        String gala = setlist("Gala", YESTERDAY, march, waltz, march);
        String serenade = setlist("Serenade", FROM, waltz);

        Map<String, byte[]> files = zip(request(FROM, YESTERDAY, band));

        assertEquals(
                List.of(FROM + " Serenade-gema-setlist.xlsx", YESTERDAY + " Gala-gema-setlist.xlsx"),
                List.copyOf(files.keySet()));
        // An encore stands in the list twice
        List<String> galaTexts = texts(files.get(YESTERDAY + " Gala-gema-setlist.xlsx"));
        assertEquals(
                List.of("march " + tag, "waltz " + tag, "march " + tag),
                galaTexts.stream().filter(text -> text.contains(tag)).toList());
        assertEquals(texts(single(gala)), galaTexts);
        assertEquals(texts(single(serenade)), texts(files.get(FROM + " Serenade-gema-setlist.xlsx")));
    }

    @Test
    void onlyConcertsWithinThePeriod_withPieces() throws IOException {
        setlist("before", FROM.minusDays(1), march);
        setlist("after", YESTERDAY, march);
        setlist("nothing played", FROM.plusDays(2));
        setlist("draft", FROM.plusDays(3), CollectionType.SETLIST, CollectionVisibility.PRIVATE, band, march);
        setlist("folder", FROM.plusDays(4), CollectionType.FOLDER, CollectionVisibility.ADMINS_ONLY, band, march);
        String archived = setlist("archived", FROM.plusDays(5), march);
        collectionService.archive(archived);

        assertEquals(
                List.of(FROM.plusDays(5) + " archived-gema-setlist.xlsx"),
                List.copyOf(zip(request(FROM, YESTERDAY.minusDays(1), band)).keySet()));
    }

    @Test
    void todaysAndComingConcerts_wereNotPlayedYet() {
        setlist("today", LocalDate.now(), march);
        setlist("tomorrow", LocalDate.now().plusDays(1), march);

        request(FROM, LocalDate.now().plusYears(1), band).then().statusCode(204);
    }

    @Test
    void withoutAnEnsemble_everyones() throws IOException {
        UUID youth = ensemble("youth");
        setlist(tag + " band", YESTERDAY, march);
        setlist(tag + " youth", YESTERDAY, CollectionType.SETLIST, CollectionVisibility.ADMINS_ONLY, youth, march);
        setlist(tag + " none", YESTERDAY, CollectionType.SETLIST, CollectionVisibility.ADMINS_ONLY, null, march);

        List<String> names = zip(request(YESTERDAY, YESTERDAY, null)).keySet().stream()
                .filter(name -> name.contains(tag))
                .toList();

        assertEquals(3, names.size(), names.toString());
    }

    @Test
    void twoConcertsOfTheSameNameOnOneDay_keepBothFiles() throws IOException {
        setlist("Festival", YESTERDAY, march);
        setlist("Festival", YESTERDAY, waltz);

        assertEquals(
                List.of(YESTERDAY + " Festival-gema-setlist.xlsx", YESTERDAY + " Festival-gema-setlist (1).xlsx"),
                List.copyOf(zip(request(YESTERDAY, YESTERDAY, band)).keySet()));
    }

    @Test
    void aPeriodThatIsNone_isRefused() {
        request(YESTERDAY, FROM, band).then().statusCode(400);
        given().get("/api/sheet-collections/gema-setlists?from=2026-01-01")
                .then()
                .statusCode(400);
        given().get("/api/sheet-collections/gema-setlists?from=2026-02-30&to=2026-03-01")
                .then()
                .statusCode(400);
    }

    private static Response request(LocalDate from, LocalDate to, UUID ensemble) {
        var request = given().queryParam("from", from.toString()).queryParam("to", to.toString());
        if (ensemble != null) {
            request.queryParam("ensemble", ensemble);
        }
        return request.get("/api/sheet-collections/gema-setlists");
    }

    private static byte[] single(String collection) {
        return given().get("/api/sheet-collections/{id}/gema-setlist", collection)
                .then()
                .statusCode(200)
                .extract()
                .asByteArray();
    }

    private static Map<String, byte[]> zip(Response response) throws IOException {
        byte[] body = response.then()
                .statusCode(200)
                .contentType("application/zip")
                .header("Content-Disposition", containsString(".zip"))
                .extract()
                .asByteArray();
        Map<String, byte[]> files = new LinkedHashMap<>();
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(body))) {
            for (ZipEntry entry = in.getNextEntry(); entry != null; entry = in.getNextEntry()) {
                files.put(entry.getName(), in.readAllBytes());
            }
        }
        return files;
    }

    /** Every cell's text, row by row. */
    private static List<String> texts(byte[] xlsx) throws IOException {
        DataFormatter formatter = new DataFormatter();
        try (XSSFWorkbook workbook = new XSSFWorkbook(new ByteArrayInputStream(xlsx))) {
            assertEquals(1, workbook.getNumberOfSheets());
            List<String> texts = StreamSupport.stream(workbook.getSheetAt(0).spliterator(), false)
                    .flatMap(row -> StreamSupport.stream(row.spliterator(), false))
                    .map(formatter::formatCellValue)
                    .toList();
            assertTrue(texts.stream().noneMatch(text -> text.contains("{{")));
            return texts;
        }
    }

    private String sheet(String title) {
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(title);
        return sheetService.addSheet(sheet).getId().toString();
    }

    private UUID ensemble(String name) {
        CreateEnsemble ensemble = new CreateEnsemble();
        ensemble.setName(name + " " + tag);
        UUID id = ensembleService.addEnsemble(ensemble).getId();
        ensembles.add(id);
        return id;
    }

    private String setlist(String name, LocalDate date, String... sheets) {
        return setlist(name, date, CollectionType.SETLIST, CollectionVisibility.ADMINS_ONLY, band, sheets);
    }

    private String setlist(
            String name,
            LocalDate date,
            CollectionType type,
            CollectionVisibility visibility,
            UUID ensemble,
            String... sheets) {
        SheetCollection collection = new SheetCollection();
        collection.setName(name);
        collection.setType(type);
        collection.setDate(date);
        collection.setVisibility(visibility);
        collection.setEnsembleId(ensemble);
        String id = collectionService.add(collection).getId().toString();
        collections.add(id);
        for (String sheet : sheets) {
            CreateCollectionItem item = new CreateCollectionItem();
            item.setType(CollectionItemType.SHEET);
            item.setSheetId(UUID.fromString(sheet));
            collectionService.addItem(id, item);
        }
        return id;
    }
}
