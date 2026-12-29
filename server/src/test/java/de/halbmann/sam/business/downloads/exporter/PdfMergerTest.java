package de.halbmann.sam.business.downloads.exporter;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.*;
import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import de.halbmann.sam.business.shared.controller.StreamWriter;
import de.halbmann.sam.business.shared.exception.ConflictException;
import de.halbmann.sam.business.shared.exception.StorageException;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.Semaphore;
import java.util.stream.Stream;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSInteger;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.PDResources;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.encryption.AccessPermission;
import org.apache.pdfbox.pdmodel.encryption.StandardProtectionPolicy;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageDestination;
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDDocumentOutline;
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineItem;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

class PdfMergerTest {

    // ── helpers ──────────────────────────────────────────────────────────────

    private static byte[] pdfWithPages(int pageCount) throws IOException {
        try (PDDocument doc = new PDDocument();
                ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            for (int i = 0; i < pageCount; i++) doc.addPage(new PDPage());
            doc.save(baos);
            return baos.toByteArray();
        }
    }

    private static PdfMerger.Source pdf(String label, byte[] content) {
        return new PdfMerger.Source(label, "application/pdf", () -> new ByteArrayInputStream(content));
    }

    private static PdfMerger.Source image(String label) {
        return new PdfMerger.Source(label, "image/png", () -> {
            throw new AssertionError("a file that isn't a PDF must not be opened");
        });
    }

    /** Its stored file can't be opened. */
    private static PdfMerger.Source gone(String label) {
        return new PdfMerger.Source(label, "application/pdf", () -> {
            throw new NoSuchFileException("ab/cd/abcd");
        });
    }

    private static List<String> bookmarkTitles(PDDocument doc) {
        PDDocumentOutline outline = doc.getDocumentCatalog().getDocumentOutline();
        if (outline == null) return List.of();
        List<String> titles = new ArrayList<>();
        PDOutlineItem item = outline.getFirstChild();
        while (item != null) {
            titles.add(item.getTitle());
            item = item.getNextSibling();
        }
        return titles;
    }

    private static byte[] merge(List<PdfMerger.Source> sources) throws IOException {
        StreamWriter writer = PdfMerger.merge(sources, Locale.ENGLISH);
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        writer.write(baos);
        return baos.toByteArray();
    }

    // ── tests ─────────────────────────────────────────────────────────────────

    @Test
    void eachPdfEntryGetsABookmark() throws IOException {
        byte[] p1 = pdfWithPages(1);
        byte[] p2 = pdfWithPages(2);

        List<PdfMerger.Source> entries = List.of(pdf("Trumpet 2", p1), pdf("Trombone 1", p2));

        try (PDDocument result = Loader.loadPDF(merge(entries))) {
            assertThat(bookmarkTitles(result), contains("Trumpet 2", "Trombone 1"));
        }
    }

    @Test
    void bookmarkTitlesMatchEntryLabels() throws IOException {
        byte[] p1 = pdfWithPages(1);
        byte[] p2 = pdfWithPages(1);
        byte[] p3 = pdfWithPages(1);

        List<PdfMerger.Source> entries = List.of(pdf("Flöte 1", p1), pdf("Flöte 2", p2), pdf("Klarinette", p3));

        try (PDDocument result = Loader.loadPDF(merge(entries))) {
            assertThat(bookmarkTitles(result), contains("Flöte 1", "Flöte 2", "Klarinette"));
        }
    }

    @Test
    void nonPdfEntriesAreSkipped() throws IOException {
        byte[] p1 = pdfWithPages(1);

        List<PdfMerger.Source> entries = List.of(pdf("Score", p1), image("Cover Image"));

        try (PDDocument result = Loader.loadPDF(merge(entries))) {
            assertThat(result.getNumberOfPages(), is(1));
            assertThat(bookmarkTitles(result), contains("Score"));
        }
    }

    @Test
    void returnsNullWhenNoPdfEntriesPresent() {
        List<PdfMerger.Source> entries = List.of(image("Cover"), image("Notes"));
        StreamWriter writer = PdfMerger.merge(entries, Locale.ENGLISH);
        assertNull(writer, "merge should return null when no PDF entries are present");
    }

    @Test
    void totalPageCountMatchesSumOfSourcePages() throws IOException {
        byte[] p1 = pdfWithPages(3);
        byte[] p2 = pdfWithPages(2);

        List<PdfMerger.Source> entries = List.of(pdf("Part A", p1), pdf("Part B", p2));

        try (PDDocument result = Loader.loadPDF(merge(entries))) {
            assertThat(result.getNumberOfPages(), is(5));
        }
    }

    @Test
    void bookmarksPointToDifferentPages() throws IOException {
        byte[] p1 = pdfWithPages(2); // pages 0-1
        byte[] p2 = pdfWithPages(1); // page 2

        List<PdfMerger.Source> entries = List.of(pdf("First", p1), pdf("Second", p2));

        try (PDDocument result = Loader.loadPDF(merge(entries))) {
            PDDocumentOutline outline = result.getDocumentCatalog().getDocumentOutline();
            assertNotNull(outline);

            PDOutlineItem firstItem = outline.getFirstChild();
            PDOutlineItem secondItem = firstItem.getNextSibling();

            PDPageDestination dest1 = (PDPageDestination) firstItem.getDestination();
            PDPageDestination dest2 = (PDPageDestination) secondItem.getDestination();

            // Second bookmark must point to a different page than the first
            assertThat(dest2.getPage(), not(sameInstance(dest1.getPage())));
            // Second bookmark points to page index 2 (after the 2-page first doc)
            assertThat(result.getPages().indexOf(dest2.getPage()), is(2));
        }
    }

    @Test
    void singleEntryStillGetsOutlineWithOneItem() throws IOException {
        byte[] p1 = pdfWithPages(1);
        List<PdfMerger.Source> entries = List.of(pdf("Solo Part", p1));

        try (PDDocument result = Loader.loadPDF(merge(entries))) {
            assertThat(bookmarkTitles(result), contains("Solo Part"));
        }
    }

    @Test
    void theSameFileCanBeMergedTwice() throws IOException {
        byte[] p1 = pdfWithPages(1);
        List<PdfMerger.Source> entries = List.of(pdf("One", p1), pdf("Two", p1));

        try (PDDocument result = Loader.loadPDF(merge(entries))) {
            assertThat(result.getNumberOfPages(), is(2));
        }
    }

    /**
     * Sources are closed and deleted as soon as they are appended, so the result must not depend on
     * them any more: text with its font and page images have to be fully in the merged file.
     */
    @Test
    void mergedFileHoldsTheFullContentOfItsSources() throws IOException {
        byte[] first = pdfWithTextAndImage("Erste Stimme", Color.RED);
        byte[] second = pdfWithTextAndImage("Zweite Stimme", Color.BLUE);

        byte[] merged = merge(List.of(pdf("A", first), pdf("B", second)));

        try (PDDocument result = Loader.loadPDF(merged)) {
            assertThat(result.getNumberOfPages(), is(2));
            String text = new PDFTextStripper().getText(result);
            assertThat(text, containsString("Erste Stimme"));
            assertThat(text, containsString("Zweite Stimme"));
            assertThat(firstImageColor(result, 0), is(Color.RED.getRGB()));
            assertThat(firstImageColor(result, 1), is(Color.BLUE.getRGB()));
        }
    }

    private static byte[] pdfWithTextAndImage(String text, Color imageColor) throws IOException {
        try (PDDocument doc = new PDDocument();
                ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            BufferedImage image = new BufferedImage(40, 40, BufferedImage.TYPE_INT_RGB);
            for (int x = 0; x < 40; x++) {
                for (int y = 0; y < 40; y++) {
                    image.setRGB(x, y, imageColor.getRGB());
                }
            }
            PDImageXObject xObject = LosslessFactory.createFromImage(doc, image);
            try (PDPageContentStream content = new PDPageContentStream(doc, page)) {
                content.drawImage(xObject, 50, 50);
                content.beginText();
                content.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                content.newLineAtOffset(50, 200);
                content.showText(text);
                content.endText();
            }
            doc.save(baos);
            return baos.toByteArray();
        }
    }

    private static int firstImageColor(PDDocument doc, int pageIndex) throws IOException {
        PDResources resources = doc.getPage(pageIndex).getResources();
        for (COSName name : resources.getXObjectNames()) {
            if (resources.getXObject(name) instanceof PDImageXObject image) {
                return image.getImage().getRGB(0, 0);
            }
        }
        throw new AssertionError("no image on page " + pageIndex);
    }

    @Test
    void frontPagesComeFirst_andBookmarksStillPointToTheirEntries() throws IOException {
        byte[] p1 = pdfWithPages(3);
        byte[] p2 = pdfWithPages(1);
        List<List<Integer>> asked = new ArrayList<>();
        // Two front pages of another size, to tell them apart
        PdfMerger.FrontPages front = startPages -> {
            asked.add(startPages);
            try (PDDocument doc = new PDDocument();
                    ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                doc.addPage(new PDPage(PDRectangle.A6));
                doc.addPage(new PDPage(PDRectangle.A5));
                doc.save(out);
                return out.toByteArray();
            }
        };
        StreamWriter writer = PdfMerger.merge(
                List.of(pdf("A", p1), pdf("B", p2)),
                Locale.ENGLISH,
                new Semaphore(1),
                Duration.ofMillis(50),
                "Contents",
                front);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        writer.write(out);

        assertThat("the last call has the final page numbers", asked.getLast(), contains(3, 6));
        try (PDDocument result = Loader.loadPDF(out.toByteArray())) {
            assertThat(result.getNumberOfPages(), is(6));
            assertThat(result.getPage(0).getMediaBox().getWidth(), is(PDRectangle.A6.getWidth()));
            assertThat(result.getPage(1).getMediaBox().getWidth(), is(PDRectangle.A5.getWidth()));
            assertThat(bookmarkTitles(result), contains("Contents", "A", "B"));
            List<Integer> targets = new ArrayList<>();
            for (PDOutlineItem item :
                    result.getDocumentCatalog().getDocumentOutline().children()) {
                targets.add(result.getPages().indexOf(((PDPageDestination) item.getDestination()).getPage()));
            }
            assertThat(targets, contains(0, 2, 5));
        }
    }

    @Test
    void tellsThePagesOfEachFile_afterThoseInFront() throws IOException {
        List<PdfMerger.PageRange> pages = new ArrayList<>();
        byte[] twoInFront = pdfWithPages(2);

        PdfMerger.merge(
                        List.of(pdf("A", pdfWithPages(3)), image("Cover"), pdf("B", pdfWithPages(1))),
                        Locale.ENGLISH,
                        new Semaphore(1),
                        Duration.ofMillis(50),
                        "Contents",
                        startPages -> twoInFront,
                        pages::addAll)
                .write(new ByteArrayOutputStream());

        assertThat(pages, contains(new PdfMerger.PageRange(3, 5), new PdfMerger.PageRange(6, 6)));
    }

    @Test
    void waitsForAFreeSlotAndGivesUpWhenNoneFreesUp() throws IOException {
        byte[] p1 = pdfWithPages(1);
        Semaphore noFreeSlot = new Semaphore(0);

        StreamWriter writer =
                PdfMerger.merge(List.of(pdf("A", p1)), Locale.ENGLISH, noFreeSlot, Duration.ofMillis(50), null, null);

        assertThrows(ConflictException.class, () -> writer.write(new ByteArrayOutputStream()));
        assertThat("a refused merge must not take a slot", noFreeSlot.availablePermits(), is(0));
    }

    @Test
    void releasesItsSlotWhenAFileIsGone() {
        Semaphore slots = new Semaphore(1);

        StreamWriter writer =
                PdfMerger.merge(List.of(gone("Gone")), Locale.ENGLISH, slots, Duration.ofMillis(50), null, null);

        assertThrows(StorageException.class, () -> writer.write(new ByteArrayOutputStream()));
        assertThat(slots.availablePermits(), is(1));
    }

    /** On a slow connection, sending takes much longer than merging. */
    @Test
    void sendingTheResultTakesNoSlot() throws IOException {
        Semaphore slots = new Semaphore(1);
        List<Integer> freeWhileSending = new ArrayList<>();
        OutputStream slowConnection = new OutputStream() {
            @Override
            public void write(int b) {
                freeWhileSending.add(slots.availablePermits());
            }
        };

        PdfMerger.merge(
                        List.of(pdf("A", pdfWithPages(1))),
                        Locale.ENGLISH,
                        slots,
                        Duration.ofMillis(50),
                        null,
                        null,
                        pages -> freeWhileSending.add(slots.availablePermits()))
                .write(slowConnection);

        assertThat(freeWhileSending.isEmpty(), is(false));
        assertThat(freeWhileSending, everyItem(is(1)));
    }

    @Test
    void leavesNoTemporaryFilesBehindWhenTheConnectionBreaks() throws IOException {
        List<String> before = temporaryCopies();
        OutputStream broken = new OutputStream() {
            @Override
            public void write(int b) throws IOException {
                throw new IOException("connection reset");
            }
        };
        StreamWriter writer = PdfMerger.merge(List.of(pdf("A", pdfWithPages(1))), Locale.ENGLISH);

        assertThrows(IOException.class, () -> writer.write(broken));

        assertThat(temporaryCopies(), is(before));
    }

    /** Needs a password, no PDF at all, no pages, a page tree that breaks off after its first page. */
    private static List<byte[]> unmergeable() throws IOException {
        return List.of(
                protectedPdf("secret"),
                "not a pdf".getBytes(StandardCharsets.UTF_8),
                pdfWithPages(0),
                pdfWithABrokenSecondPage());
    }

    private static byte[] protectedPdf(String openPassword) throws IOException {
        try (PDDocument doc = new PDDocument();
                ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            doc.addPage(new PDPage());
            doc.protect(new StandardProtectionPolicy("owner", openPassword, new AccessPermission()));
            doc.save(baos);
            return baos.toByteArray();
        }
    }

    private static byte[] pdfWithABrokenSecondPage() throws IOException {
        try (PDDocument doc = new PDDocument();
                ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            doc.addPage(new PDPage());
            PDPage broken = new PDPage();
            doc.addPage(broken);
            broken.getCOSObject().setItem(COSName.RESOURCES, COSInteger.ONE);
            broken.getCOSObject().setItem(COSName.TYPE, COSName.FONT);
            doc.save(baos);
            return baos.toByteArray();
        }
    }

    @Test
    void aFileThatCantBeMerged_isReplacedByAPageThatNamesIt() throws IOException {
        for (byte[] content : unmergeable()) {
            List<PdfMerger.PageRange> pages = new ArrayList<>();
            ByteArrayOutputStream out = new ByteArrayOutputStream();

            PdfMerger.merge(
                            List.of(
                                    pdf("Trumpet", pdfWithPages(2)),
                                    pdf("Łódź <March> & Co – Horn", content),
                                    pdf("Tuba", pdfWithPages(1))),
                            Locale.ENGLISH,
                            pages::addAll)
                    .write(out);

            try (PDDocument result = Loader.loadPDF(out.toByteArray())) {
                assertThat(
                        pages,
                        contains(
                                new PdfMerger.PageRange(1, 2),
                                new PdfMerger.PageRange(3, 3),
                                new PdfMerger.PageRange(4, 4)));
                assertThat(result.getNumberOfPages(), is(4));
                assertThat(bookmarkTitles(result), contains("Trumpet", "Łódź <March> & Co – Horn", "Tuba"));
                PDFTextStripper stripper = new PDFTextStripper();
                stripper.setStartPage(3);
                stripper.setEndPage(3);
                String text = stripper.getText(result);
                assertThat(text, containsString("This file is missing here"));
                assertThat(text, containsString("Łódź <March> & Co – Horn"));
            }
        }
    }

    @Test
    void aFileWithUsageRestrictions_isMerged() throws IOException {
        try (PDDocument result = Loader.loadPDF(merge(List.of(pdf("Bought", protectedPdf("")))))) {
            assertThat(result.getNumberOfPages(), is(1));
            assertThat(new PDFTextStripper().getText(result).strip(), is(""));
        }
    }

    @Test
    void leavesNoTemporaryFilesBehind() throws IOException {
        byte[] p1 = pdfWithPages(1);
        List<String> before = temporaryCopies();

        merge(List.of(pdf("A", p1), pdf("B", p1)));

        assertThat(temporaryCopies(), is(before));
    }

    @Test
    void leavesNoTemporaryFilesBehindWhenAFileIsBroken() throws IOException {
        byte[] good = pdfWithPages(1);
        byte[] broken = "not a pdf".getBytes(StandardCharsets.UTF_8);
        List<String> before = temporaryCopies();

        merge(List.of(pdf("Good", good), pdf("Bad", broken)));
        assertThrows(StorageException.class, () -> merge(List.of(pdf("Good", good), gone("Gone"))));

        assertThat(temporaryCopies(), is(before));
    }

    private static List<String> temporaryCopies() throws IOException {
        try (Stream<Path> files = Files.list(Path.of(System.getProperty("java.io.tmpdir")))) {
            return files.map(f -> f.getFileName().toString())
                    .filter(n -> n.startsWith("sam-merge-"))
                    .sorted()
                    .toList();
        }
    }
}
