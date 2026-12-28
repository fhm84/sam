package de.halbmann.sam.business.downloads.exporter;

import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.shared.controller.FilenameUtils;
import de.halbmann.sam.business.shared.controller.StreamWriter;
import jakarta.enterprise.context.ApplicationScoped;
import java.io.FilterOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * A setlist for forScore with the PDFs in it, in its "Open Setlist (4SS)" format
 * (https://forscore.co/developers-file-types/): a {@code score} per file, and a {@code placeholder}
 * for a piece without one, so that the programme stays complete. The PDFs need forScore 14.3.
 */
@ApplicationScoped
public class ForScorePartsExporter implements PartsExporter {

    public static final String ID = "FORSCORE";

    /** One element of the setlist; a placeholder when there is no file. */
    private record Entry(String title, String path, PartsExport.PartFile file) {}

    @Override
    public String id() {
        return ID;
    }

    @Override
    public String label() {
        return "forScore";
    }

    /** Written from the documentation; to be removed when somebody has imported a setlist. */
    @Override
    public boolean experimental() {
        return true;
    }

    @Override
    public Optional<ExportResult> export(final PartsExport parts, final Locale locale) {
        if (!parts.files().stream().allMatch(PartsExport.PartFile::isPdf)) {
            return Optional.empty();
        }
        List<Entry> entries = entries(parts);
        StreamWriter setlist = out -> write(parts.name(), entries, out);
        // Not as XML: the device goes by the extension, and a browser might show XML instead of saving it
        return Optional.of(new ExportResult(setlist, parts.baseName() + ".4ss", "application/octet-stream"));
    }

    private static List<Entry> entries(final PartsExport parts) {
        List<Entry> entries = new ArrayList<>();
        Set<String> usedPaths = new HashSet<>();
        for (PartsExport.Piece piece : parts.pieces()) {
            Set<UUID> documents = new HashSet<>();
            for (PartsExport.Part part : piece.parts()) {
                for (PartsExport.PartFile file : part.files()) {
                    if (documents.add(file.documentId())) {
                        String path = FilenameUtils.uniqueZipName(file.fileName(), usedPaths);
                        entries.add(new Entry(piece.title() + " – " + part.label(), path, file));
                    }
                }
            }
            if (documents.isEmpty()) {
                entries.add(new Entry(piece.title(), null, null));
            }
        }
        return entries;
    }

    /** By hand, not with an XML writer: those take an attribute as a string, so a whole PDF in memory. */
    private static void write(final String name, final List<Entry> entries, final OutputStream out) throws IOException {
        print(out, "<?xml version=\"1.0\" encoding=\"UTF-8\" ?>\n");
        print(out, "<forScore kind=\"setlist\" version=\"1.0\" title=\"" + escape(name) + "\">\n");
        for (Entry entry : entries) {
            if (entry.file() == null) {
                print(out, "  <placeholder title=\"" + escape(entry.title()) + "\" />\n");
                continue;
            }
            print(
                    out,
                    "  <score title=\"" + escape(entry.title()) + "\" path=\"" + escape(entry.path()) + "\" data=\"");
            try (InputStream pdf = entry.file().content().open();
                    OutputStream base64 = Base64.getEncoder().wrap(new Unclosed(out))) {
                pdf.transferTo(base64);
            }
            print(out, "\" />\n");
        }
        print(out, "</forScore>\n");
    }

    private static void print(final OutputStream out, final String text) throws IOException {
        out.write(text.getBytes(StandardCharsets.UTF_8));
    }

    /** For an attribute in double quotes; characters XML can't hold become a space. */
    static String escape(final String text) {
        return text.replaceAll("[^\\x{20}-\\x{D7FF}\\x{E000}-\\x{FFFD}\\x{10000}-\\x{10FFFF}]", " ")
                .replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;");
    }

    /** Lets the Base64 encoder write its last characters on close without closing the download. */
    private static final class Unclosed extends FilterOutputStream {

        Unclosed(final OutputStream out) {
            super(out);
        }

        @Override
        public void write(final byte[] bytes, final int offset, final int length) throws IOException {
            out.write(bytes, offset, length);
        }

        @Override
        public void close() throws IOException {
            flush();
        }
    }
}
