package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.api.entity.collections.AddSheetsRequest;
import de.halbmann.sam.api.entity.collections.CollectionType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The bulk actions of the sheets overview: adding several sheets to a collection, and exporting them. */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class BulkSheetsTest {

    private static final String UNKNOWN = "00000000-0000-0000-0000-000000000001";

    @Inject
    SheetCollectionService collectionService;

    @Inject
    SheetService sheetService;

    private final String tag = "Bulk" + UUID.randomUUID();
    private String collectionId;
    private String first;
    private String second;
    private String third;

    @BeforeEach
    void createData() {
        SheetCollection collection = new SheetCollection();
        collection.setName(tag);
        collection.setType(CollectionType.SETLIST);
        collection.setVisibility(CollectionVisibility.ADMINS_ONLY);
        collectionId = collectionService.add(collection).getId().toString();
        first = createSheet(" one", "A");
        second = createSheet(" two", "A");
        // The same title: two editions of one piece
        third = createSheet(" two", "B");
    }

    @AfterEach
    void deleteData() {
        collectionService.delete(collectionId);
        Stream.of(first, second, third).forEach(sheetService::deleteSheet);
    }

    private String createSheet(String name, String publisher) {
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(tag + name);
        sheet.setPublisher(publisher);
        return sheetService.addSheet(sheet).getId().toString();
    }

    private static String ids(List<String> sheetIds) {
        return sheetIds.stream().collect(Collectors.joining("\",\"", "[\"", "\"]"));
    }

    private ValidatableResponse add(String... sheetIds) {
        return given().contentType(ContentType.JSON)
                .body("{\"sheetIds\":" + ids(List.of(sheetIds)) + "}")
                .post("/api/sheet-collections/{id}/items/bulk", collectionId)
                .then();
    }

    private ValidatableResponse items() {
        return given().get("/api/sheet-collections/{id}/items", collectionId)
                .then()
                .statusCode(200);
    }

    private static ValidatableResponse export(String format, String... sheetIds) {
        return given().contentType(ContentType.JSON)
                .body("{\"sheetIds\":" + ids(List.of(sheetIds))
                        + (format == null ? "" : ",\"format\":\"" + format + "\"") + "}")
                .post("/api/sheets/bulk-export")
                .then();
    }

    // ── Add to a collection ───────────────────────────────────────────────

    @Test
    void addsTheSheetsInTheirOrder_atTheEnd() {
        add(third).statusCode(200).body("added", equalTo(1)).body("alreadyThere", equalTo(0));

        add(second, first).statusCode(200).body("added", equalTo(2)).body("alreadyThere", equalTo(0));

        items().body("data.sheetId", contains(third, second, first)).body("data.orderNumber", contains(0, 1, 2));
    }

    @Test
    void leavesOutSheetsThatAreInTheCollection() {
        add(first).statusCode(200);

        add(first, second, second).statusCode(200).body("added", equalTo(1)).body("alreadyThere", equalTo(1));

        items().body("data.sheetId", contains(first, second));
    }

    @Test
    void addsNone_whenASheetDoesNotExist() {
        add(first, UNKNOWN).statusCode(404);

        items().body("data", hasSize(0));
    }

    @Test
    void refusesNoSheets_andTooMany() {
        given().contentType(ContentType.JSON)
                .body("{\"sheetIds\":[]}")
                .post("/api/sheet-collections/{id}/items/bulk", collectionId)
                .then()
                .statusCode(400);
        add(Collections.nCopies(AddSheetsRequest.MAX_SHEETS + 1, first).toArray(String[]::new))
                .statusCode(400);
    }

    // ── Export ────────────────────────────────────────────────────────────

    @Test
    void exportsAZipWithAFolderPerSheet_unlessAskedOtherwise() throws IOException {
        byte[] zip = export(null, first, second, third)
                .statusCode(200)
                .contentType("application/zip")
                .header("Content-Disposition", containsString("sheets.zip"))
                .extract()
                .asByteArray();

        List<String> metadata = new ArrayList<>();
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (ZipEntry entry = in.getNextEntry(); entry != null; entry = in.getNextEntry()) {
                metadata.add(entry.getName());
            }
        }
        assertEquals(3, metadata.stream().distinct().count(), metadata.toString());
        assertEquals(tag + " one/sheet.json", metadata.getFirst());
    }

    @Test
    void exportsCsvAndJson_inTheOrderAsked() {
        String csv = export("CSV", second, first).statusCode(200).extract().asString();
        assertEquals(3, csv.lines().count(), csv);

        export("JSON", second, first).statusCode(200).body("id", contains(second, first));
    }

    @Test
    void exportLeavesOutUnknownSheets_andHasNoFileWithoutAny() {
        export("JSON", UNKNOWN, first).statusCode(200).body("id", contains(first));

        export("JSON", UNKNOWN).statusCode(204);
    }
}
