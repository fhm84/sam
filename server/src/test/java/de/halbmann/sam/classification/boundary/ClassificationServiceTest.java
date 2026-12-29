package de.halbmann.sam.classification.boundary;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.lessThan;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import com.sun.management.ThreadMXBean;
import de.halbmann.sam.business.shared.exception.ValidationException;
import dev.langchain4j.data.image.Image;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.util.Base64;
import java.util.Random;
import javax.imageio.ImageIO;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class ClassificationServiceTest {

    private final SheetAnalyzer analyzer = mock(SheetAnalyzer.class);
    private final ClassificationService service = new ClassificationService(analyzer, new SimpleMeterRegistry(), false);

    @Test
    void shouldSendOnlyCroppedImageToAnalyzer() throws IOException {
        BufferedImage page = new BufferedImage(1000, 1400, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream jpeg = new ByteArrayOutputStream();
        ImageIO.write(page, "jpg", jpeg);

        service.analyzeImage(new ByteArrayInputStream(jpeg.toByteArray()));

        ArgumentCaptor<Image> captor = ArgumentCaptor.forClass(Image.class);
        verify(analyzer).analyze(captor.capture());
        BufferedImage sent = ImageIO.read(new ByteArrayInputStream(
                Base64.getDecoder().decode(captor.getValue().base64Data())));
        assertThat(captor.getValue().mimeType(), is("image/png"));
        assertThat(sent.getWidth(), is(1000));
        assertThat("only top 20% + bottom 15% of the page are sent", sent.getHeight(), is(280 + 210));
    }

    @Test
    void preparesAsManyPagesAtOnce_asTheHeapAndTheProcessorsAllow() {
        long gigabyte = 1L << 30;

        assertThat(ClassificationService.pagesAtOnce(gigabyte, 8), is(1));
        assertThat("a small heap still analyses", ClassificationService.pagesAtOnce(gigabyte / 4, 8), is(1));
        assertThat(
                "some collectors report a little less", ClassificationService.pagesAtOnce(2 * gigabyte - 1, 8), is(2));
        assertThat(ClassificationService.pagesAtOnce(16 * gigabyte, 4), is(4));
        assertThat("without a limit", ClassificationService.pagesAtOnce(Long.MAX_VALUE, 4), is(4));
    }

    @Test
    void shouldRejectUndecodableImageWithoutCallingAnalyzer() {
        byte[] heicLike = "not decodable by ImageIO".getBytes();

        assertThrows(ValidationException.class, () -> service.analyzeImage(new ByteArrayInputStream(heicLike)));
        verify(analyzer, never()).analyze(any(Image.class));
    }

    /** With uploads of up to 100 MB, classifying a scan must not fill the server's heap. */
    @Test
    void largePdf_isClassifiedByItsText_withoutLoadingItIntoMemory() throws IOException {
        int size = 30 * 1024 * 1024;
        byte[] pdf = pdfWithText(size);
        service.analyzePdf(new ByteArrayInputStream(pdfWithText(10))); // loads PDFBox's classes and fonts

        ThreadMXBean threads = (ThreadMXBean) ManagementFactory.getThreadMXBean();
        long before = threads.getCurrentThreadAllocatedBytes();
        service.analyzePdf(new ByteArrayInputStream(pdf));
        long allocated = threads.getCurrentThreadAllocatedBytes() - before;

        verify(analyzer, times(2)).analyzeText(contains("Radetzky March"));
        assertThat("bytes allocated for a 30 MB file", allocated, lessThan(size / 2L));
    }

    private static byte[] pdfWithText(int extraBytes) throws IOException {
        byte[] scan = new byte[extraBytes];
        new Random(1).nextBytes(scan);
        try (PDDocument doc = new PDDocument();
                ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            try (PDPageContentStream content = new PDPageContentStream(doc, page)) {
                content.beginText();
                content.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                content.showText("Radetzky March, composed by Johann Strauss, arranged for wind band, Horn in F 2");
                content.endText();
            }
            doc.getDocumentCatalog()
                    .getCOSObject()
                    .setItem(COSName.getPDFName("Scan"), new PDStream(doc, new ByteArrayInputStream(scan)));
            doc.save(out);
            return out.toByteArray();
        }
    }
}
