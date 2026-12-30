package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** A setlist may hold a piece twice, as opener and encore: its exports hold it twice, too. */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class CollectionExportTest {

    @Inject
    SheetCollectionService collectionService;

    @Inject
    SheetService sheetService;

    private final String title = "CollectionExport" + UUID.randomUUID();
    private String sheetId;
    private String collectionId;

    @BeforeEach
    void setlistWithAPieceTwice() {
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(title);
        sheetId = sheetService.addSheet(sheet).getId().toString();
        SheetCollection collection = new SheetCollection();
        collection.setName(title);
        collection.setType(CollectionType.SETLIST);
        collection.setVisibility(CollectionVisibility.ADMINS_ONLY);
        collectionId = collectionService.add(collection).getId().toString();
        for (int i = 0; i < 2; i++) {
            CreateCollectionItem item = new CreateCollectionItem();
            item.setType(CollectionItemType.SHEET);
            item.setSheetId(UUID.fromString(sheetId));
            collectionService.addItem(collectionId, item);
        }
    }

    @AfterEach
    void deleteData() {
        collectionService.delete(collectionId);
        sheetService.deleteSheet(sheetId);
    }

    private ValidatableResponse export(String format) {
        return given().queryParam("format", format)
                .get("/api/sheet-collections/{id}/export", collectionId)
                .then()
                .statusCode(200);
    }

    @Test
    void json_holdsThePieceTwice() {
        export("JSON").body("items.sheetId", contains(sheetId, sheetId));
    }

    @Test
    void csv_holdsThePieceTwice() {
        String csv = export("CSV").extract().asString();

        assertEquals(2, csv.lines().filter(line -> line.contains(title)).count(), csv);
    }

    @Test
    void zip_holdsThePieceTwice() throws IOException {
        byte[] zip = export("ZIP").extract().asByteArray();

        int sheets = 0;
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (ZipEntry entry = in.getNextEntry(); entry != null; entry = in.getNextEntry()) {
                if (entry.getName().endsWith("/sheet.json")) {
                    sheets++;
                }
            }
        }
        assertEquals(2, sheets);
    }
}
