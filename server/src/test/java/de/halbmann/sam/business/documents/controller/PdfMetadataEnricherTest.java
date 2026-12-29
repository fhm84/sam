package de.halbmann.sam.business.documents.controller;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertSame;

import com.sun.management.ThreadMXBean;
import de.halbmann.sam.api.entity.documents.DocumentDownload;
import de.halbmann.sam.api.entity.sheets.Genre;
import de.halbmann.sam.api.entity.sheets.Style;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.persons.entity.PersonEntity;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.management.ManagementFactory;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDDocumentInformation;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDStream;
import org.apache.pdfbox.pdmodel.encryption.AccessPermission;
import org.apache.pdfbox.pdmodel.encryption.StandardProtectionPolicy;
import org.junit.jupiter.api.Test;

class PdfMetadataEnricherTest {

    private final PdfMetadataEnricher enricher = new PdfMetadataEnricher();

    // ── helpers ─────────────────────────────────────────────────────────────

    private static byte[] minimalPdf() throws IOException {
        try (PDDocument doc = new PDDocument();
                ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            doc.addPage(new PDPage());
            doc.save(baos);
            return baos.toByteArray();
        }
    }

    private static DocumentDownload downloadFor(byte[] bytes, String mimeType) {
        return new DocumentDownload(
                new ByteArrayInputStream(bytes),
                UUID.randomUUID(),
                "test.pdf",
                bytes.length,
                mimeType,
                "deadbeef",
                null);
    }

    private static PDDocumentInformation readInfo(byte[] bytes) throws IOException {
        try (PDDocument doc = Loader.loadPDF(bytes)) {
            return doc.getDocumentInformation();
        }
    }

    private static byte[] readAll(InputStream stream) throws IOException {
        try (stream) {
            return stream.readAllBytes();
        }
    }

    private static SheetMusicEntity sheet(String title) {
        SheetMusicEntity s = new SheetMusicEntity();
        s.setTitle(title);
        return s;
    }

    private static PersonEntity person(String name) {
        PersonEntity m = new PersonEntity();
        m.setName(name);
        return m;
    }

    private static InstrumentEntity instrument(String name, String displayName) {
        InstrumentEntity i = new InstrumentEntity();
        i.setId(name);
        i.setName(name);
        i.setDisplayName(displayName);
        return i;
    }

    private static InstrumentationEntity instrumentation(InstrumentEntity instrument, String partLabel) {
        InstrumentationEntity ie = new InstrumentationEntity();
        ie.setInstrument(instrument);
        ie.setPartLabel(partLabel);
        return ie;
    }

    // ── tests ────────────────────────────────────────────────────────────────

    @Test
    void nonPdfIsReturnedUnchanged() {
        DocumentDownload original = downloadFor(new byte[] {1, 2, 3}, "image/png");
        DocumentDownload result = enricher.enrich(original, sheet("Anything"), null);
        assertSame(original, result, "non-PDF download must be returned as-is");
    }

    @Test
    void titleIsInjectedFromSheet() throws IOException {
        byte[] pdf = minimalPdf();
        DocumentDownload result = enricher.enrich(downloadFor(pdf, "application/pdf"), sheet("Polka ins Glück"), null);
        PDDocumentInformation info = readInfo(readAll(result.stream()));
        assertThat(info.getTitle(), is("Polka ins Glück"));
    }

    @Test
    void authorContainsBothComposerAndArranger() throws IOException {
        SheetMusicEntity s = sheet("Test");
        s.setComposer(person("Anton Gälle"));
        s.setArranger(person("Mathias Gronert"));

        DocumentDownload result = enricher.enrich(downloadFor(minimalPdf(), "application/pdf"), s, null);
        PDDocumentInformation info = readInfo(readAll(result.stream()));
        assertThat(info.getAuthor(), is("Anton Gälle, arr. Mathias Gronert"));
    }

    @Test
    void authorIsComposerAloneWhenNoArranger() throws IOException {
        SheetMusicEntity s = sheet("Test");
        s.setComposer(person("Anton Gälle"));

        DocumentDownload result = enricher.enrich(downloadFor(minimalPdf(), "application/pdf"), s, null);
        PDDocumentInformation info = readInfo(readAll(result.stream()));
        assertThat(info.getAuthor(), is("Anton Gälle"));
        assertThat(info.getAuthor(), not(containsString("arr.")));
    }

    @Test
    void subjectIsInstrumentNameWithPartLabel() throws IOException {
        SheetMusicEntity s = sheet("Test");
        InstrumentationEntity ie = instrumentation(instrument("Trumpet", "Trompete"), "2");

        DocumentDownload result = enricher.enrich(downloadFor(minimalPdf(), "application/pdf"), s, ie);
        PDDocumentInformation info = readInfo(readAll(result.stream()));
        assertThat(info.getSubject(), is("Trompete 2"));
    }

    @Test
    void subjectIsInstrumentNameOnlyWhenPartLabelIsNull() throws IOException {
        SheetMusicEntity s = sheet("Test");
        InstrumentationEntity ie = instrumentation(instrument("Flute", "Flöte"), null);

        DocumentDownload result = enricher.enrich(downloadFor(minimalPdf(), "application/pdf"), s, ie);
        PDDocumentInformation info = readInfo(readAll(result.stream()));
        assertThat(info.getSubject(), is("Flöte"));
    }

    @Test
    void subjectFallsBackToGenreAndStyleAtSheetLevel() throws IOException {
        SheetMusicEntity s = sheet("Test");
        s.setGenre(Genre.MARCH);
        s.setStyle(Style.TRADITIONAL);

        DocumentDownload result = enricher.enrich(downloadFor(minimalPdf(), "application/pdf"), s, null);
        PDDocumentInformation info = readInfo(readAll(result.stream()));
        assertThat(info.getSubject(), is("MARCH, TRADITIONAL"));
    }

    @Test
    void keywordsIncludeTagsIswcAndGema() throws IOException {
        SheetMusicEntity s = sheet("Test");
        s.setTags(Set.of("christmas", "outdoor"));
        s.setIswc("T-123456789-0");
        s.setGemaWorkNumber("12345678");

        DocumentDownload result = enricher.enrich(downloadFor(minimalPdf(), "application/pdf"), s, null);
        String keywords = readInfo(readAll(result.stream())).getKeywords();

        assertThat(Arrays.asList(keywords.split(", ")), hasItems("christmas", "outdoor"));
        assertThat(keywords, containsString("ISWC:T-123456789-0"));
        assertThat(keywords, containsString("GEMA:12345678"));
    }

    @Test
    void creatorIsAlwaysSetToSam() throws IOException {
        // no sheet context at all
        DocumentDownload result = enricher.enrich(downloadFor(minimalPdf(), "application/pdf"), null, null);
        PDDocumentInformation info = readInfo(readAll(result.stream()));
        assertThat(info.getCreator(), is("SAM"));
    }

    @Test
    void noMetadataInjectedWhenSheetIsNull() throws IOException {
        DocumentDownload result = enricher.enrich(downloadFor(minimalPdf(), "application/pdf"), null, null);
        PDDocumentInformation info = readInfo(readAll(result.stream()));
        assertThat(info.getTitle(), nullValue());
        assertThat(info.getAuthor(), nullValue());
        assertThat(info.getSubject(), nullValue());
        assertThat(info.getKeywords(), nullValue());
    }

    @Test
    void returnedSizeMatchesActualEnrichedByteLength() throws IOException {
        SheetMusicEntity s = sheet("Size Check");
        s.setComposer(person("Some Composer"));

        DocumentDownload result = enricher.enrich(downloadFor(minimalPdf(), "application/pdf"), s, null);
        byte[] enrichedBytes = readAll(result.stream());
        assertThat(result.size(), is((long) enrichedBytes.length));
    }

    /** With uploads of up to 100 MB, a few downloads at once must not fill the server's heap. */
    @Test
    void largePdfIsNotLoadedIntoMemory() throws IOException {
        int size = 30 * 1024 * 1024;
        byte[] pdf = largePdf(size);
        SheetMusicEntity sheet = sheet("Large scan");
        enricher.enrich(downloadFor(minimalPdf(), "application/pdf"), sheet, null).stream()
                .close(); // loads PDFBox's classes, which would count below

        ThreadMXBean threads = (ThreadMXBean) ManagementFactory.getThreadMXBean();
        long before = threads.getCurrentThreadAllocatedBytes();
        DocumentDownload result = enricher.enrich(downloadFor(pdf, "application/pdf"), sheet, null);
        try (InputStream in = result.stream()) {
            in.transferTo(OutputStream.nullOutputStream());
        }
        long allocated = threads.getCurrentThreadAllocatedBytes() - before;

        assertThat(result.size(), greaterThan((long) size));
        assertThat("bytes allocated for a 30 MB file", allocated, lessThan(size / 2L));
    }

    private static byte[] largePdf(int size) throws IOException {
        byte[] scan = new byte[size];
        new Random(1).nextBytes(scan);
        try (PDDocument doc = new PDDocument();
                ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            doc.addPage(new PDPage());
            doc.getDocumentCatalog()
                    .getCOSObject()
                    .setItem(COSName.getPDFName("Scan"), new PDStream(doc, new ByteArrayInputStream(scan)));
            doc.save(baos);
            return baos.toByteArray();
        }
    }

    @Test
    void temporaryFilesAreGoneOnceTheStreamIsClosed() throws IOException {
        Set<Path> before = temporaryFiles();
        enricher.enrich(downloadFor(minimalPdf(), "application/pdf"), sheet("Test"), null).stream()
                .close();
        enricher.enrich(downloadFor(new byte[] {0x25, 0x50}, "application/pdf"), sheet("Test"), null).stream()
                .close();
        assertThat(temporaryFiles(), is(before));
    }

    private static Set<Path> temporaryFiles() throws IOException {
        try (Stream<Path> files = Files.list(Path.of(System.getProperty("java.io.tmpdir")))) {
            return files.filter(f -> f.getFileName().toString().startsWith("sam-download-"))
                    .collect(Collectors.toSet());
        }
    }

    @Test
    void corruptedPdfFallsBackGracefully() throws IOException {
        byte[] garbage = new byte[] {0x25, 0x50, 0x44, 0x00, (byte) 0xFF}; // not a valid PDF
        DocumentDownload original = downloadFor(garbage, "application/pdf");

        DocumentDownload result = enricher.enrich(original, sheet("Test"), null);

        // no exception; content, size and checksum preserved from the original
        assertThat(readAll(result.stream()), is(garbage));
        assertThat(result.size(), is(original.size()));
        assertThat(result.checksumSha256(), is(original.checksumSha256()));
    }

    /** Bought sheet music: opens without a password, but restricts what may be done with it. */
    @Test
    void protectedPdfIsServedAsItIs() throws IOException {
        byte[] bought;
        try (PDDocument doc = new PDDocument();
                ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            doc.addPage(new PDPage());
            doc.protect(new StandardProtectionPolicy("owner", "", new AccessPermission()));
            doc.save(baos);
            bought = baos.toByteArray();
        }

        DocumentDownload result = enricher.enrich(downloadFor(bought, "application/pdf"), sheet("Test"), null);

        assertThat(readAll(result.stream()), is(bought));
        assertThat(result.size(), is((long) bought.length));
    }
}
