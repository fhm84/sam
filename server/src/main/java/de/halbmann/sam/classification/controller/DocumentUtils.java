package de.halbmann.sam.classification.controller;

import de.halbmann.sam.business.shared.exception.ValidationException;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import lombok.experimental.UtilityClass;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSBase;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.io.IOUtils;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDResources;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.graphics.PDXObject;
import org.apache.pdfbox.pdmodel.graphics.form.PDFormXObject;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.tools.imageio.ImageIOUtil;

/**
 * Utility class for handling PDF documents and converting them to images.
 *
 * <p>This class provides methods to convert a PDF document to an image and crop images. The main
 * method, {@code pdfToImage}, converts the first page of a PDF document to a PNG image and writes
 * it to an output stream. It also includes a commented-out section for converting all pages of a
 * PDF document to images.
 *
 * <p>A scan may be as large as an upload (an A3 page at 600 dpi in colour takes hundreds of MB once
 * decoded), and running out of memory stops the whole server (-XX:+ExitOnOutOfMemoryError). So large
 * images are read at a reduced size, and refused beyond {@link #MAX_SCAN_PIXELS}.
 *
 * <p>The {@code cropImage} methods are used to crop a specified percentage of the top and bottom
 * parts of an image and combine them into a new image.
 */
@UtilityClass
public class DocumentUtils {

    static final int dpi = 90; // DPI for rendering the PDF

    // Upper bound for uploaded images (photos/scans) — roughly what the PDF path produces for A4 at 90 dpi
    static final int MAX_IMAGE_WIDTH = 1024;

    /** The rendered page's longest side in pixels; only pages with a wrong size (one point per pixel) have more. */
    static final int MAX_PAGE_SIDE = 2000;

    /** More than a real scan has: 70 million are A3 at 600 dpi. */
    static final int MAX_SCAN_PIXELS = 100_000_000;

    /** Up to about A4 at 300 dpi, an image in a PDF is decoded in full, which keeps small print clearest. */
    private static final int FULL_SIZE_PIXELS = 10_000_000;

    /** For images in a PDF that can only be decoded in full; A3 at 600 dpi in colour has 209 million. */
    private static final long MAX_DECODED_BYTES = 250_000_000;

    /** From the file, not the heap: a scan may be as large as an upload. */
    private static PDDocument load(Path pdf) throws IOException {
        return Loader.loadPDF(pdf.toFile(), IOUtils.createTempFileOnlyStreamCache());
    }

    /**
     * Extracts plain text from the first page of a PDF using PDFTextStripper.
     * Returns an empty string for scanned/image-only PDFs (no embedded text).
     */
    public static String extractText(Path pdf) throws IOException {
        try (PDDocument document = load(pdf)) {
            PDFTextStripper stripper = new PDFTextStripper();
            stripper.setStartPage(1);
            stripper.setEndPage(1);
            return stripper.getText(document);
        }
    }

    public static void pdfToImage(Path pdf, OutputStream outputStream) throws IOException {
        // Load the PDF document (incl. auto-close)
        try (PDDocument document = load(pdf)) {
            // in general, we only need the first page to get the sheets metadata like title, publisher,
            // arranger, composer, ...
            BufferedImage combined = cropImage(renderFirstPage(document));

            ImageIOUtil.writeImage(combined, "png", outputStream, dpi);
        }
    }

    private static BufferedImage renderFirstPage(PDDocument document) throws IOException {
        PDPage page = document.getPage(0);
        PDRectangle size = page.getCropBox();
        float scale = Math.min(dpi / 72f, MAX_PAGE_SIDE / Math.max(1, Math.max(size.getWidth(), size.getHeight())));
        PDFRenderer renderer = new PDFRenderer(document);
        if (largestImage(page.getResources(), new HashSet<>()) <= FULL_SIZE_PIXELS) {
            return renderer.renderImage(0, scale, ImageType.BINARY);
        }
        // Reduced decoding leaves out pixels; at twice the size and then halved, small print stays legible
        renderer.setSubsamplingAllowed(true);
        BufferedImage twice = renderer.renderImage(0, 2 * scale, ImageType.GRAY);
        return downscale(twice, Math.max(1, twice.getWidth() / 2));
    }

    /**
     * The pixels of the largest image that {@code resources} name, also within forms.
     *
     * @throws ValidationException if one is too large to decode
     */
    private static long largestImage(PDResources resources, Set<COSBase> visited) throws IOException {
        long largest = 0;
        if (resources == null || !visited.add(resources.getCOSObject())) {
            return largest;
        }
        for (COSName name : resources.getXObjectNames()) {
            PDXObject object = resources.getXObject(name);
            if (object instanceof PDImageXObject image) {
                // A mask may be larger than its image (compact scans), which is enlarged to its size
                for (PDImageXObject part : Arrays.asList(image, image.getSoftMask(), image.getMask())) {
                    if (part != null) {
                        checkSize(part);
                        largest = Math.max(largest, (long) part.getWidth() * part.getHeight());
                    }
                }
            } else if (object instanceof PDFormXObject form) {
                largest = Math.max(largest, largestImage(form.getResources(), visited));
            }
        }
        return largest;
    }

    private static void checkSize(PDImageXObject image) throws IOException {
        checkSize(image.getWidth(), image.getHeight());
        List<COSName> filters = image.getStream().getFilters();
        if (filters != null && filters.contains(COSName.DCT_DECODE)) {
            return; // a JPEG, which is decoded at the reduced size
        }
        int bits = image.isStencil()
                ? 1
                : image.getBitsPerComponent() * image.getColorSpace().getNumberOfComponents();
        if ((long) image.getWidth() * image.getHeight() * bits / 8 > MAX_DECODED_BYTES) {
            throw tooLarge(image.getWidth(), image.getHeight());
        }
    }

    private static void checkSize(int width, int height) {
        if ((long) width * height > MAX_SCAN_PIXELS) {
            throw tooLarge(width, height);
        }
    }

    private static ValidationException tooLarge(int width, int height) {
        return new ValidationException(
                "The scan is too large to analyse (" + width + " × " + height + " pixels); 300 dpi is enough");
    }

    /**
     * Prepares an uploaded image (photo/scan) for the vision model the same way {@link #pdfToImage}
     * does for PDFs: downscales it to at most {@link #MAX_IMAGE_WIDTH} pixels wide and keeps only the
     * top and bottom strips, so the full page is never sent to the LLM.
     *
     * @throws IOException if the image format cannot be decoded
     * @throws ValidationException if the image is too large to decode
     */
    public static void imageToCroppedPng(InputStream imageStream, OutputStream outputStream) throws IOException {
        BufferedImage combined = cropImage(downscale(readReduced(imageStream), MAX_IMAGE_WIDTH));

        ImageIOUtil.writeImage(combined, "png", outputStream, dpi);
    }

    /** Reads only every n-th pixel of a large image, but at least twice {@link #MAX_IMAGE_WIDTH} in a row. */
    private static BufferedImage readReduced(InputStream imageStream) throws IOException {
        // Buffers in a temporary file
        try (ImageInputStream in = ImageIO.createImageInputStream(imageStream)) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(in);
            if (!readers.hasNext()) {
                throw new IOException("Unsupported image format");
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(in, true, true);
                int width = reader.getWidth(0);
                checkSize(width, reader.getHeight(0));
                int step = Math.max(1, width / (2 * MAX_IMAGE_WIDTH));
                ImageReadParam param = reader.getDefaultReadParam();
                param.setSourceSubsampling(step, step, 0, 0);
                return reader.read(0, param);
            } finally {
                reader.dispose();
            }
        }
    }

    static BufferedImage downscale(BufferedImage image, int maxWidth) {
        if (image.getWidth() <= maxWidth) {
            return image;
        }
        int height = Math.max(1, (int) Math.round(image.getHeight() * (double) maxWidth / image.getWidth()));
        BufferedImage scaled = new BufferedImage(maxWidth, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = scaled.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        g.drawImage(image, 0, 0, maxWidth, height, null);
        g.dispose();
        return scaled;
    }

    static BufferedImage cropImage(BufferedImage bim) {
        return cropImage(bim, BufferedImage.TYPE_BYTE_GRAY);
    }

    static BufferedImage cropImage(BufferedImage bim, int imageType) {
        int percentageTop = 20;
        // calculate the height for the top part of the image
        int topHeight = Math.max(1, (int) (bim.getHeight() / 100.0 * percentageTop));
        BufferedImage topBim = bim.getSubimage(0, 0, bim.getWidth(), topHeight);

        int percentageBottom = 15;
        // calculate the height for the bottom part of the image
        int bottomHeight = Math.max(1, (int) (bim.getHeight() / 100.0 * percentageBottom));
        BufferedImage bottomBim = bim.getSubimage(0, bim.getHeight() - bottomHeight, bim.getWidth(), bottomHeight);

        // determine the width and height for the combined image
        int width = Math.max(topBim.getWidth(), bottomBim.getWidth());
        int height = topBim.getHeight() + bottomBim.getHeight();

        // create a new buffered image with the determined width and height
        BufferedImage combined = new BufferedImage(width, height, imageType);

        // get the graphics context of the combined image
        Graphics g = combined.getGraphics();

        // draw the images onto the combined image
        int y = 0;
        g.drawImage(topBim, 0, y, null);
        y += topBim.getHeight();
        g.drawImage(bottomBim, 0, y, null);

        // dispose the graphics context
        g.dispose();
        return combined;
    }
}
