package de.halbmann.sam.business.downloads.exporter;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import java.io.IOException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

/** The contents page in front of "my parts as one PDF". */
@QuarkusTest
class PartsContentsServiceTest {

    private static final LocalDate MADE_ON = LocalDate.of(2027, 3, 5);

    @Inject
    PartsContentsService service;

    private static PartsContents.Piece piece(String position, String title, PartsContents.Part... parts) {
        return new PartsContents.Piece(position, title, "Antonín Dvořák", List.of(parts));
    }

    private static final PartsContents CONCERT = new PartsContents(
            "Frühjahrskonzert <2027> & mehr",
            LocalDate.of(2027, 4, 17),
            List.of(
                    piece(
                            "01",
                            "Böhmischer Traum",
                            new PartsContents.Part("Tenorhorn 1", 0, false),
                            new PartsContents.Part("Tenorhorn 2", 1, true)),
                    piece("02", "Auf der Vogelwiese", new PartsContents.Part("Tenorhorn 1", null, false)),
                    piece("Z1", "Škoda lásky", new PartsContents.Part("Tenorhorn 1", null, true)),
                    piece("Z2", "Solo für Flöte")));

    private String text(PartsContents contents, List<Integer> startPages, Locale locale) throws IOException {
        byte[] pdf = service.render(contents, startPages, MADE_ON, locale);
        try (PDDocument document = Loader.loadPDF(pdf)) {
            PDFTextStripper stripper = new PDFTextStripper();
            stripper.setSortByPosition(true);
            return stripper.getText(document);
        }
    }

    @Test
    void rows_nameThePageOrWhyThereIsNone() {
        List<PartsContentsService.Row> rows =
                PartsContentsService.rows(CONCERT, List.of(2, 5), PartsContentsService.Labels.of(Locale.GERMAN));

        assertEquals(
                List.of("2", "5", "nur auf Papier", "fehlt", "keine Stimme für dich"),
                rows.stream().map(PartsContentsService.Row::page).toList());
        // The second part of the first piece doesn't repeat its title
        assertEquals(
                List.of("Böhmischer Traum", "", "Auf der Vogelwiese", "Škoda lásky", "Solo für Flöte"),
                rows.stream().map(PartsContentsService.Row::title).toList());
        assertEquals(
                List.of(false, false, true, false, true),
                rows.stream().map(PartsContentsService.Row::shaded).toList());
    }

    @Test
    void page_showsCollectionDatesAndPieces_inTheRequestedLanguage() throws IOException {
        String german = text(CONCERT, List.of(2, 5), Locale.GERMAN);
        assertTrue(german.contains("Frühjahrskonzert <2027> & mehr"), german);
        assertTrue(german.contains("17. April 2027"), german);
        assertTrue(german.contains("Erstellt am 5. März 2027"), german);
        assertTrue(german.contains("nur auf Papier"), german);

        String english = text(CONCERT, List.of(2, 5), Locale.ENGLISH);
        assertTrue(english.contains("Made on 5 March 2027"), english);
        assertTrue(english.contains("paper only"), english);
        assertFalse(english.contains("Papier"), english);
    }

    @Test
    void page_keepsLettersOutsideWesternEurope() throws IOException {
        String text = text(CONCERT, List.of(2, 5), Locale.GERMAN);
        assertTrue(text.contains("Dvořák"), text);
        assertTrue(text.contains("Škoda lásky"), text);
    }

    /** The merged PDF has its own bookmark for the contents, and would take this one over as well. */
    @Test
    void page_bringsNoBookmark() throws IOException {
        byte[] pdf = service.render(CONCERT, List.of(2, 5), MADE_ON, Locale.GERMAN);
        try (PDDocument document = Loader.loadPDF(pdf)) {
            assertNull(document.getDocumentCatalog().getDocumentOutline());
        }
    }

    @Test
    void numberOfPages_doesNotDependOnThePageNumbers() throws IOException {
        List<PartsContents.Piece> pieces = new ArrayList<>();
        List<Integer> small = new ArrayList<>();
        List<Integer> large = new ArrayList<>();
        for (int i = 0; i < 90; i++) {
            pieces.add(piece("" + i, "Ein längerer Titel " + i, new PartsContents.Part("Tenorhorn 1", i, false)));
            small.add(1);
            large.add(10000 + i);
        }
        PartsContents contents = new PartsContents("Alles", null, pieces);

        try (PDDocument first = Loader.loadPDF(service.render(contents, small, MADE_ON, Locale.GERMAN));
                PDDocument second = Loader.loadPDF(service.render(contents, large, MADE_ON, Locale.GERMAN))) {
            assertTrue(first.getNumberOfPages() > 1);
            assertEquals(first.getNumberOfPages(), second.getNumberOfPages());
        }
    }
}
