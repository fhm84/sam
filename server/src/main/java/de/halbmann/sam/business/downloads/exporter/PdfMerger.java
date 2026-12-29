package de.halbmann.sam.business.downloads.exporter;

import de.halbmann.sam.business.shared.controller.FileContent;
import de.halbmann.sam.business.shared.controller.StreamWriter;
import de.halbmann.sam.business.shared.exception.ConflictException;
import de.halbmann.sam.business.shared.exception.StorageException;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import lombok.extern.slf4j.Slf4j;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.io.IOUtils;
import org.apache.pdfbox.multipdf.PDFMergerUtility;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageFitDestination;
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDDocumentOutline;
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineItem;

/**
 * Merges PDFs into one, with a bookmark per file and, if asked for, pages in front. For a file that
 * can't be merged there is a page that says so ({@link UnreadablePdf}).
 */
@Slf4j
public final class PdfMerger {

    public static final String PDF = "application/pdf";

    /** Far more than any real set of parts (a few dozen files); keeps a request bounded. */
    public static final int MAX_FILES = 200;

    /**
     * Merged PDFs built at the same time. Each one copies its parts and the result through temp files;
     * five large ones at once kept the CPU and disk so busy that the server stopped answering. Sending
     * the result takes no slot: a slow connection would keep everybody else waiting.
     */
    private static final Semaphore MERGE_SLOTS = new Semaphore(2, true);

    /** How long a merge waits for a slot before the request is turned away. */
    private static final Duration MERGE_WAIT = Duration.ofMinutes(2);

    private PdfMerger() {}

    /** A file to merge under a bookmark; one that isn't a PDF is skipped. */
    public record Source(String label, String mimeType, FileContent content) {}

    /** Renders the pages that go in front of a merged PDF. */
    @FunctionalInterface
    public interface FrontPages {

        /**
         * The pages as a PDF. Called twice, as they shift the entries behind them: their number must
         * not depend on {@code startPages}.
         *
         * @param startPages the page each merged entry starts on, counted from 1
         */
        byte[] render(List<Integer> startPages) throws IOException;
    }

    /** A file's pages in the merged PDF, counted from 1, the pages in front included. */
    public record PageRange(int first, int last) {}

    /** Told where the files ended up, before the first byte of the merged PDF is written. */
    @FunctionalInterface
    public interface MergeListener {

        /** @param pages the pages of each PDF, in the order of the sources */
        void merged(List<PageRange> pages) throws IOException;
    }

    /** The merged PDF, built in a temporary file once it is asked for; {@code null} when no source is a PDF. */
    public static StreamWriter merge(List<Source> sources, Locale locale) {
        return merge(sources, locale, null, null);
    }

    /** As {@link #merge(List, Locale)}; {@code listener} learns the pages of each file. */
    public static StreamWriter merge(List<Source> sources, Locale locale, MergeListener listener) {
        return merge(sources, locale, MERGE_SLOTS, MERGE_WAIT, null, null, listener);
    }

    /** As {@link #merge(List, Locale)}, with {@code front} before the files, bookmarked {@code frontLabel}. */
    public static StreamWriter merge(List<Source> sources, Locale locale, String frontLabel, FrontPages front) {
        return merge(sources, locale, MERGE_SLOTS, MERGE_WAIT, frontLabel, front);
    }

    /** Waits at most {@code wait} for one of {@code slots}. */
    static StreamWriter merge(
            List<Source> sources, Locale locale, Semaphore slots, Duration wait, String frontLabel, FrontPages front) {
        return merge(sources, locale, slots, wait, frontLabel, front, pages -> {});
    }

    static StreamWriter merge(
            List<Source> sources,
            Locale locale,
            Semaphore slots,
            Duration wait,
            String frontLabel,
            FrontPages front,
            MergeListener listener) {
        List<Source> pdfs =
                sources.stream().filter(source -> PDF.equals(source.mimeType())).toList();
        if (pdfs.isEmpty()) {
            return null;
        }

        return outputStream -> {
            Path merged = Files.createTempFile("sam-merge-", ".pdf");
            try {
                List<PageRange> pages;
                if (!acquire(slots, wait)) {
                    throw new ConflictException(
                            "Too many merged PDFs are being built right now; try again in a minute");
                }
                try {
                    pages = writeMerged(pdfs, locale, frontLabel, front, merged);
                } finally {
                    slots.release();
                }
                listener.merged(pages);
                Files.copy(merged, outputStream);
            } finally {
                deleteQuietly(merged);
            }
        };
    }

    private static InputStream open(Source source) {
        try {
            return source.content().open();
        } catch (IOException e) {
            throw new StorageException("Failed to open PDF for merge: " + source.label(), e);
        }
    }

    private static boolean acquire(Semaphore slots, Duration wait) throws InterruptedIOException {
        try {
            return slots.tryAcquire(wait.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            InterruptedIOException interrupted = new InterruptedIOException("Interrupted while waiting to merge PDFs");
            interrupted.initCause(e);
            throw interrupted;
        }
    }

    /** Returns the pages of each source. */
    private static List<PageRange> writeMerged(
            List<Source> sources, Locale locale, String frontLabel, FrontPages front, Path merged) throws IOException {
        PDFMergerUtility merger = new PDFMergerUtility();
        // On disk, not in the heap: a set of scanned parts easily adds up to more than the JVM has,
        // and running out of memory stops the whole server (-XX:+ExitOnOutOfMemoryError)
        try (PDDocument target = new PDDocument(IOUtils.createTempFileOnlyStreamCache())) {
            PDDocumentOutline outline = new PDDocumentOutline();
            target.getDocumentCatalog().setDocumentOutline(outline);

            int pageOffset = 0;
            List<Integer> offsets = new ArrayList<>();
            for (Source source : sources) {
                int srcPageCount = appendCopy(target, merger, source, locale);
                outline.addLast(bookmark(source.label(), target.getPage(pageOffset)));
                offsets.add(pageOffset);
                pageOffset += srcPageCount;
            }
            if (front != null) {
                insertFront(target, merger, front, offsets);
                outline.addFirst(bookmark(frontLabel, target.getPage(0)));
            }
            target.save(merged.toFile());
            return pageRanges(offsets, target.getNumberOfPages() - pageOffset, target.getNumberOfPages());
        }
    }

    private static PDOutlineItem bookmark(String label, PDPage page) {
        PDPageFitDestination dest = new PDPageFitDestination();
        dest.setPage(page);
        PDOutlineItem item = new PDOutlineItem();
        item.setTitle(label != null ? label : "");
        item.setDestination(dest);
        return item;
    }

    /**
     * Puts the front pages before the merged entries. Bookmarks point to page objects, not numbers,
     * so those set before stay right.
     */
    private static void insertFront(PDDocument target, PDFMergerUtility merger, FrontPages front, List<Integer> offsets)
            throws IOException {
        // Once to see how many pages they take, once with the page numbers that follow from it
        int frontPages;
        try (PDDocument draft = Loader.loadPDF(front.render(startPages(offsets, 1)))) {
            frontPages = draft.getNumberOfPages();
        }
        int entryPages = target.getNumberOfPages();
        try (PDDocument pages = Loader.loadPDF(front.render(startPages(offsets, frontPages)))) {
            if (pages.getNumberOfPages() != frontPages) {
                throw new IllegalStateException("The front pages' number changed with the page numbers in them");
            }
            merger.appendDocument(target, pages);
        }
        PDPage firstEntryPage = target.getPage(0);
        for (int i = 0; i < frontPages; i++) {
            PDPage page = target.getPage(entryPages + i);
            target.getPages().remove(page);
            target.getPages().insertBefore(page, firstEntryPage);
        }
    }

    private static List<PageRange> pageRanges(List<Integer> offsets, int frontPages, int pageCount) {
        List<Integer> starts = startPages(offsets, frontPages);
        List<PageRange> ranges = new ArrayList<>();
        for (int i = 0; i < starts.size(); i++) {
            int next = i + 1 < starts.size() ? starts.get(i + 1) : pageCount + 1;
            ranges.add(new PageRange(starts.get(i), next - 1));
        }
        return ranges;
    }

    private static List<Integer> startPages(List<Integer> offsets, int frontPages) {
        return offsets.stream().map(offset -> frontPages + offset + 1).toList();
    }

    /**
     * Copies an entry's pages into {@code target} and returns how many there were. The source is closed
     * right away: appending copies its content, and each open source keeps a read cache in the heap,
     * which added up to hundreds of MB per merge. A file that can't be merged is replaced by a page.
     */
    private static int appendCopy(PDDocument target, PDFMergerUtility merger, Source source, Locale locale)
            throws IOException {
        Path copy = Files.createTempFile("sam-merge-", ".pdf");
        try {
            try (InputStream in = open(source)) {
                Files.copy(in, copy, StandardCopyOption.REPLACE_EXISTING);
            }
            int before = target.getNumberOfPages();
            try {
                return append(target, merger, copy);
            } catch (IOException | RuntimeException e) {
                // PDFBox also throws unchecked ones for damaged files, and maybe after some pages
                log.atWarn().setCause(e).log(() -> "Could not merge the PDF " + source.label());
                while (target.getNumberOfPages() > before) {
                    target.removePage(target.getNumberOfPages() - 1);
                }
            }
            Files.write(copy, UnreadablePdf.page(source.label(), locale));
            return append(target, merger, copy);
        } finally {
            deleteQuietly(copy);
        }
    }

    private static void deleteQuietly(Path file) {
        try {
            Files.deleteIfExists(file);
        } catch (IOException e) {
            log.atWarn().setCause(e).log(() -> "Could not delete the temporary file " + file);
        }
    }

    /** Returns how many pages were added; an exception when not all of the file's pages were. */
    private static int append(PDDocument target, PDFMergerUtility merger, Path pdf) throws IOException {
        try (PDDocument src = Loader.loadPDF(pdf.toFile(), IOUtils.createTempFileOnlyStreamCache())) {
            int before = target.getNumberOfPages();
            merger.appendDocument(target, src);
            // Counted, not taken from the file: a damaged one may name more pages than it has
            int added = target.getNumberOfPages() - before;
            if (added == 0 || added < src.getNumberOfPages()) {
                throw new IOException("Only " + added + " of " + src.getNumberOfPages() + " pages are readable");
            }
            return added;
        }
    }
}
