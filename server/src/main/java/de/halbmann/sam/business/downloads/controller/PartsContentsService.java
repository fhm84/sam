package de.halbmann.sam.business.downloads.controller;

import de.halbmann.sam.branding.BrandingService;
import de.halbmann.sam.business.collections.controller.CollectionTocService;
import io.quarkus.qute.Location;
import io.quarkus.qute.Template;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.io.IOException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * The page in front of "my parts as one PDF": which piece starts on which page, which ones are
 * missing from the file, and when it was made, so an outdated copy can be told from a current one.
 */
@ApplicationScoped
public class PartsContentsService {

    @Inject
    @Location("parts-contents")
    Template template;

    @Inject
    BrandingService branding;

    /**
     * Renders the contents.
     *
     * @param startPages the page each merged entry starts on, counted from 1
     */
    public byte[] render(
            final PartsContents contents, final List<Integer> startPages, final LocalDate madeOn, final Locale locale)
            throws IOException {
        Labels labels = Labels.of(locale);
        String html = template.data("contents", contents)
                .data("rows", rows(contents, startPages, labels))
                .data("labels", labels)
                .data(
                        "collectionDate",
                        contents.collectionDate() != null ? labels.date(contents.collectionDate()) : null)
                .data("madeOn", labels.madeOn() + " " + labels.date(madeOn))
                .data("brandName", branding.name().orElse(null))
                .data("brandLogo", branding.printLogo().orElse(null))
                .render();
        return CollectionTocService.render(html);
    }

    /** A row per part; a piece's further parts leave its position and title empty. */
    static List<Row> rows(final PartsContents contents, final List<Integer> startPages, final Labels labels) {
        List<Row> rows = new ArrayList<>();
        boolean shaded = false;
        for (PartsContents.Piece piece : contents.pieces()) {
            if (piece.parts().isEmpty()) {
                rows.add(
                        new Row(piece.position(), piece.title(), piece.composer(), "", labels.noPart(), false, shaded));
            }
            boolean first = true;
            for (PartsContents.Part part : piece.parts()) {
                boolean hasPage = part.entry() != null;
                String page = hasPage
                        ? String.valueOf(startPages.get(part.entry()))
                        : part.lost() ? labels.missing() : labels.paperOnly();
                rows.add(new Row(
                        first ? piece.position() : "",
                        first ? piece.title() : "",
                        first ? piece.composer() : null,
                        part.label(),
                        page,
                        hasPage,
                        shaded));
                first = false;
            }
            shaded = !shaded;
        }
        return rows;
    }

    /** One line of the table; {@code page} is a page number, or why there is none. */
    public record Row(
            String position,
            String title,
            String composer,
            String part,
            String page,
            boolean hasPage,
            boolean shaded) {}

    /** The page's words, German or English as in the UI. */
    public record Labels(
            Locale locale,
            String contents,
            String heading,
            String piece,
            String part,
            String page,
            String paperOnly,
            String missing,
            String noPart,
            String madeOn,
            String datePattern) {

        private static final Labels GERMAN = new Labels(
                Locale.GERMAN,
                "Inhalt",
                "Meine Stimmen",
                "Stück",
                "Stimme",
                "Seite",
                "nur auf Papier",
                "fehlt",
                "keine Stimme für dich",
                "Erstellt am",
                "d. MMMM yyyy");

        private static final Labels ENGLISH = new Labels(
                Locale.ENGLISH,
                "Contents",
                "My parts",
                "Piece",
                "Part",
                "Page",
                "paper only",
                "missing",
                "no part for you",
                "Made on",
                "d MMMM yyyy");

        static Labels of(final Locale locale) {
            return Locale.GERMAN.getLanguage().equals(locale.getLanguage()) ? GERMAN : ENGLISH;
        }

        String date(final LocalDate date) {
            return DateTimeFormatter.ofPattern(datePattern, locale).format(date);
        }
    }
}
