package de.halbmann.sam.business.collections.controller;

import de.halbmann.sam.api.entity.collections.CollectionItem;
import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.branding.BrandingService;
import io.quarkus.qute.Location;
import io.quarkus.qute.Template;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URLConnection;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import org.openpdf.text.pdf.BaseFont;
import org.xhtmlrenderer.pdf.ITextOutputDevice;
import org.xhtmlrenderer.pdf.ITextRenderer;
import org.xhtmlrenderer.pdf.ITextUserAgent;
import org.xhtmlrenderer.simple.extend.XhtmlCssOnlyNamespaceHandler;
import org.xhtmlrenderer.util.Configuration;

@ApplicationScoped
public class CollectionTocService {

    /**
     * "Liberation Sans" for templates that ask for it, from PDFBox's jar. The PDF's built-in Helvetica
     * only has Western European letters and drops others: "Dvořák" would print as "Dvoák".
     */
    private static final String LIBERATION_SANS = "org/apache/pdfbox/resources/ttf/LiberationSans-Regular.ttf";

    @Inject
    SheetCollectionService collectionService;

    @Inject
    @Location("collection-toc")
    Template tocTemplate;

    @Inject
    BrandingService branding;

    public byte[] generateToc(final String collectionId, final boolean includeTextItems) {
        String html = renderHtml(collectionService.load(collectionId), includeTextItems);
        try {
            return render(html);
        } catch (Exception e) {
            throw new RuntimeException("Failed to generate collection TOC PDF", e);
        }
    }

    String renderHtml(final SheetCollection collection, final boolean includeTextItems) {
        List<CollectionItem> items = includeTextItems
                ? collection.getItems()
                : collection.getItems().stream()
                        .filter(i -> i.getType() == CollectionItemType.SHEET)
                        .toList();

        List<TocRow> rows = items.stream().map(this::toRow).toList();

        String totalDuration = computeTotalDuration(items);

        return tocTemplate
                .data("collection", collection)
                .data("rows", rows)
                .data("totalDuration", totalDuration)
                .data("generatedAt", LocalDate.now())
                .data("brandName", branding.name().orElse(null))
                .data("brandLogo", branding.printLogo().orElse(null))
                .render();
    }

    /**
     * Renders XHTML to PDF without loading anything from outside: the template brings all it needs
     * (the band's logo comes as a data URI, which the renderer decodes without fetching).
     */
    public static byte[] render(final String html) throws IOException {
        ITextOutputDevice device = new ITextOutputDevice(ITextRenderer.DEFAULT_DOTS_PER_POINT);
        ITextRenderer renderer =
                new ITextRenderer(device, new NoExternalResources(device, ITextRenderer.DEFAULT_DOTS_PER_PIXEL));
        renderer.getFontResolver().addFont(LIBERATION_SANS, BaseFont.IDENTITY_H, BaseFont.EMBEDDED);
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            renderer.setDocumentFromString(html);
            renderer.layout();
            renderer.createPDF(out);
            return out.toByteArray();
        }
    }

    /**
     * Refuses every URL (images, style sheets, fonts) except the renderer's own default style sheet.
     * Collection data ends up in the HTML, and the renderer would otherwise fetch whatever a crafted
     * value points it at, from the server's network.
     */
    static final class NoExternalResources extends ITextUserAgent {

        /**
         * Flying Saucer's built-in style sheet from its own jar, loaded through this user agent. It
         * keeps head and style elements off the page, among others: without it, the template's CSS
         * is printed as text.
         */
        static final String DEFAULT_STYLESHEET = Objects.requireNonNull(XhtmlCssOnlyNamespaceHandler.class.getResource(
                        Configuration.valueFor("xr.css.user-agent-default-css") + "XhtmlNamespaceHandler.css"))
                .toString();

        NoExternalResources(final ITextOutputDevice device, final int dotsPerPixel) {
            super(device, dotsPerPixel);
        }

        @Override
        protected InputStream openStream(final String uri) throws IOException {
            if (DEFAULT_STYLESHEET.equals(uri)) {
                return super.openStream(uri);
            }
            throw new IOException("External resources are not loaded: " + uri);
        }

        @Override
        protected URLConnection openConnection(final String uri) throws IOException {
            if (DEFAULT_STYLESHEET.equals(uri)) {
                return super.openConnection(uri);
            }
            throw new IOException("External resources are not loaded: " + uri);
        }
    }

    TocRow toRow(final CollectionItem item) {
        if (item.getType() == CollectionItemType.TEXT) {
            return new TocRow(
                    item.getIdentifier() != null ? item.getIdentifier() : "",
                    null,
                    item.getTextContent() != null ? item.getTextContent() : "",
                    null,
                    null);
        }
        return new TocRow(
                item.getIdentifier() != null ? item.getIdentifier() : "",
                item.getTitle() != null ? item.getTitle() : "",
                item.getSubtitle() != null ? item.getSubtitle() : "",
                item.getGenre() != null ? item.getGenre().name() : "",
                formatDuration(item.getDuration()));
    }

    String formatDuration(final Duration d) {
        if (d == null) {
            return "";
        }
        long totalSeconds = d.getSeconds();
        long minutes = totalSeconds / 60;
        long seconds = totalSeconds % 60;
        return String.format("%d:%02d", minutes, seconds);
    }

    String computeTotalDuration(final List<CollectionItem> items) {
        Duration total = items.stream()
                .map(CollectionItem::getDuration)
                .filter(Objects::nonNull)
                .reduce(Duration.ZERO, Duration::plus);
        return total.isZero() ? null : formatDuration(total);
    }

    /**
     * One row of the rendered table of contents.
     *
     * @param title null signals a TEXT item — rendered full-width in the template
     */
    public record TocRow(String identifier, String title, String subtitle, String genre, String duration) {
        public boolean isTextItem() {
            return title == null;
        }
    }
}
