package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionType;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.shares.ShareType;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.shares.boundary.ShareRepository;
import de.halbmann.sam.business.shares.entity.ShareEntity;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import java.time.Duration;
import java.time.LocalTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** A setlist with a start time: clock times through the API, after a reorder, and in the programme PDF. */
@QuarkusTest
class RunningOrderTest {

    private static final String LIBRARIAN = "librarian1";

    @Inject
    SheetCollectionService collectionService;

    @Inject
    SheetService sheetService;

    @Inject
    ShareRepository shareRepository;

    private String sheetId;
    private String collectionId;
    private UUID shareToken;

    /** 19:30: a piece of 3:20, an interval of 20 minutes. */
    @BeforeEach
    void createSetlist() {
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle("Opening march " + UUID.randomUUID());
        sheet.setDuration(Duration.ofSeconds(200));
        sheetId = sheetService.addSheet(sheet).getId().toString();

        SheetCollection collection = new SheetCollection();
        collection.setName("Running order " + UUID.randomUUID());
        collection.setType(CollectionType.SETLIST);
        collection.setStartTime(LocalTime.of(19, 30));
        collectionId = collectionService.add(collection).getId().toString();

        CreateCollectionItem piece = new CreateCollectionItem();
        piece.setType(CollectionItemType.SHEET);
        piece.setSheetId(UUID.fromString(sheetId));
        collectionService.addItem(collectionId, piece);
        CreateCollectionItem interval = new CreateCollectionItem();
        interval.setType(CollectionItemType.TEXT);
        interval.setTextContent("Interval");
        interval.setDuration(Duration.ofMinutes(20));
        collectionService.addItem(collectionId, interval);
    }

    @AfterEach
    void deleteData() {
        if (shareToken != null) {
            QuarkusTransaction.requiringNew().run(() -> shareRepository.deleteById(shareToken));
        }
        collectionService.delete(collectionId);
        sheetService.deleteSheet(sheetId);
    }

    private ValidatableResponse runningOrder() {
        return given().get("/api/sheet-collections/{id}/running-order", collectionId)
                .then();
    }

    private List<String> itemIds() {
        return given().get("/api/sheet-collections/{id}/items", collectionId)
                .jsonPath()
                .getList("data.id");
    }

    private static String text(byte[] pdf) throws Exception {
        try (PDDocument document = Loader.loadPDF(pdf)) {
            PDFTextStripper stripper = new PDFTextStripper();
            stripper.setSortByPosition(true);
            return stripper.getText(document).replaceAll("\\s+", " ");
        }
    }

    @Test
    @TestSecurity(
            user = LIBRARIAN,
            roles = {"music_librarian"})
    void clockTimes_followTheOrder() {
        runningOrder()
                .statusCode(200)
                .body("startTime", equalTo("19:30:00"))
                .body("entries.startsAt", contains("19:30:00", "19:33:00"))
                .body("endsAt", equalTo("19:53:00"))
                .body("music", equalTo("PT3M20S"))
                .body("texts", equalTo("PT20M"))
                .body("piecesWithoutDuration", equalTo(0));

        List<String> reversed = itemIds().reversed();
        given().contentType(ContentType.JSON)
                .body(reversed)
                .put("/api/sheet-collections/{id}/items/order", collectionId)
                .then()
                .statusCode(204);

        runningOrder()
                .body("entries.itemId", equalTo(reversed))
                .body("entries.startsAt", contains("19:30:00", "19:50:00"));
    }

    @Test
    @TestSecurity(
            user = LIBRARIAN,
            roles = {"music_librarian"})
    void startTimeAndMinutes_areSavedAndCleared() {
        String interval = itemIds().getLast();
        given().contentType(ContentType.JSON)
                .body(Map.of("type", "TEXT", "identifier", "P", "textContent", "Long interval", "duration", "PT30M"))
                .put("/api/sheet-collections/{id}/items/{item}", collectionId, interval)
                .then()
                .statusCode(204);
        given().contentType(ContentType.JSON)
                .body(Map.of("name", "Renamed", "type", "SETLIST", "startTime", "18:00"))
                .put("/api/sheet-collections/{id}", collectionId)
                .then()
                .statusCode(204);
        given().get("/api/sheet-collections/{id}", collectionId)
                .then()
                .body("startTime", equalTo("18:00:00"))
                .body("items.last().duration", equalTo("PT30M"));
        runningOrder().body("endsAt", equalTo("18:33:00"));

        given().contentType(ContentType.JSON)
                .body(Map.of("name", "Renamed", "type", "SETLIST"))
                .put("/api/sheet-collections/{id}", collectionId)
                .then()
                .statusCode(204);
        runningOrder()
                .body("endsAt", nullValue())
                .body("entries.startsAt", contains(nullValue(), nullValue()))
                .body("texts", equalTo("PT30M"));
    }

    @Test
    @TestSecurity(
            user = LIBRARIAN,
            roles = {"music_librarian"})
    void minutesOutOfRange_areRefused() {
        for (String duration : List.of("PT-5M", "PT24H")) {
            Map<String, String> item =
                    Map.of("type", "TEXT", "identifier", "P", "textContent", "Interval", "duration", duration);
            given().contentType(ContentType.JSON)
                    .body(item)
                    .post("/api/sheet-collections/{id}/items", collectionId)
                    .then()
                    .statusCode(400);
            given().contentType(ContentType.JSON)
                    .body(item)
                    .put(
                            "/api/sheet-collections/{id}/items/{item}",
                            collectionId,
                            itemIds().getLast())
                    .then()
                    .statusCode(400);
        }
    }

    @Test
    @TestSecurity(
            user = LIBRARIAN,
            roles = {"music_librarian"})
    void changeover_isSavedAndCountsBetweenPieces() throws Exception {
        // March, interval, march, march: only the last two follow each other
        for (int i = 0; i < 2; i++) {
            given().contentType(ContentType.JSON)
                    .body(Map.of("type", "SHEET", "sheetId", sheetId))
                    .post("/api/sheet-collections/{id}/items", collectionId)
                    .then()
                    .statusCode(204);
        }
        Map<String, String> setlist = Map.of("name", "Renamed", "type", "SETLIST", "startTime", "19:30");
        for (String refused : List.of("PT-1M", "PT24H")) {
            Map<String, String> body = new HashMap<>(setlist);
            body.put("changeover", refused);
            given().contentType(ContentType.JSON)
                    .body(body)
                    .put("/api/sheet-collections/{id}", collectionId)
                    .then()
                    .statusCode(400);
        }
        Map<String, String> body = new HashMap<>(setlist);
        body.put("changeover", "PT1M30S");
        given().contentType(ContentType.JSON)
                .body(body)
                .put("/api/sheet-collections/{id}", collectionId)
                .then()
                .statusCode(204);

        given().get("/api/sheet-collections/{id}", collectionId).then().body("changeover", equalTo("PT1M30S"));
        runningOrder()
                .body("entries.startsAt", contains("19:30:00", "19:33:00", "19:53:00", "19:58:00"))
                .body("changeovers", equalTo("PT1M30S"))
                .body("endsAt", equalTo("20:01:00"));
        String programme = text(given().get("/api/sheet-collections/{id}/toc", collectionId)
                .then()
                .extract()
                .asByteArray());
        assertTrue(programme.contains("The times include 1:30 between the pieces."), programme);
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    void hiddenCollection_isNotFound() {
        // New collections aren't released
        runningOrder().statusCode(404);
    }

    @Test
    @TestSecurity(
            user = LIBRARIAN,
            roles = {"music_librarian"})
    void programmePdf_showsTheTimes_butNotForGuests() throws Exception {
        String programme = text(given().get("/api/sheet-collections/{id}/toc", collectionId)
                .then()
                .statusCode(200)
                .extract()
                .asByteArray());
        assertTrue(programme.contains("Starts 19:30, ends about 19:53"), programme);
        assertTrue(programme.contains("19:33 Interval 20:00"), programme);
        assertTrue(programme.contains("Total 23:20"), programme);

        ShareEntity share = new ShareEntity();
        share.setResourceType(ShareType.COLLECTION);
        share.setResourceId(UUID.fromString(collectionId));
        share.setCreatorUserId(LIBRARIAN);
        QuarkusTransaction.requiringNew().run(() -> shareRepository.persist(share));
        shareToken = share.getId();

        String guests = text(given().get("/api/public/shares/{token}/toc", shareToken)
                .then()
                .statusCode(200)
                .extract()
                .asByteArray());
        assertTrue(guests.contains("Interval"), guests);
        assertFalse(guests.contains("19:3"), guests);
        assertTrue(guests.contains("Total 3:20"), guests);
    }
}
