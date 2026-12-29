package de.halbmann.sam.business.downloads.exporter;

import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.shared.controller.StreamWriter;
import de.halbmann.sam.business.shared.controller.Zips;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.zip.ZipEntry;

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
        return Optional.of(new ExportResult(zip(parts, sources, songs, locale), filename, "application/zip"));
    }

    private static StreamWriter zip(
            final PartsExport parts,
            final List<PdfMerger.Source> sources,
            final List<Song> songs,
            final Locale locale) {
        return Zips.of(zip -> {
            PdfMerger.merge(sources, locale, pages -> {
                        Zips.add(zip, parts.baseName() + ".csv", csv(parts.name(), songs, pages));
                        zip.putNextEntry(new ZipEntry(parts.baseName() + ".pdf"));
                    })
                    .write(new UnclosedOutputStream(zip));
            zip.closeEntry();
        });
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
