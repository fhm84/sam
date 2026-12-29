package de.halbmann.sam.business.downloads.exporter;

import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.shared.controller.StreamWriter;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * One PDF with a bookmark per file, and in front a contents page that also lists the pieces without
 * a file. Only when every file is a PDF and there are at most {@link PdfMerger#MAX_FILES}.
 */
@ApplicationScoped
public class MergedPdfPartsExporter implements PartsExporter {

    public static final String ID = "MERGED_PDF";

    @Inject
    PartsContentsService partsContentsService;

    @Override
    public String id() {
        return ID;
    }

    @Override
    public String label() {
        return "PDF";
    }

    @Override
    public Optional<ExportResult> export(final PartsExport parts, final Locale locale) {
        if (!fitsOnePdf(parts)) {
            return Optional.empty();
        }
        List<PdfMerger.Source> sources = new ArrayList<>();
        List<PartsContents.Piece> pieces = new ArrayList<>();
        for (PartsExport.Piece piece : parts.pieces()) {
            pieces.add(addPiece(piece, sources));
        }
        PartsContents contents = new PartsContents(parts.name(), parts.date(), pieces);
        LocalDate today = LocalDate.now();
        StreamWriter pdf = PdfMerger.merge(
                sources,
                locale,
                PartsContentsService.Labels.of(locale).contents(),
                startPages -> partsContentsService.render(contents, startPages, today, locale));
        return Optional.of(new ExportResult(pdf, parts.baseName() + ".pdf", PdfMerger.PDF));
    }

    /** Whether every file is a PDF, and there are not too many to merge. */
    static boolean fitsOnePdf(final PartsExport parts) {
        List<PartsExport.PartFile> files = parts.files();
        return files.size() <= PdfMerger.MAX_FILES && files.stream().allMatch(PartsExport.PartFile::isPdf);
    }

    /** Adds the piece's files to {@code sources}, each once, and returns its lines for the contents. */
    private static PartsContents.Piece addPiece(final PartsExport.Piece piece, final List<PdfMerger.Source> sources) {
        // A document filed under several parts is merged once; each of them names its page
        Map<UUID, Integer> entryByDocument = new HashMap<>();
        List<PartsContents.Part> parts = new ArrayList<>();
        for (PartsExport.Part part : piece.parts()) {
            Integer firstEntry = null;
            for (PartsExport.PartFile file : part.files()) {
                int entry = entryByDocument.computeIfAbsent(file.documentId(), id -> {
                    sources.add(new PdfMerger.Source(
                            piece.title() + " – " + part.label(), file.mimeType(), file.content()));
                    return sources.size() - 1;
                });
                firstEntry = firstEntry == null ? entry : Math.min(firstEntry, entry);
            }
            parts.add(new PartsContents.Part(part.label(), firstEntry, part.lost()));
        }
        return new PartsContents.Piece(piece.position(), piece.title(), piece.composer(), parts);
    }
}
