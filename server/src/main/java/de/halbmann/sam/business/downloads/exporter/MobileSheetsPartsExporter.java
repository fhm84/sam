package de.halbmann.sam.business.downloads.exporter;

import de.halbmann.sam.business.shared.controller.ExportResult;
import jakarta.enterprise.context.ApplicationScoped;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * For MobileSheets' "CSV or PDF Bookmarks" import
 * (https://www.zubersoft.com/mobilesheets/MobileSheets.pdf): a ZIP with all parts in one PDF, and a
 * CSV that says which pages are which piece and puts them into a setlist. The app finds the PDF by
 * the CSV's name, in the same folder. A piece without a file has no pages, so it is left out.
 */
@ApplicationScoped
public class MobileSheetsPartsExporter implements PartsExporter {

    public static final String ID = "MOBILESHEETS";

    private static final String HEADER = "title;pages;composers;setlists\n";

    /** A piece with files: these are the merged ones from {@code firstFile} to {@code lastFile}. */
    private record Song(String title, String composer, int firstFile, int lastFile) {}

    @Override
    public String id() {
        return ID;
    }

    @Override
    public String label() {
        return "MobileSheets";
    }

    /** Written from the documentation; to be removed when somebody has imported a setlist. */
    @Override
    public boolean experimental() {
        return true;
    }

    @Override
    public Optional<ExportResult> export(final PartsExport parts, final Locale locale) {
        if (!MergedPdfPartsExporter.fitsOnePdf(parts)) {
            return Optional.empty();
        }
        List<PdfMerger.Source> sources = new ArrayList<>();
        List<Song> songs = new ArrayList<>();
        for (PartsExport.Piece piece : parts.pieces()) {
            int firstFile = sources.size();
            piece.files()
                    .forEach(file -> sources.add(new PdfMerger.Source(piece.title(), file.mimeType(), file.content())));
            if (sources.size() > firstFile) {
                songs.add(new Song(piece.title(), piece.composer(), firstFile, sources.size() - 1));
            }
        }
        // Not the name of the plain ZIP, which the musician may have as well
        String filename = parts.baseName() + " (MobileSheets).zip";
        return Optional.of(new ExportResult(out -> write(parts, sources, songs, out), filename, "application/zip"));
    }

    private static void write(
            final PartsExport parts,
            final List<PdfMerger.Source> sources,
            final List<Song> songs,
            final OutputStream out)
            throws IOException {
        // Finished only when all went well, not closed in any case: a refused merge has to leave the
        // response empty, so that it can still become an error
        ZipOutputStream zip = new ZipOutputStream(out);
        PdfMerger.merge(sources, pages -> {
                    zip.putNextEntry(new ZipEntry(parts.baseName() + ".csv"));
                    zip.write(csv(parts.name(), songs, pages).getBytes(StandardCharsets.UTF_8));
                    zip.closeEntry();
                    zip.putNextEntry(new ZipEntry(parts.baseName() + ".pdf"));
                })
                .write(new UnclosedOutputStream(zip));
        zip.closeEntry();
        zip.close();
    }

    private static String csv(final String setlist, final List<Song> songs, final List<PdfMerger.PageRange> pages) {
        StringBuilder csv = new StringBuilder(HEADER);
        for (Song song : songs) {
            csv.append(value(song.title()))
                    .append(';')
                    .append(pages.get(song.firstFile()).first())
                    .append('-')
                    .append(pages.get(song.lastFile()).last())
                    .append(';')
                    .append(value(song.composer()))
                    .append(';')
                    .append(value(setlist))
                    .append('\n');
        }
        return csv.toString();
    }

    /**
     * Without the characters that separate columns ({@code ;}) and values ({@code |}): the manual
     * names no way to escape them, and a row with too many columns breaks the import.
     */
    static String value(final String text) {
        return text == null
                ? ""
                : text.replace(';', ',')
                        .replace('|', '/')
                        .replace('"', '\'')
                        .replaceAll("\\p{Cntrl}+", " ")
                        .strip();
    }
}
