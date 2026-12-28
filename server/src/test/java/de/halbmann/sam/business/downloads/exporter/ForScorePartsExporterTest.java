package de.halbmann.sam.business.downloads.exporter;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.shared.controller.FileContent;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Element;
import org.w3c.dom.Node;

/** The setlist file against forScore's documentation; whether the app imports it needs a device. */
class ForScorePartsExporterTest {

    private static final byte[] PDF = {'%', 'P', 'D', 'F', '-', (byte) 0xE2, 0, (byte) 0xFF};

    private final ForScorePartsExporter exporter = new ForScorePartsExporter();

    private static PartsExport.PartFile pdf(UUID documentId, String name, FileContent content) {
        return new PartsExport.PartFile(documentId, name, "application/pdf", content);
    }

    private static PartsExport.PartFile pdf(String name) {
        return pdf(UUID.randomUUID(), name, () -> new ByteArrayInputStream(PDF));
    }

    private static PartsExport.Part part(String label, PartsExport.PartFile... files) {
        return new PartsExport.Part(label, false, List.of(files));
    }

    private static PartsExport.Piece piece(String title, PartsExport.Part... parts) {
        return new PartsExport.Piece("01", title, null, List.of(parts));
    }

    private static PartsExport concert(PartsExport.Piece... pieces) {
        return new PartsExport("Frühling & \"Mehr\"", null, "Frühling – Meine Stimmen", List.of(pieces));
    }

    /** The root element of the exported setlist. */
    private Element export(PartsExport parts) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        exporter.export(parts, Locale.GERMAN).orElseThrow().body().write(out);
        DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        return factory.newDocumentBuilder()
                .parse(new ByteArrayInputStream(out.toByteArray()))
                .getDocumentElement();
    }

    private static List<Element> entries(Element setlist) {
        List<Element> entries = new ArrayList<>();
        for (Node node = setlist.getFirstChild(); node != null; node = node.getNextSibling()) {
            if (node instanceof Element element) {
                entries.add(element);
            }
        }
        return entries;
    }

    @Test
    void isASetlist_namedLikeTheCollection() throws Exception {
        PartsExport parts = concert(piece("One", part("Trumpet", pdf("One.pdf"))));

        ExportResult result = exporter.export(parts, Locale.GERMAN).orElseThrow();
        assertEquals("Frühling – Meine Stimmen.4ss", result.filename());

        Element setlist = export(parts);
        assertEquals("forScore", setlist.getTagName());
        assertEquals("setlist", setlist.getAttribute("kind"));
        assertEquals("1.0", setlist.getAttribute("version"));
        assertEquals("Frühling & \"Mehr\"", setlist.getAttribute("title"));
    }

    @Test
    void holdsThePdfs_inProgrammeOrder_withAPlaceholderForAPieceWithoutFile() throws Exception {
        List<Element> entries = entries(export(concert(
                piece("Zwei <Lieder>", part("Trumpet 1", pdf("Zwei.pdf"))),
                piece("Paper only", part("Trumpet 1")),
                piece("No part"),
                piece("Aria", part("Trumpet 1", pdf("Aria.pdf"))))));

        assertEquals(
                List.of("score", "placeholder", "placeholder", "score"),
                entries.stream().map(Element::getTagName).toList());
        assertEquals("Zwei <Lieder> – Trumpet 1", entries.get(0).getAttribute("title"));
        assertEquals("Zwei.pdf", entries.get(0).getAttribute("path"));
        assertArrayEquals(PDF, Base64.getDecoder().decode(entries.get(0).getAttribute("data")));
        assertEquals("Paper only", entries.get(1).getAttribute("title"));
        assertEquals("No part", entries.get(2).getAttribute("title"));
        assertEquals("Aria.pdf", entries.get(3).getAttribute("path"));
    }

    @Test
    void aCombinedScanComesOncePerPiece_andEqualFileNamesAreToldApart() throws Exception {
        UUID scan = UUID.randomUUID();
        FileContent content = () -> new ByteArrayInputStream(PDF);
        List<Element> entries = entries(export(concert(
                piece(
                        "One",
                        part("Trumpet 1", pdf(scan, "One.pdf", content), pdf("One.pdf")),
                        part("Trumpet 2", pdf(scan, "One – 2.pdf", content))),
                piece("One", part("Trumpet 1", pdf(scan, "One.pdf", content))))));

        assertEquals(
                List.of("One.pdf", "One (1).pdf", "One (2).pdf"),
                entries.stream().map(entry -> entry.getAttribute("path")).toList());
    }

    @Test
    void replacesCharactersXmlCantHold() {
        assertEquals("a b c", ForScorePartsExporter.escape("a\u0000b\nc"));
        assertEquals("♪ 𝄞 ä", ForScorePartsExporter.escape("♪ 𝄞 ä"));
        assertEquals("&lt;&amp;&quot;&gt;", ForScorePartsExporter.escape("<&\">"));
    }

    @Test
    void doesntFit_whenAFileIsNoPdf() {
        PartsExport.PartFile image = new PartsExport.PartFile(
                UUID.randomUUID(), "One.png", "image/png", () -> new ByteArrayInputStream(PDF));

        assertEquals(
                Optional.empty(),
                exporter.export(concert(piece("One", part("Trumpet", pdf("One.pdf"), image))), Locale.GERMAN));
    }

    @Test
    void streamsTheFiles_andLeavesTheDownloadOpen() throws IOException {
        int size = 8 * 1024 * 1024;
        AtomicLong written = new AtomicLong();
        AtomicLong writtenWhenRead = new AtomicLong();
        AtomicBoolean closed = new AtomicBoolean();
        InputStream large = new InputStream() {
            private int read;

            @Override
            public int read() {
                if (read == size) {
                    writtenWhenRead.set(written.get());
                    return -1;
                }
                read++;
                return 'x';
            }
        };
        OutputStream download = new OutputStream() {
            @Override
            public void write(int b) {
                written.incrementAndGet();
            }

            @Override
            public void write(byte[] bytes, int offset, int length) {
                written.addAndGet(length);
            }

            @Override
            public void close() {
                closed.set(true);
            }
        };

        exporter.export(
                        concert(piece("Large", part("Trumpet", pdf(UUID.randomUUID(), "Large.pdf", () -> large)))),
                        Locale.GERMAN)
                .orElseThrow()
                .body()
                .write(download);

        assertTrue(writtenWhenRead.get() > size, "written while reading: " + writtenWhenRead.get());
        assertFalse(closed.get());
    }
}
