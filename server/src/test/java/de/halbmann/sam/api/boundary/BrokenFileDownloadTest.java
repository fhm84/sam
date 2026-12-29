package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.documents.controller.DocumentStore;
import de.halbmann.sam.business.documents.entity.DocumentEntity;
import de.halbmann.sam.business.sheets.controller.InstrumentationService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.storage.api.FileSystemWrapper;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.RestAssured;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.encryption.AccessPermission;
import org.apache.pdfbox.pdmodel.encryption.StandardProtectionPolicy;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** Downloads with a file SAM can't process or that is gone: it arrives, is named, or the download fails. */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class BrokenFileDownloadTest {

    private static final String TRUMPET = "BROKEN_FILE_TRUMPET";

    @Inject
    TestInstruments testInstruments;

    @Inject
    SheetService sheetService;

    @Inject
    InstrumentationService instrumentationService;

    @Inject
    DocumentStore documentStore;

    @Inject
    AttachmentLinkService attachmentLinkService;

    @Inject
    FileSystemWrapper filesystem;

    private String sheetId;
    private String partId;

    @BeforeEach
    void createSheet() {
        testInstruments.ensure(TRUMPET, "Broken File Trumpet");
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle("BrokenFile " + UUID.randomUUID());
        sheetId = sheetService.addSheet(sheet).getId().toString();
        CreateInstrumentation part = new CreateInstrumentation();
        part.setInstrumentId(TRUMPET);
        partId =
                instrumentationService.addInstrumentation(sheetId, part).getId().toString();
    }

    @AfterEach
    void deleteSheet() {
        sheetService.deleteSheet(sheetId);
    }

    /** @param openPassword empty for a PDF that opens, but restricts what may be done with it */
    private static byte[] protectedPdf(String openPassword) throws IOException {
        try (PDDocument document = new PDDocument();
                ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            document.addPage(new PDPage());
            document.getDocumentInformation().setTitle(UUID.randomUUID().toString());
            AccessPermission readOnly = new AccessPermission();
            readOnly.setCanModify(false);
            document.protect(new StandardProtectionPolicy("owner", openPassword, readOnly));
            document.save(out);
            return out.toByteArray();
        }
    }

    private String linkToPart(byte[] content, String name, String mimeSuffix) throws Exception {
        String attachment = documentStore
                .save(name + mimeSuffix, new ByteArrayInputStream(content), AttachmentType.PART)
                .attachment()
                .getId()
                .toString();
        attachmentLinkService.linkAttachmentToInstrumentation(attachment, partId);
        return attachment;
    }

    private void loseFile(String attachment) throws IOException {
        DocumentEntity document = QuarkusTransaction.requiringNew()
                .call(() -> attachmentLinkService
                        .loadAttachmentEntitiesByIds(List.of(UUID.fromString(attachment)))
                        .getFirst()
                        .getDocument());
        filesystem.delete(document.getPath());
    }

    private String partDocuments() {
        return "/api/sheets/" + sheetId + "/instrumentations/" + partId + "/documents";
    }

    @Test
    void aPdfWithUsageRestrictions_isServedAsItIs() throws Exception {
        byte[] bought = protectedPdf("");
        String attachment = linkToPart(bought, "bought", ".pdf");

        byte[] download = given().get(partDocuments() + "/" + attachment)
                .then()
                .statusCode(200)
                .contentType("application/pdf")
                .extract()
                .asByteArray();

        assertArrayEquals(bought, download);
    }

    @Test
    void aPdfThatCantBeMerged_isNamedInTheMergedOne() throws Exception {
        linkToPart(protectedPdf("secret"), "locked", ".pdf");

        byte[] merged = given().header("Accept-Language", "de")
                .queryParam("format", "MERGED_PDF")
                .get(partDocuments() + "/batch")
                .then()
                .statusCode(200)
                .contentType("application/pdf")
                .extract()
                .asByteArray();

        try (PDDocument pdf = Loader.loadPDF(merged)) {
            assertEquals(1, pdf.getNumberOfPages());
            String text = new PDFTextStripper().getText(pdf);
            assertTrue(text.contains("Diese Datei fehlt hier"), text);
            assertTrue(text.contains("Broken File Trumpet"), text);
        }
    }

    @Test
    void aLostFile_failsTheZip() throws Exception {
        loseFile(linkToPart(UUID.randomUUID().toString().getBytes(), "lost", ".txt"));

        given().get(partDocuments() + "/batch").then().statusCode(500);
        given().queryParam("format", "ZIP")
                .get("/api/sheets/" + sheetId + "/export")
                .then()
                .statusCode(500);
    }

    /**
     * Read late, so that the server still has a part to send when it finds the file missing. How much
     * that takes depends on the system's buffers, hence several sizes.
     */
    @ParameterizedTest
    @ValueSource(ints = {80, 100, 120, 150, 250, 500, 1000, 2500})
    void aLostFile_breaksOffAZipAlreadyUnderway(int kilobytes) throws Exception {
        byte[] noise = new byte[kilobytes << 10];
        new Random().nextBytes(noise);
        String large = linkToPart(noise, "large", ".mp3");
        String lost = linkToPart(UUID.randomUUID().toString().getBytes(), "lost", ".txt");
        loseFile(lost);
        String body = "{\"ids\":[\"" + large + "\",\"" + lost + "\"],\"format\":\"ZIP\"}";
        String request = "POST /api/documents/batch HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\n"
                + "Content-Length: " + body.length() + "\r\n\r\n" + body;

        ByteArrayOutputStream received = new ByteArrayOutputStream();
        try (Socket socket = new Socket()) {
            socket.setReceiveBufferSize(4096);
            socket.setSoTimeout(10_000);
            socket.connect(new InetSocketAddress("localhost", RestAssured.port));
            socket.getOutputStream().write(request.getBytes(StandardCharsets.US_ASCII));
            Thread.sleep(300);
            socket.getInputStream().transferTo(received);
        } catch (SocketTimeoutException e) {
            throw new AssertionError("The connection stayed open", e);
        } catch (IOException e) {
            // Cut off, as it should be; not every system reports that as an error
        }

        String response = received.toString(StandardCharsets.ISO_8859_1);
        assertTrue(response.startsWith("HTTP/1.1 200"), "had begun");
        assertFalse(response.endsWith("0\r\n\r\n"), "ended like a complete download");
    }
}
