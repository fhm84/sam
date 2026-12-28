package de.halbmann.sam.business.downloads.exporter;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.api.entity.collections.PartsFormat;
import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.shared.controller.FileContent;
import de.halbmann.sam.business.shared.exception.ValidationException;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.IntStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.Test;

/** The formats of "download my parts" and how they are found. */
@QuarkusTest
class PartsExportersTest {

    @Inject
    PartsExporters exporters;

    private static PartsExport.PartFile file(UUID documentId, String name, String mimeType) {
        FileContent content = () -> new ByteArrayInputStream(name.getBytes(StandardCharsets.UTF_8));
        return new PartsExport.PartFile(documentId, name, mimeType, content);
    }

    private static PartsExport.PartFile file(String name, String mimeType) {
        return file(UUID.randomUUID(), name, mimeType);
    }

    private static PartsExport.Piece piece(String position, PartsExport.Part... parts) {
        return new PartsExport.Piece(position, "Piece " + position, null, List.of(parts));
    }

    private static PartsExport.Part part(String label, PartsExport.PartFile... files) {
        return new PartsExport.Part(label, false, List.of(files));
    }

    private static PartsExport concert(PartsExport.Piece... pieces) {
        return new PartsExport("Concert", null, "Concert – My parts", List.of(pieces));
    }

    private static Map<String, String> unzip(ExportResult result) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        result.body().write(out);
        Map<String, String> files = new LinkedHashMap<>();
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(out.toByteArray()))) {
            for (ZipEntry entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
                files.put(entry.getName(), new String(zip.readAllBytes(), StandardCharsets.UTF_8));
            }
        }
        return files;
    }

    @Test
    void findsEachFormatByItsId() {
        assertEquals("ZIP", exporters.require("ZIP").id());
        assertEquals("MERGED_PDF", exporters.require("MERGED_PDF").id());
    }

    @Test
    void refusesAnUnknownFormat() {
        assertThrows(ValidationException.class, () -> exporters.require("NOPE"));
        assertThrows(ValidationException.class, () -> exporters.require(null));
    }

    @Test
    void refusesTwoFormatsWithTheSameId() {
        List<PartsExporter> twice = List.of(new ZipPartsExporter(), new ZipPartsExporter());
        assertThrows(IllegalStateException.class, () -> PartsExporters.byId(twice));
    }

    private static PartsExporter app(String id, String label) {
        return new PartsExporter() {
            @Override
            public String id() {
                return id;
            }

            @Override
            public String label() {
                return label;
            }

            @Override
            public boolean experimental() {
                return true;
            }

            @Override
            public Optional<ExportResult> export(PartsExport parts, Locale locale) {
                return Optional.empty();
            }
        };
    }

    @Test
    void listsTheGeneralFormatsFirst_thenTheAppsByName() {
        List<PartsFormat> formats = PartsExporters.formats(List.of(
                app("A", "newApp"), new MergedPdfPartsExporter(), app("B", "Another App"), new ZipPartsExporter()));

        assertEquals(
                List.of("ZIP", "MERGED_PDF", "B", "A"),
                formats.stream().map(PartsFormat::getId).toList());
        assertEquals("Another App", formats.get(2).getLabel());
        assertEquals(
                List.of(false, false, true, true),
                formats.stream().map(PartsFormat::isExperimental).toList());
    }

    @Test
    void zip_numbersTheFiles_andHoldsACombinedScanOncePerPiece() throws IOException {
        UUID scan = UUID.randomUUID();
        PartsExport parts = concert(
                piece(
                        "01",
                        part("Trumpet 1", file(scan, "One – Trumpet 1.pdf", "application/pdf")),
                        part("Trumpet 2", file(scan, "One – Trumpet 2.pdf", "application/pdf"))),
                piece("02", part("Trumpet 1")),
                piece("Z/1", part("Trumpet 1", file(scan, "Encore.mp3", "audio/mpeg"))));

        ExportResult result =
                exporters.require("ZIP").export(parts, Locale.ENGLISH).orElseThrow();

        assertEquals("Concert – My parts.zip", result.filename());
        assertEquals(
                Map.of("01 - One – Trumpet 1.pdf", "One – Trumpet 1.pdf", "Z_1 - Encore.mp3", "Encore.mp3"),
                unzip(result));
    }

    @Test
    void mergedPdf_doesntFit_whenAFileIsNoPdf() {
        PartsExport parts = concert(piece(
                "01",
                part("Trumpet 1", file("One.pdf", "application/pdf")),
                part("Trumpet 2", file("One.png", "image/png"))));

        assertEquals(Optional.empty(), exporters.require("MERGED_PDF").export(parts, Locale.ENGLISH));
    }

    @Test
    void mergedPdf_doesntFit_withTooManyFiles() {
        PartsExport.Piece[] pieces = IntStream.rangeClosed(0, PdfMerger.MAX_FILES)
                .mapToObj(i -> piece("" + i, part("Trumpet 1", file(i + ".pdf", "application/pdf"))))
                .toArray(PartsExport.Piece[]::new);
        PartsExport tooMany = concert(pieces);
        PartsExport asManyAsAllowed =
                concert(List.of(pieces).subList(1, pieces.length).toArray(PartsExport.Piece[]::new));

        PartsExporter mergedPdf = exporters.require("MERGED_PDF");
        assertEquals(Optional.empty(), mergedPdf.export(tooMany, Locale.ENGLISH));
        assertTrue(mergedPdf.export(asManyAsAllowed, Locale.ENGLISH).isPresent());
    }

    @Test
    void aFileUnderSeveralParts_keepsTheNameOfTheFirst() {
        UUID scan = UUID.randomUUID();
        PartsExport.PartFile first = file(scan, "Trumpet 1.pdf", "application/pdf");
        PartsExport parts = concert(piece(
                "01", part("Trumpet 1", first), part("Trumpet 2", file(scan, "Trumpet 2.pdf", "application/pdf"))));

        assertEquals(1, parts.files().size());
        assertSame(first, parts.files().getFirst());
    }
}
