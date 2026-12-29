package de.halbmann.sam.business.downloads.exporter;

import de.halbmann.sam.business.collections.controller.CollectionTocService;
import java.io.IOException;
import java.util.Locale;
import java.util.Objects;
import lombok.experimental.UtilityClass;

/**
 * The page that stands in a merged PDF for a file that can't be merged (it needs a password, is
 * damaged or has no pages): the musician sees what is missing, and gets the other files.
 */
@UtilityClass
class UnreadablePdf {

    /** The page as a PDF, German or English as in the UI. {@code label} names the file, as its bookmark does. */
    static byte[] page(final String label, final Locale locale) throws IOException {
        boolean german = Locale.GERMAN.getLanguage().equals(locale.getLanguage());
        String heading = german ? "Diese Datei fehlt hier" : "This file is missing here";
        String reason = german
                ? "Sie ist beschädigt oder mit einem Passwort geschützt und lässt sich nicht in dieses PDF"
                        + " einfügen. Lade sie einzeln oder alles als ZIP herunter."
                : "It is damaged or protected with a password and can't be put into this PDF. Download it on its"
                        + " own, or everything as a ZIP.";
        // No h1: the renderer makes a bookmark of it, beside the one that names the file
        return CollectionTocService.render("""
                <html xmlns="http://www.w3.org/1999/xhtml">
                <head><title>%1$s</title><style type="text/css">
                @page { size: A4; margin: 2.5cm 2cm; }
                body { font-family: "Liberation Sans", Helvetica, sans-serif; font-size: 12pt; color: #1a1a1a; }
                .heading { font-size: 20pt; font-weight: bold; color: #2c3e50; }
                .file { font-weight: bold; }
                </style></head>
                <body><p class="heading">%1$s</p><p class="file">%2$s</p><p>%3$s</p></body>
                </html>
                """.formatted(heading, escape(label), reason));
    }

    /** As text in the page: no markup, and only characters XML can hold. */
    private static String escape(final String text) {
        return ForScorePartsExporter.escape(Objects.requireNonNullElse(text, ""));
    }
}
