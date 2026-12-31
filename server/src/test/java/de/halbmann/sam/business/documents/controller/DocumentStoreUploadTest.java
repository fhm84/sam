package de.halbmann.sam.business.documents.controller;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import de.halbmann.sam.api.entity.eventlog.EventType;
import de.halbmann.sam.business.documents.boundary.DocumentRepository;
import de.halbmann.sam.business.documents.entity.DocumentEntity;
import de.halbmann.sam.business.eventlog.controller.EventLogService;
import de.halbmann.sam.storage.malware.InfectedFileException;
import de.halbmann.sam.storage.malware.ScanFailedException;
import de.halbmann.sam.storage.malware.ScanResult;
import de.halbmann.sam.storage.malware.VirusScanner;
import de.halbmann.sam.storage.upload.UploadPolicy;
import de.halbmann.storage.local.LocalFileSystemWrapper;
import jakarta.enterprise.inject.Instance;
import jakarta.transaction.Status;
import jakarta.transaction.TransactionSynchronizationRegistry;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * Uploads against a real {@link LocalFileSystemWrapper}: each file goes straight to its own random
 * path, and whatever doesn't end up as a document (a duplicate, a rejected or failed upload) leaves
 * nothing behind. Regression context: the old temp file was named after the user's file name and
 * reused, so a smaller upload with the same name was stored with the previous file's tail.
 */
class DocumentStoreUploadTest {

    private static final String RANDOM_PATH = "[0-9a-f]{2}/[0-9a-f]{2}/[0-9a-f]{8}-[0-9a-f-]{27}";

    @TempDir
    Path storageRoot;

    DocumentStore documentStore;

    DocumentRepository documentRepository;

    VirusScanner virusScanner;

    UploadPolicy policy;

    EventLogService eventLog;

    @BeforeEach
    void setUp() throws IOException {
        documentRepository = mock(DocumentRepository.class);
        when(documentRepository.findBySha256(anyString())).thenReturn(Optional.empty());

        virusScanner = mock(VirusScanner.class);
        when(virusScanner.scan(any())).thenReturn(ScanResult.CLEAN);

        eventLog = mock(EventLogService.class);
        policy = mock(UploadPolicy.class);
        @SuppressWarnings("unchecked")
        Instance<UploadPolicy> policies = mock(Instance.class);
        when(policies.iterator()).thenAnswer(inv -> List.of(policy).iterator());

        LocalFileSystemWrapper filesystem = new LocalFileSystemWrapper(storageRoot);
        StoredFileCleanup storedFiles = new StoredFileCleanup();
        storedFiles.filesystem = filesystem;
        storedFiles.transactions = mock(TransactionSynchronizationRegistry.class);
        when(storedFiles.transactions.getTransactionStatus()).thenReturn(Status.STATUS_NO_TRANSACTION);

        documentStore = new DocumentStore();
        documentStore.filesystem = filesystem;
        documentStore.storedFiles = storedFiles;
        documentStore.virusScanner = virusScanner;
        documentStore.eventLog = eventLog;
        documentStore.policies = policies;
        documentStore.documentRepository = documentRepository;
    }

    private DocumentEntity upload(String filename, String content) throws Exception {
        return documentStore.save(filename, new ByteArrayInputStream(content.getBytes(StandardCharsets.UTF_8)));
    }

    private List<String> storedFiles() throws IOException {
        try (Stream<String> files = documentStore.filesystem.list()) {
            return files.toList();
        }
    }

    private DocumentEntity existingDocument() {
        DocumentEntity existing = new DocumentEntity();
        existing.setId(UUID.randomUUID());
        return existing;
    }

    @Test
    void newUpload_storesExactBytes_atARandomPath() throws Exception {
        DocumentEntity doc = upload("scan0001.txt", "hello");

        assertTrue(doc.getPath().matches(RANDOM_PATH), doc.getPath());
        assertFalse(doc.getPath().contains(doc.getSha256()), "the path must not reveal the content");
        assertEquals("hello", Files.readString(storageRoot.resolve(doc.getPath())));
        assertEquals(5, doc.getSize());
        assertEquals(List.of(doc.getPath()), storedFiles(), "no temp file, no other copy");
    }

    @Test
    void duplicateUpload_deletesTheNewCopy() throws Exception {
        DocumentEntity existing = existingDocument();
        when(documentRepository.findBySha256(anyString())).thenReturn(Optional.of(existing));

        assertSame(existing, upload("scan0001.txt", "already stored"));
        assertEquals(List.of(), storedFiles());
    }

    @Test
    void rejectedUpload_deletesTheNewCopy() throws Exception {
        doThrow(new IOException("rejected")).when(policy).verify(any());

        assertThrows(IOException.class, () -> upload("scan0001.txt", "not allowed"));
        assertEquals(List.of(), storedFiles());
    }

    @Test
    void scan_getsTheWholeStoredFile() throws Exception {
        List<String> scanned = new ArrayList<>();
        when(virusScanner.scan(any())).thenAnswer(inv -> {
            scanned.add(new String(inv.<InputStream>getArgument(0).readAllBytes(), StandardCharsets.UTF_8));
            return ScanResult.CLEAN;
        });

        upload("scan0001.txt", "hello");

        assertEquals(List.of("hello"), scanned);
    }

    @Test
    void failedScan_deletesWhatWasWritten() throws Exception {
        when(virusScanner.scan(any())).thenThrow(ScanFailedException.unavailable(null));

        assertThrows(ScanFailedException.class, () -> upload("scan0001.txt", "content"));
        assertEquals(List.of(), storedFiles());
        verify(documentRepository, never()).persist(any(DocumentEntity.class));
    }

    /** Also when the archive already has the file: its copy there may be older than the signature. */
    @Test
    void infectedUpload_isRefusedBeforeAnythingElseLooksAtIt() throws Exception {
        when(documentRepository.findBySha256(anyString())).thenReturn(Optional.of(existingDocument()));
        when(virusScanner.scan(any())).thenReturn(new ScanResult("Eicar-Test-Signature"));

        InfectedFileException refused =
                assertThrows(InfectedFileException.class, () -> upload("scan0001.txt", "content"));

        assertEquals("Eicar-Test-Signature", refused.signature());
        assertEquals(List.of(), storedFiles());
        verify(policy, never()).verify(any());
        verify(documentRepository, never()).findBySha256(anyString());
        verify(eventLog)
                .logRefusal(
                        EventType.UPLOAD_INFECTED,
                        "document",
                        Map.of("filename", "scan0001.txt", "signature", "Eicar-Test-Signature"));
    }

    @Test
    void sameFilenameAfterLongerDuplicate_storesExactBytes() throws Exception {
        // 1st: a long file that turns out to be a duplicate
        when(documentRepository.findBySha256(anyString())).thenReturn(Optional.of(existingDocument()));
        upload("scan0001.txt", "OLD-CONTENT-THAT-IS-MUCH-LONGER");

        // 2nd: a different, shorter file with the same name
        when(documentRepository.findBySha256(anyString())).thenReturn(Optional.empty());
        DocumentEntity doc = upload("scan0001.txt", "NEW");

        assertEquals("NEW", Files.readString(storageRoot.resolve(doc.getPath())));
        assertEquals(List.of(doc.getPath()), storedFiles());
    }

    @Test
    void twoUploads_getDifferentPaths() throws Exception {
        assertNotEquals(upload("a.txt", "one").getPath(), upload("a.txt", "two").getPath());
    }

    @Test
    void mimeType_isDetectedFromTheStoredContent() throws Exception {
        DocumentEntity doc = upload("part.pdf", "%PDF-1.4\n% part\n%%EOF\n");

        assertEquals("application/pdf", doc.getMimeType());
    }

    /** The allow-list names these types (sam.files.allowed-types), so a Tika update must keep them. */
    @ParameterizedTest
    @CsvSource({
        "score.mxl, score.xml, application/vnd.recordare.musicxml",
        "score.mscz, score.mscx, application/x-musescore",
        "text.docx, word/document.xml, application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "files.zip, page.html, application/zip",
        "renamed.pdf, page.html, application/zip"
    })
    void mimeType_ofZipBasedFiles(String filename, String entry, String expected) throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            zip.putNextEntry(new ZipEntry(entry));
            zip.write("content".getBytes(StandardCharsets.UTF_8));
        }

        DocumentEntity doc = documentStore.save(filename, new ByteArrayInputStream(bytes.toByteArray()));

        assertEquals(expected, doc.getMimeType());
    }

    @ParameterizedTest
    @CsvSource({
        "page.pdf, '<!DOCTYPE html><html><body></body></html>', text/html",
        "drawing.png, '<svg xmlns=\"http://www.w3.org/2000/svg\"/>', image/svg+xml",
        "score.musicxml, '<?xml version=\"1.0\"?><score-partwise/>', application/vnd.recordare.musicxml+xml",
        "song.mid, MThd, audio/midi"
    })
    void mimeType_comesFromTheSignature(String filename, String content, String expected) throws Exception {
        assertEquals(expected, upload(filename, content).getMimeType());
    }

    @Test
    void localWrapper_openForWrite_truncatesExistingFile() throws Exception {
        LocalFileSystemWrapper fs = new LocalFileSystemWrapper(storageRoot);
        fs.save("f.txt", new ByteArrayInputStream("LONGER".getBytes(StandardCharsets.UTF_8)));
        fs.save("f.txt", new ByteArrayInputStream("AB".getBytes(StandardCharsets.UTF_8)));

        assertEquals("AB", Files.readString(storageRoot.resolve("f.txt")));
    }

    @Test
    void localWrapper_list_returnsRelativeSlashPaths() throws Exception {
        LocalFileSystemWrapper fs = new LocalFileSystemWrapper(storageRoot);
        fs.save("ab/cd/file", new ByteArrayInputStream(new byte[] {1}));
        fs.save("top.txt", new ByteArrayInputStream(new byte[] {2}));

        try (Stream<String> files = fs.list()) {
            assertEquals(List.of("ab/cd/file", "top.txt"), files.sorted().toList());
        }
    }
}
