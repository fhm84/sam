package de.halbmann.sam.business.downloads.exporter;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.shared.exception.StorageException;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.NoSuchFileException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.junit.jupiter.api.Test;

/** The ZIP against the MobileSheets manual; whether the app imports it needs a device. */
class MobileSheetsPartsExporterTest {

    private final MobileSheetsPartsExporter exporter = new MobileSheetsPartsExporter();

    private static byte[] pdf(int pages, PDRectangle size) throws IOException {
        try (PDDocument document = new PDDocument();
                ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            for (int i = 0; i < pages; i++) {
                document.addPage(new PDPage(size));
            }
            document.save(out);
            return out.toByteArray();
        }
    }

    private static PartsExport.PartFile file(UUID documentId, String mimeType, byte[] content) {
        return new PartsExport.PartFile(documentId, "x", mimeType, () -> new ByteArrayInputStream(content));
    }

    private static PartsExport.PartFile file(byte[] content) {
        return file(UUID.randomUUID(), "application/pdf", content);
    }

    private static PartsExport.Part part(PartsExport.PartFile... files) {
        return new PartsExport.Part("Trumpet", false, List.of(files));
    }

    private static PartsExport.Piece piece(String title, String composer, PartsExport.Part... parts) {
        return new PartsExport.Piece("01", title, composer, List.of(parts));
    }

    private static PartsExport concert(PartsExport.Piece... pieces) {
        return new PartsExport("Frühling; 2027", null, "Frühling – Meine Stimmen", List.of(pieces));
    }

    private Map<String, byte[]> export(PartsExport parts) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        exporter.export(parts, Locale.GERMAN).orElseThrow().body().write(out);
        Map<String, byte[]> files = new LinkedHashMap<>();
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(out.toByteArray()))) {
            for (ZipEntry entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
                files.put(entry.getName(), zip.readAllBytes());
            }
        }
        return files;
    }

    @Test
    void listsThePagesOfEachPiece_inOneSetlist() throws IOException {
        UUID scan = UUID.randomUUID();
        byte[] twoPages = pdf(2, PDRectangle.A4);
        Map<String, byte[]> files = export(concert(
                piece("Eins", "Antonín Dvořák", part(file(pdf(3, PDRectangle.A5)))),
                piece("Nur Papier", null, part()),
                piece("Keine Stimme", null),
                // A scan filed under both parts is merged once
                piece(
                        "Zwei",
                        null,
                        part(file(scan, "application/pdf", twoPages)),
                        part(file(scan, "application/pdf", twoPages), file(pdf(1, PDRectangle.A4)))),
                piece("Drei", null, part(file(pdf(1, PDRectangle.A6))))));

        assertEquals(
                List.of("Frühling – Meine Stimmen.csv", "Frühling – Meine Stimmen.pdf"), List.copyOf(files.keySet()));
        assertEquals("""
                title;pages;composers;setlists
                Eins;1-3;Antonín Dvořák;Frühling, 2027
                Zwei;4-6;;Frühling, 2027
                Drei;7-7;;Frühling, 2027
                """, new String(files.get("Frühling – Meine Stimmen.csv"), StandardCharsets.UTF_8));
        try (PDDocument pdf = Loader.loadPDF(files.get("Frühling – Meine Stimmen.pdf"))) {
            assertEquals(7, pdf.getNumberOfPages());
            // The page sizes tell the pieces apart
            assertEquals(PDRectangle.A5.getWidth(), pdf.getPage(2).getMediaBox().getWidth());
            assertEquals(PDRectangle.A4.getWidth(), pdf.getPage(3).getMediaBox().getWidth());
            assertEquals(PDRectangle.A6.getWidth(), pdf.getPage(6).getMediaBox().getWidth());
        }
    }

    @Test
    void isNotNamedLikeThePlainZip() throws IOException {
        PartsExport parts = concert(piece("Eins", null, part(file(pdf(1, PDRectangle.A4)))));

        ExportResult result = exporter.export(parts, Locale.GERMAN).orElseThrow();

        assertEquals("Frühling – Meine Stimmen (MobileSheets).zip", result.filename());
        assertEquals("application/zip", result.contentType());
    }

    @Test
    void valuesHoldNoSeparators() {
        assertEquals("a, b/c 'd' e", MobileSheetsPartsExporter.value("a; b|c \"d\"\r\ne "));
        assertEquals("", MobileSheetsPartsExporter.value(null));
    }

    @Test
    void doesntFit_whenAFileIsNoPdf() {
        PartsExport.PartFile image = file(UUID.randomUUID(), "image/png", new byte[0]);

        assertEquals(Optional.empty(), exporter.export(concert(piece("Eins", null, part(image))), Locale.GERMAN));
    }

    @Test
    void writesNothingWhenTheMergeFails_soTheResponseCanStillBeAnError() {
        PartsExport.PartFile gone = new PartsExport.PartFile(UUID.randomUUID(), "x", "application/pdf", () -> {
            throw new NoSuchFileException("ab/cd/abcd");
        });
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ExportResult result = exporter.export(concert(piece("Eins", null, part(gone))), Locale.GERMAN)
                .orElseThrow();

        assertThrows(StorageException.class, () -> result.body().write(out));
        assertEquals(0, out.size());
    }
}
