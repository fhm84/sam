package de.halbmann.sam.classification.controller;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.closeTo;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.lessThan;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.sun.management.ThreadMXBean;
import de.halbmann.sam.business.shared.exception.ValidationException;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.nio.file.Path;
import javax.imageio.ImageIO;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.PDResources;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.graphics.color.PDDeviceGray;
import org.apache.pdfbox.pdmodel.graphics.color.PDDeviceRGB;
import org.apache.pdfbox.pdmodel.graphics.form.PDFormXObject;
import org.apache.pdfbox.pdmodel.graphics.image.JPEGFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Large scans must neither fill the server's heap, which would stop it, nor lose what is on them. */
class LargeScanTest {

    /** A3 at 600 dpi. */
    private static final int WIDTH = 7016;

    private static final int HEIGHT = 9933;

    /** All allocations together, not the peak; decoding the scan in full, in the end as RGB, takes several times this. */
    private static final long LITTLE_MEMORY = 100_000_000;

    @TempDir
    Path tempDir;

    @FunctionalInterface
    private interface Drawing {
        PDImageXObject image(PDDocument document) throws IOException;
    }

    /** White with a black bar over the left half of the top. */
    private static byte[] scan(String format) throws IOException {
        BufferedImage scan = new BufferedImage(WIDTH, HEIGHT, BufferedImage.TYPE_BYTE_GRAY);
        Graphics2D g = scan.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, WIDTH, HEIGHT);
        g.setColor(Color.BLACK);
        g.fillRect(0, 0, WIDTH / 2, HEIGHT / 10);
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(scan, format, out);
        return out.toByteArray();
    }

    /** One page filled by the image. */
    private Path pdf(PDRectangle size, boolean withinForm, Drawing drawing) throws IOException {
        Path file = tempDir.resolve("scan.pdf");
        try (PDDocument document = new PDDocument()) {
            PDPage page = new PDPage(size);
            document.addPage(page);
            PDImageXObject image = drawing.image(document);
            try (PDPageContentStream content = new PDPageContentStream(document, page)) {
                if (withinForm) {
                    PDFormXObject form = new PDFormXObject(document);
                    form.setBBox(size);
                    form.setResources(new PDResources());
                    form.getResources().add(image);
                    content.drawForm(form);
                } else {
                    content.drawImage(image, 0, 0, size.getWidth(), size.getHeight());
                }
            }
            document.save(file.toFile());
        }
        return file;
    }

    /** An image that claims a size, with hardly any data. */
    private static Drawing empty(int width, int height, boolean colour) {
        return document -> new PDImageXObject(
                document,
                new ByteArrayInputStream(new byte[0]),
                COSName.FLATE_DECODE,
                width,
                height,
                8,
                colour ? PDDeviceRGB.INSTANCE : PDDeviceGray.INSTANCE);
    }

    private static long allocated() {
        return ((ThreadMXBean) ManagementFactory.getThreadMXBean()).getCurrentThreadAllocatedBytes();
    }

    /** The bar is where it was drawn. */
    private static void assertShowsTheScan(byte[] png) throws IOException {
        BufferedImage image = ImageIO.read(new ByteArrayInputStream(png));
        assertThat(image.getRaster().getSample(image.getWidth() / 4, 20, 0), is(lessThan(30)));
        assertThat(image.getRaster().getSample(image.getWidth() * 3 / 4, 20, 0), is(greaterThan(225)));
    }

    @Test
    void anImage_isReadAtAReducedSize() throws IOException {
        for (String format : new String[] {"jpg", "png"}) {
            byte[] scan = scan(format);
            ByteArrayOutputStream png = new ByteArrayOutputStream();

            long before = allocated();
            DocumentUtils.imageToCroppedPng(new ByteArrayInputStream(scan), png);

            assertThat("bytes allocated for a " + format, allocated() - before, lessThan(LITTLE_MEMORY));
            assertShowsTheScan(png.toByteArray());
            assertThat(
                    ImageIO.read(new ByteArrayInputStream(png.toByteArray())).getWidth(),
                    is(DocumentUtils.MAX_IMAGE_WIDTH));
        }
    }

    @Test
    void aScannedPdf_isRenderedFromAReducedImage_asLargeAsAnyOther() throws IOException {
        byte[] scan = scan("jpg");
        Path pdf = pdf(PDRectangle.A3, false, document -> JPEGFactory.createFromByteArray(document, scan));
        ByteArrayOutputStream png = new ByteArrayOutputStream();

        long before = allocated();
        DocumentUtils.pdfToImage(pdf, png);

        assertThat(allocated() - before, lessThan(LITTLE_MEMORY));
        assertShowsTheScan(png.toByteArray());
        int width = ImageIO.read(new ByteArrayInputStream(png.toByteArray())).getWidth();
        assertThat((double) width, is(closeTo(PDRectangle.A3.getWidth() * DocumentUtils.dpi / 72, 2)));
    }

    @Test
    void aPageMeasuredInPixels_isNotRenderedLarger() throws IOException {
        Path pdf = pdf(new PDRectangle(2480, 3508), false, empty(10, 10, false));
        ByteArrayOutputStream png = new ByteArrayOutputStream();

        DocumentUtils.pdfToImage(pdf, png);

        double width = ImageIO.read(new ByteArrayInputStream(png.toByteArray())).getWidth();
        assertThat(width, is(closeTo(DocumentUtils.MAX_PAGE_SIDE * 2480.0 / 3508, 2)));
    }

    @Test
    void refusesWhatIsTooLargeToDecode() throws IOException {
        // Too many pixels, and in colour too many bytes, as only a JPEG can be read at a reduced size
        assertTooLarge(pdf(PDRectangle.A3, false, empty(10_001, 10_000, false)), "10001 × 10000");
        assertTooLarge(pdf(PDRectangle.A3, false, empty(9_000, 10_000, true)), "9000 × 10000");
        assertTooLarge(pdf(PDRectangle.A3, true, empty(9_000, 10_000, true)), "9000 × 10000");
        Drawing largeMask = document -> {
            PDImageXObject image = empty(10, 10, true).image(document);
            image.getCOSObject()
                    .setItem(COSName.SMASK, empty(10_001, 10_000, false).image(document));
            return image;
        };
        assertTooLarge(pdf(PDRectangle.A3, false, largeMask), "10001 × 10000");
    }

    private static void assertTooLarge(Path pdf, String size) {
        ValidationException error = assertThrows(
                ValidationException.class, () -> DocumentUtils.pdfToImage(pdf, new ByteArrayOutputStream()));
        assertThat(error.getMessage(), containsString(size));
    }

    @Test
    void refusesAnImageThatIsTooLarge_beforeDecodingIt() throws IOException {
        ByteArrayOutputStream png = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(10_001, 10_000, BufferedImage.TYPE_BYTE_BINARY), "png", png);

        ValidationException error = assertThrows(
                ValidationException.class,
                () -> DocumentUtils.imageToCroppedPng(
                        new ByteArrayInputStream(png.toByteArray()), new ByteArrayOutputStream()));

        assertThat(error.getMessage(), containsString("10001 × 10000"));
    }

    @Test
    void readsAnImageOnlyAFewPixelsHigh() throws IOException {
        ByteArrayOutputStream png = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(300, 3, BufferedImage.TYPE_INT_RGB), "png", png);
        ByteArrayOutputStream out = new ByteArrayOutputStream();

        DocumentUtils.imageToCroppedPng(new ByteArrayInputStream(png.toByteArray()), out);

        assertThat(ImageIO.read(new ByteArrayInputStream(out.toByteArray())).getHeight(), is(2));
    }
}
