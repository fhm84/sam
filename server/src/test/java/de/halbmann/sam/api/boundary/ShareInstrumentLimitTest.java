package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionType;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.shares.boundary.ShareRepository;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * A collection share link limited to some instruments (access model, task 14): a substitute gets
 * the setlist's parts for their instrument, and nothing of the other sections, on the guest page,
 * in the ZIP and per part.
 */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
@OidcSecurity(claims = @Claim(key = "sub", value = "sub-share-limit"))
class ShareInstrumentLimitTest {

    @Inject
    SheetCollectionService collectionService;

    @Inject
    ShareRepository shareRepository;

    private final String suffix = UUID.randomUUID().toString().substring(0, 8).toUpperCase();
    private final String trumpetName = "Trompete " + suffix;
    private final String tubaName = "Tuba " + suffix;
    private final List<String> instrumentIds = new ArrayList<>();
    private final List<UUID> shareIds = new ArrayList<>();
    private String trumpetId;
    private String tubaId;
    private String sheetId;
    private String collectionId;
    private String trumpetPartId;
    private String tubaPartId;

    @BeforeEach
    void createCollectionWithTrumpetAndTubaParts() {
        trumpetId = instrument("TROMPETE_SL_" + suffix, trumpetName);
        tubaId = instrument("TUBA_SL_" + suffix, tubaName);
        sheetId = given().contentType(ContentType.JSON)
                .body(Map.of("title", "Konzertmarsch " + suffix))
                .post("/api/sheets")
                .then()
                .statusCode(200)
                .extract()
                .path("id");
        trumpetPartId = part(trumpetId);
        tubaPartId = part(tubaId);

        SheetCollection collection = new SheetCollection();
        collection.setName("Herbstkonzert " + suffix);
        collection.setType(CollectionType.SETLIST);
        collectionId = collectionService.add(collection).getId().toString();
        CreateCollectionItem item = new CreateCollectionItem();
        item.setType(CollectionItemType.SHEET);
        item.setSheetId(UUID.fromString(sheetId));
        collectionService.addItem(collectionId, item);
    }

    @AfterEach
    void deleteData() {
        QuarkusTransaction.requiringNew().run(() -> shareIds.forEach(shareRepository::deleteById));
        collectionService.delete(collectionId);
        given().delete("/api/sheets/{id}", sheetId);
        instrumentIds.forEach(id -> given().delete("/api/instruments/{id}", id));
    }

    private String instrument(String id, String name) {
        given().contentType(ContentType.JSON)
                .body(Map.of("id", id, "name", name))
                .post("/api/instruments")
                .then()
                .statusCode(200);
        instrumentIds.add(id);
        return id;
    }

    /** Adds a part for the instrument with an uploaded PDF; returns the instrumentation's ID. */
    private String part(String instrumentId) {
        given().contentType(ContentType.JSON)
                .body(Map.of("instrumentId", instrumentId))
                .post("/api/sheets/{id}/instrumentations", sheetId)
                .then()
                .statusCode(200);
        String instrumentationId = given().get("/api/sheets/{id}/instrumentations", sheetId)
                .then()
                .statusCode(200)
                .extract()
                .path("find { it.instrument.id == '" + instrumentId + "' }.id");
        byte[] pdf = ("%PDF-1.4\n% " + UUID.randomUUID() + "\n%%EOF\n").getBytes(StandardCharsets.US_ASCII);
        given().multiPart("file", "scan.pdf", pdf, "application/pdf")
                .multiPart("type", "PART")
                .post("/api/sheets/" + sheetId + "/instrumentations/" + instrumentationId + "/documents")
                .then()
                .statusCode(200);
        return instrumentationId;
    }

    private String share(String resourceType, String resourceId, List<String> instruments) {
        Map<String, Object> body = new HashMap<>();
        body.put("resourceType", resourceType);
        body.put("resourceId", resourceId);
        body.put("instrumentIds", instruments);
        String token = given().contentType(ContentType.JSON)
                .body(body)
                .post("/api/shares")
                .then()
                .statusCode(200)
                .extract()
                .path("id");
        shareIds.add(UUID.fromString(token));
        return token;
    }

    /** Uploads a PDF without a document type to the part, or to the sheet itself. */
    private void uploadUntyped(String instrumentationId) {
        String target = instrumentationId == null ? "" : "/instrumentations/" + instrumentationId;
        byte[] pdf = ("%PDF-1.4\n% " + UUID.randomUUID() + "\n%%EOF\n").getBytes(StandardCharsets.US_ASCII);
        given().multiPart("file", "scan.pdf", pdf, "application/pdf")
                .post("/api/sheets/" + sheetId + target + "/documents")
                .then()
                .statusCode(200);
    }

    private static List<String> zipEntries(String token) throws Exception {
        return zipEntries(token, "");
    }

    private static List<String> zipEntries(String token, String query) throws Exception {
        byte[] zip = given().get("/api/public/shares/{t}/download" + query, token)
                .then()
                .statusCode(200)
                .extract()
                .asByteArray();
        List<String> names = new ArrayList<>();
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (ZipEntry entry = in.getNextEntry(); entry != null; entry = in.getNextEntry()) {
                names.add(entry.getName());
            }
        }
        return names;
    }

    @Test
    void limitedLink_listsOnlyItsInstrumentsParts() {
        String token = share("COLLECTION", collectionId, List.of(trumpetId));

        given().get("/api/public/shares/{t}", token)
                .then()
                .statusCode(200)
                .body("instrumentNames", contains(trumpetName))
                .body("sheets", hasSize(1))
                .body("sheets[0].instrumentations.id", contains(trumpetPartId));
    }

    @Test
    void limitedLink_downloadsOnlyItsInstrumentsParts() throws Exception {
        String token = share("COLLECTION", collectionId, List.of(trumpetId));

        given().get("/api/public/shares/{t}/download/{i}", token, trumpetPartId)
                .then()
                .statusCode(200);
        given().get("/api/public/shares/{t}/download/{i}", token, tubaPartId)
                .then()
                .statusCode(403);

        List<String> entries = zipEntries(token);
        assertEquals(1, entries.size(), entries.toString());
        assertEquals(true, entries.get(0).contains(trumpetName), entries.toString());
    }

    /**
     * A full score filed under the trumpet part shows every other section: a link limited to
     * instruments leaves it out, as substitutes' reading does (ADR-0021), in the ZIP of any type
     * and in the part's download.
     */
    @Test
    void limitedLink_leavesOutAFullScoreFiledUnderItsPart() throws Exception {
        byte[] score = ("%PDF-1.4\n% score " + UUID.randomUUID() + "\n%%EOF\n").getBytes(StandardCharsets.US_ASCII);
        given().multiPart("file", "partitur.pdf", score, "application/pdf")
                .multiPart("type", "FULL_SCORE")
                .post("/api/sheets/" + sheetId + "/instrumentations/" + trumpetPartId + "/documents")
                .then()
                .statusCode(200);
        String token = share("COLLECTION", collectionId, List.of(trumpetId));

        given().get("/api/public/shares/{t}/download?type=FULL_SCORE", token)
                .then()
                .statusCode(204);
        // Only the trumpet part's own PDF: one file, not a ZIP with the score
        given().get("/api/public/shares/{t}/download/{i}", token, trumpetPartId)
                .then()
                .statusCode(200)
                .contentType("application/pdf");
    }

    /** A part whose only file is a full score offers no download on a limited link's page. */
    @Test
    void limitedLink_showsNoDownloadForAPartWithOnlyAFullScore() {
        String conductorId = instrument("DIREKTION_SL_" + suffix, "Direktion " + suffix);
        given().contentType(ContentType.JSON)
                .body(Map.of("instrumentId", conductorId))
                .post("/api/sheets/{id}/instrumentations", sheetId)
                .then()
                .statusCode(200);
        String conductorPartId = given().get("/api/sheets/{id}/instrumentations", sheetId)
                .then()
                .statusCode(200)
                .extract()
                .path("find { it.instrument.id == '" + conductorId + "' }.id");
        byte[] score = ("%PDF-1.4\n% score " + UUID.randomUUID() + "\n%%EOF\n").getBytes(StandardCharsets.US_ASCII);
        given().multiPart("file", "partitur.pdf", score, "application/pdf")
                .multiPart("type", "FULL_SCORE")
                .post("/api/sheets/" + sheetId + "/instrumentations/" + conductorPartId + "/documents")
                .then()
                .statusCode(200);

        String limited = share("COLLECTION", collectionId, List.of(conductorId));
        given().get("/api/public/shares/{t}", limited)
                .then()
                .statusCode(200)
                .body("sheets[0].instrumentations.hasAttachments", contains(false));
        given().get("/api/public/shares/{t}/download/{i}", limited, conductorPartId)
                .then()
                .statusCode(204);

        // An unlimited link covers the score
        String unlimited = share("COLLECTION", collectionId, null);
        given().get("/api/public/shares/{t}", unlimited)
                .then()
                .statusCode(200)
                .body(
                        "sheets[0].instrumentations.find { it.id == '" + conductorPartId + "' }.hasAttachments",
                        is(true));
    }

    @Test
    void unlimitedLink_coversEveryPart() throws Exception {
        String token = share("COLLECTION", collectionId, null);

        given().get("/api/public/shares/{t}", token)
                .then()
                .statusCode(200)
                .body("instrumentNames", empty())
                .body("sheets[0].instrumentations", hasSize(2));
        given().get("/api/public/shares/{t}/download/{i}", token, tubaPartId)
                .then()
                .statusCode(200);
        assertEquals(2, zipEntries(token).size());
    }

    /** The guest page lists such files, so its "download all" must not leave them out silently. */
    @Test
    void downloadAll_includesPartFilesWithoutAType() throws Exception {
        uploadUntyped(tubaPartId);
        String everyPart = share("COLLECTION", collectionId, null);
        assertEquals(3, zipEntries(everyPart).size());
        assertEquals(2, zipEntries(everyPart, "?type=PART").size());

        String limited = share("COLLECTION", collectionId, List.of(trumpetId));
        assertEquals(1, zipEntries(limited).size());
    }

    /** Without a type, a file of the sheet itself may be the score: the page lists it on its own. */
    @Test
    void sheetLink_downloadAll_includesUntypedFilesOfThePartsOnly() throws Exception {
        uploadUntyped(tubaPartId);
        uploadUntyped(null);
        String token = share("SHEET", sheetId, null);

        List<String> entries = zipEntries(token);
        assertEquals(3, entries.size(), entries.toString());
        assertEquals(2, entries.stream().filter(e -> e.contains(tubaName)).count(), entries.toString());
        assertEquals(1, entries.stream().filter(e -> e.contains(trumpetName)).count(), entries.toString());

        given().get("/api/public/shares/{t}/download?type=LYRICS", token).then().statusCode(204);
    }

    @Test
    void sharesList_showsTheInstruments() {
        String token = share("COLLECTION", collectionId, List.of(trumpetId));

        given().get("/api/shares")
                .then()
                .statusCode(200)
                .body("data.find { it.id == '" + token + "' }.instrumentIds", contains(trumpetId))
                .body("data.find { it.id == '" + token + "' }.instrumentNames", contains(trumpetName));
    }

    @Test
    void onlyCollectionLinks_canBeLimited() {
        given().contentType(ContentType.JSON)
                .body(Map.of("resourceType", "SHEET", "resourceId", sheetId, "instrumentIds", List.of(trumpetId)))
                .post("/api/shares")
                .then()
                .statusCode(400);
    }

    @Test
    void unknownInstrument_isRejected() {
        given().contentType(ContentType.JSON)
                .body(Map.of(
                        "resourceType",
                        "COLLECTION",
                        "resourceId",
                        collectionId,
                        "instrumentIds",
                        List.of("NO_SUCH_INSTRUMENT_" + suffix)))
                .post("/api/shares")
                .then()
                .statusCode(404);
    }

    @Test
    void collectionInstruments_listsThoseWithPartsByLabel() {
        instrument("AAA_SL_" + suffix, "Zugposaune " + suffix); // no part in the collection

        given().get("/api/sheet-collections/{id}/instruments", collectionId)
                .then()
                .statusCode(200)
                .body("instrument.id", contains(trumpetId, tubaId))
                .body("pieceCount", contains(1, 1));
    }

    @Test
    void sharesList_pairsIdsAndNames() {
        // The ID sorts before the trumpet's, the label after it
        String tromboneId = instrument("AAA_SL_" + suffix, "Zugposaune " + suffix);
        String token = share("COLLECTION", collectionId, List.of(tromboneId, trumpetId));

        given().get("/api/shares")
                .then()
                .statusCode(200)
                .body("data.find { it.id == '" + token + "' }.instrumentIds", contains(trumpetId, tromboneId))
                .body(
                        "data.find { it.id == '" + token + "' }.instrumentNames",
                        contains(trumpetName, "Zugposaune " + suffix));
    }

    @Test
    void instrument_limitingAnActiveLink_cantBeDeletedUntilRevoked() {
        String tromboneId = instrument("AAA_SL_" + suffix, "Zugposaune " + suffix);
        String token = share("COLLECTION", collectionId, List.of(tromboneId));

        given().delete("/api/instruments/{id}", tromboneId).then().statusCode(409);

        given().delete("/api/shares/{id}", token).then().statusCode(204);
        given().delete("/api/instruments/{id}", tromboneId).then().statusCode(204);
        instrumentIds.remove(tromboneId);
    }
}
