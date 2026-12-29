package de.halbmann.sam.classification.boundary;

import de.halbmann.sam.EnvConsts;
import de.halbmann.sam.business.shared.exception.ValidationException;
import de.halbmann.sam.classification.controller.DocumentUtils;
import de.halbmann.sam.classification.entity.SheetAnalyzerResult;
import dev.langchain4j.data.image.Image;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Base64;
import java.util.concurrent.Semaphore;
import lombok.extern.slf4j.Slf4j;
import org.eclipse.microprofile.config.inject.ConfigProperty;

// Deliberately not @Transactional: it only calls the LLM and touches no database, and a
// transaction would hold a DB connection open for the whole (possibly long) model call.
@Slf4j
@ApplicationScoped
public class ClassificationService {

    private final SheetAnalyzer analyzer;
    private final MeterRegistry registry;
    private final boolean debug;

    /** Limits how many pages are decoded at once; the calls to the model that follow aren't limited. */
    private final Semaphore imagePreparation = new Semaphore(
            pagesAtOnce(Runtime.getRuntime().maxMemory(), Runtime.getRuntime().availableProcessors()), true);

    @Inject
    public ClassificationService(
            SheetAnalyzer analyzer,
            MeterRegistry registry,
            @ConfigProperty(name = EnvConsts.CLASSIFICATION_DEBUG, defaultValue = "false") boolean debug) {
        this.analyzer = analyzer;
        this.registry = registry;
        this.debug = debug;
    }

    /**
     * One page per GB of heap: a large scan takes up to about 300 MB, and the rest of the server needs
     * its share. No more than there are processors, as decoding keeps one busy.
     */
    static int pagesAtOnce(long maxHeapBytes, int processors) {
        long gigabytes = Math.round(maxHeapBytes / (double) (1L << 30));
        return (int) Math.max(1, Math.min(gigabytes, processors));
    }

    public SheetAnalyzerResult analyzePdf(InputStream fileInputStream) {
        Path pdf = null;
        try {
            pdf = Files.createTempFile("sam-classify-", ".pdf");
            Files.copy(fileInputStream, pdf, StandardCopyOption.REPLACE_EXISTING);

            // Try text extraction first — no vision tokens needed for digital PDFs
            String extractedText = DocumentUtils.extractText(pdf);
            if (isMeaningfulText(extractedText)) {
                log.debug("PDF text extraction succeeded ({} chars), using text path", extractedText.length());
                return time("text", () -> analyzer.analyzeText(extractedText));
            }

            // Scanned / image-only PDF: fall back to vision
            log.debug("PDF text extraction insufficient, falling back to vision path");
            try (ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
                imagePreparation.acquireUninterruptibly();
                try {
                    DocumentUtils.pdfToImage(pdf, baos);
                } finally {
                    imagePreparation.release();
                }
                if (debug) {
                    Files.write(Files.createTempFile("sam-sheet-upload", ".png"), baos.toByteArray());
                }
                return time("vision", () -> analyzeImageInternal(new ByteArrayInputStream(baos.toByteArray())));
            }
        } catch (IOException e) {
            throw new RuntimeException(e);
        } finally {
            deleteQuietly(pdf);
        }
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

    private static boolean isMeaningfulText(String text) {
        if (text == null) {
            return false;
        }
        long printable = text.chars().filter(c -> c > 32 && c != 65533).count();
        return printable >= 50;
    }

    public SheetAnalyzerResult analyzeImage(InputStream fileInputStream) {
        // Crop like the PDF vision path so the full page never leaves the server
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        imagePreparation.acquireUninterruptibly();
        try {
            DocumentUtils.imageToCroppedPng(fileInputStream, baos);
        } catch (IOException e) {
            throw new ValidationException("Cannot classify document: " + e.getMessage(), e);
        } finally {
            imagePreparation.release();
        }
        return time("vision", () -> analyzeImageInternal(new ByteArrayInputStream(baos.toByteArray())));
    }

    private SheetAnalyzerResult analyzeImageInternal(InputStream fileInputStream) {
        return analyzer.analyze(Image.builder()
                .base64Data(encodeFileToBase64(fileInputStream))
                .mimeType("image/png")
                .build());
    }

    private SheetAnalyzerResult time(String mode, java.util.concurrent.Callable<SheetAnalyzerResult> action) {
        Timer timer = Timer.builder("sam.classification.duration")
                .tag("mode", mode)
                .description("Time spent on AI-based sheet classification")
                .register(registry);
        registry.counter("sam.classification.requests", "mode", mode).increment();
        try {
            return timer.recordCallable(action);
        } catch (RuntimeException e) {
            throw e;
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    String encodeFileToBase64(InputStream fileInputStream) {
        try {
            return Base64.getEncoder().encodeToString(fileInputStream.readAllBytes());
        } catch (IOException e) {
            throw new RuntimeException(e);
        }
    }
}
