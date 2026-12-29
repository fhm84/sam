package de.halbmann.sam.business.documents.controller;

import de.halbmann.sam.api.entity.documents.DocumentDownload;
import de.halbmann.sam.business.shared.exception.StorageException;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import jakarta.enterprise.context.ApplicationScoped;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import lombok.extern.slf4j.Slf4j;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.io.IOUtils;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDDocumentInformation;

@Slf4j
@ApplicationScoped
public class PdfMetadataEnricher {

    private static final String MIME_PDF = "application/pdf";

    /**
     * Injects PDF metadata derived from the linked sheet/instrumentation into the document stream.
     *
     * <p>Non-PDF documents are returned unchanged. A protected PDF (typical for bought sheet music:
     * it opens without a password, but restricts printing or editing) is served as it is, and so is
     * one whose processing fails, so the download is never broken.
     *
     * <p>Works on temporary files, not in the heap: a scan may be as large as an upload, and running
     * out of memory stops the whole server (-XX:+ExitOnOutOfMemoryError). The returned stream deletes
     * its file when closed.
     */
    public DocumentDownload enrich(
            DocumentDownload download, SheetMusicEntity sheet, InstrumentationEntity instrumentation) {
        if (!MIME_PDF.equals(download.mimeType())) {
            return download;
        }

        Path original = null;
        Path enriched = null;
        try {
            original = Files.createTempFile("sam-download-", ".pdf");
            enriched = Files.createTempFile("sam-download-", ".pdf");
        } catch (IOException e) {
            log.warn("No temporary file for document {}, skipping metadata injection", download.id(), e);
            deleteQuietly(original);
            return download;
        }

        try {
            try (InputStream in = download.stream()) {
                Files.copy(in, original, StandardCopyOption.REPLACE_EXISTING);
            }
            try {
                boolean written = writeEnriched(original, enriched, sheet, instrumentation);
                return withContent(download, written ? enriched : original);
            } catch (IOException | RuntimeException e) {
                // PDFBox also throws unchecked ones for files it can't handle
                log.warn("Failed to inject PDF metadata for document {}, serving original", download.id(), e);
                return withContent(download, original);
            }
        } catch (IOException e) {
            throw new StorageException("Failed to read document " + download.id(), e);
        } finally {
            // The one being served stays readable through its open stream
            deleteQuietly(original);
            deleteQuietly(enriched);
        }
    }

    /** Whether {@code enriched} was written: not for a protected PDF, which PDFBox can't save as such. */
    private boolean writeEnriched(
            Path original, Path enriched, SheetMusicEntity sheet, InstrumentationEntity instrumentation)
            throws IOException {
        try (PDDocument doc = Loader.loadPDF(original.toFile(), IOUtils.createTempFileOnlyStreamCache())) {
            if (doc.isEncrypted()) {
                return false;
            }
            PDDocumentInformation info = doc.getDocumentInformation();

            if (sheet != null) {
                info.setTitle(sheet.getTitle());

                String author = buildAuthor(sheet);
                if (author != null) {
                    info.setAuthor(author);
                }

                String subject = buildSubject(sheet, instrumentation);
                if (subject != null) {
                    info.setSubject(subject);
                }

                String keywords = buildKeywords(sheet);
                if (keywords != null) {
                    info.setKeywords(keywords);
                }
            }

            info.setCreator("SAM");
            doc.save(enriched.toFile());
            return true;
        }
    }

    private static DocumentDownload withContent(DocumentDownload download, Path content) throws IOException {
        long size = Files.size(content);
        return new DocumentDownload(
                Files.newInputStream(content, StandardOpenOption.DELETE_ON_CLOSE),
                download.id(),
                download.filename(),
                size,
                download.mimeType(),
                download.checksumSha256(),
                download.uploadedAt());
    }

    private static void deleteQuietly(Path file) {
        if (file == null) {
            return;
        }
        try {
            Files.deleteIfExists(file);
        } catch (IOException e) {
            log.warn("Could not delete the temporary file {}", file, e);
        }
    }

    private String buildAuthor(SheetMusicEntity sheet) {
        List<String> parts = new ArrayList<>();
        if (sheet.composerName() != null) {
            parts.add(sheet.composerName());
        }
        if (sheet.arrangerName() != null) {
            parts.add("arr. " + sheet.arrangerName());
        }
        return parts.isEmpty() ? null : String.join(", ", parts);
    }

    private String buildSubject(SheetMusicEntity sheet, InstrumentationEntity instrumentation) {
        if (instrumentation != null && instrumentation.getInstrument() != null) {
            String instrumentName = Optional.ofNullable(
                            instrumentation.getInstrument().getDisplayName())
                    .orElse(instrumentation.getInstrument().getName());
            return instrumentation.getPartLabel() != null
                    ? instrumentName + " " + instrumentation.getPartLabel()
                    : instrumentName;
        }
        if (sheet != null) {
            List<String> parts = new ArrayList<>();
            if (sheet.getGenre() != null) {
                parts.add(sheet.getGenre().name());
            }
            if (sheet.getStyle() != null) {
                parts.add(sheet.getStyle().name());
            }
            return parts.isEmpty() ? null : String.join(", ", parts);
        }
        return null;
    }

    private String buildKeywords(SheetMusicEntity sheet) {
        List<String> parts = new ArrayList<>();
        if (sheet.getTags() != null) {
            parts.addAll(sheet.getTags());
        }
        if (sheet.getGenre() != null) {
            parts.add(sheet.getGenre().name());
        }
        if (sheet.getStyle() != null) {
            parts.add(sheet.getStyle().name());
        }
        if (sheet.getIswc() != null) {
            parts.add("ISWC:" + sheet.getIswc());
        }
        if (sheet.getGemaWorkNumber() != null) {
            parts.add("GEMA:" + sheet.getGemaWorkNumber());
        }
        return parts.isEmpty() ? null : String.join(", ", parts);
    }
}
