package de.halbmann.sam.business.documents.controller;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.junit.jupiter.api.Assertions.*;

import de.halbmann.sam.api.boundary.ObjectMother;
import de.halbmann.sam.api.boundary.TestInstruments;
import de.halbmann.sam.api.entity.admin.StoredFilesScan;
import de.halbmann.sam.api.entity.admin.StoredFilesScan.InfectedFile;
import de.halbmann.sam.api.entity.admin.StoredFilesScan.Reason;
import de.halbmann.sam.api.entity.admin.StoredFilesScan.State;
import de.halbmann.sam.api.entity.admin.StoredFilesScan.Use;
import de.halbmann.sam.api.entity.collections.CollectionItemType;
import de.halbmann.sam.api.entity.collections.CollectionVisibility;
import de.halbmann.sam.api.entity.collections.CreateCollectionItem;
import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.api.entity.documents.AttachmentType;
import de.halbmann.sam.api.entity.instruments.Clef;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.api.entity.sheets.NotationType;
import de.halbmann.sam.business.collections.controller.SheetCollectionService;
import de.halbmann.sam.business.documents.boundary.DocumentRepository;
import de.halbmann.sam.business.documents.entity.DocumentEntity;
import de.halbmann.sam.business.sheets.controller.InstrumentationService;
import de.halbmann.sam.business.sheets.controller.SheetService;
import de.halbmann.sam.storage.malware.ScanFailedException;
import de.halbmann.sam.storage.malware.ScanResult;
import de.halbmann.sam.storage.malware.ScannerState;
import de.halbmann.sam.storage.malware.VirusScanner;
import de.halbmann.storage.api.FileSystemWrapper;
import io.quarkus.arc.ClientProxy;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusMock;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.stream.Collectors;
import org.eclipse.microprofile.health.HealthCheckResponse;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * The scan of the files that were stored before the scanner knew better: what it reports, that it
 * deletes nothing, and what happens when the scanner has no answer.
 */
@QuarkusTest
@TestSecurity(
        user = "admin1",
        roles = {"admin"})
class StoredFilesVirusScanTest {

    private static final String SCAN = "/api/admin/antivirus/stored-files";

    private static final String INSTRUMENT = "STORED_FILES_SCAN_HORN";

    /** Decides by a word in the file, once {@link #knowsMalware}: at the upload it doesn't yet. */
    private static final class FakeScanner implements VirusScanner {

        volatile boolean enabled = true;
        volatile boolean reachable = true;
        volatile boolean knowsMalware;
        volatile CountDownLatch gate = new CountDownLatch(0);

        @Override
        public ScanResult scan(InputStream content) {
            String text;
            try {
                gate.await();
                text = new String(content.readAllBytes(), StandardCharsets.UTF_8);
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
            if (!knowsMalware) {
                return ScanResult.CLEAN;
            }
            if (!reachable || text.startsWith("silent")) {
                throw ScanFailedException.unavailable(null);
            }
            if (text.startsWith("nested")) {
                throw ScanFailedException.incomplete(null);
            }
            return text.startsWith("infected") ? new ScanResult("Eicar-Test-Signature") : ScanResult.CLEAN;
        }

        @Override
        public ScannerState state() {
            return new ScannerState(enabled, reachable, "ClamAV 1.5.5", Instant.now());
        }
    }

    private final FakeScanner scanner = new FakeScanner();

    @Inject
    StoredFilesVirusScan storedFilesScan;

    @Inject
    TestInstruments testInstruments;

    @Inject
    SheetService sheetService;

    @Inject
    InstrumentationService instrumentationService;

    @Inject
    SheetCollectionService collectionService;

    @Inject
    DocumentStore documentStore;

    @Inject
    DocumentRepository documentRepository;

    @Inject
    AttachmentLinkService attachmentLinkService;

    @Inject
    FileSystemWrapper filesystem;

    private final Set<UUID> documents = new HashSet<>();

    private final List<Runnable> cleanUp = new ArrayList<>();

    @BeforeEach
    void replaceTheScanner() {
        QuarkusMock.installMockForType(scanner, VirusScanner.class);
        ClientProxy.unwrap(storedFilesScan).retryPause = Duration.ZERO;
    }

    @AfterEach
    void deleteData() {
        scanner.gate.countDown();
        waitForTheEnd();
        cleanUp.reversed().forEach(Runnable::run);
        for (UUID id : documents) {
            QuarkusTransaction.requiringNew().run(() -> {
                if (documentRepository.findByIdOptional(id).isPresent()) {
                    documentStore.deleteIfUnlinked(id);
                }
            });
        }
    }

    private UUID upload(String content) throws Exception {
        UUID id = documentStore.save(content + ".txt", stream(content)).getId();
        documents.add(id);
        return id;
    }

    private static ByteArrayInputStream stream(String content) {
        return new ByteArrayInputStream((content + " " + UUID.randomUUID()).getBytes(StandardCharsets.UTF_8));
    }

    private DocumentEntity document(UUID id) {
        return QuarkusTransaction.requiringNew().call(() -> documentRepository.require(id));
    }

    private static StoredFilesScan start() {
        return given().contentType(ContentType.JSON)
                .post(SCAN)
                .then()
                .statusCode(200)
                .extract()
                .as(StoredFilesScan.class);
    }

    private static StoredFilesScan current() {
        return given().get(SCAN).then().statusCode(200).extract().as(StoredFilesScan.class);
    }

    private StoredFilesScan waitForTheEnd() {
        Instant deadline = Instant.now().plusSeconds(30);
        StoredFilesScan scan = storedFilesScan.current();
        while (scan.state() == State.RUNNING) {
            assertTrue(Instant.now().isBefore(deadline), "the scan doesn't end");
            try {
                Thread.sleep(20);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
            scan = storedFilesScan.current();
        }
        return scan;
    }

    /** Runs a scan to its end; the database may hold documents of other tests, too. */
    private StoredFilesScan scan() {
        scanner.knowsMalware = true;
        start();
        waitForTheEnd();
        return current();
    }

    private List<InfectedFile> infected(StoredFilesScan scan) {
        return scan.infected().stream()
                .filter(file -> documents.contains(file.documentId()))
                .toList();
    }

    private Map<UUID, Reason> unscanned(StoredFilesScan scan) {
        return scan.unscanned().stream()
                .filter(file -> documents.contains(file.documentId()))
                .collect(Collectors.toMap(
                        StoredFilesScan.UnscannedFile::documentId, StoredFilesScan.UnscannedFile::reason));
    }

    @Test
    void reportsInfectedFiles_andLeavesThemAlone() throws Exception {
        UUID infected = upload("infected");
        upload("clean");

        StoredFilesScan scan = scan();

        assertEquals(State.FINISHED, scan.state());
        assertNotNull(scan.finishedAt());
        assertEquals(scan.files(), scan.scanned());
        InfectedFile found = infected(scan).getFirst();
        assertEquals(1, infected(scan).size());
        assertEquals(infected, found.documentId());
        assertEquals("infected.txt", found.filename());
        assertEquals("Eicar-Test-Signature", found.signature());
        assertEquals(List.of(), found.uses());
        assertTrue(filesystem.exists(document(infected).getPath()));
        assertEquals(Map.of(), unscanned(scan));
    }

    @Test
    void namesThePiecesPartsAndCollectionsOfAnInfectedFile() throws Exception {
        testInstruments.ensure(INSTRUMENT, "Stored Files Horn");
        CreateSheetMusic newSheet = ObjectMother.createSimpleSheetMusic();
        newSheet.setTitle("Stored files " + UUID.randomUUID());
        UUID sheet = sheetService.addSheet(newSheet).getId();
        cleanUp.add(() -> sheetService.deleteSheet(sheet.toString()));
        CreateInstrumentation part = new CreateInstrumentation();
        part.setInstrumentId(INSTRUMENT);
        part.setPartLabel("2");
        part.setNotationType(NotationType.STANDARD);
        part.setClef(Clef.TREBLE);
        String partId = instrumentationService
                .addInstrumentation(sheet.toString(), part)
                .getId()
                .toString();
        var ofThePart = documentStore.save("part.txt", stream("infected part"), AttachmentType.PART);
        attachmentLinkService.linkAttachmentToInstrumentation(
                ofThePart.attachment().getId().toString(), partId);
        var ofTheSheet = documentStore.save("score.txt", stream("infected score"), AttachmentType.PART);
        attachmentLinkService.linkAttachmentToSheet(
                ofTheSheet.attachment().getId().toString(), sheet.toString());
        SheetCollection newCollection = new SheetCollection();
        newCollection.setName("Stored files " + UUID.randomUUID());
        newCollection.setVisibility(CollectionVisibility.PRIVATE);
        UUID collection = collectionService.add(newCollection).getId();
        cleanUp.add(() -> collectionService.delete(collection.toString()));
        CreateCollectionItem item = new CreateCollectionItem();
        item.setType(CollectionItemType.TEXT);
        item.setTextContent("text");
        collectionService.addItem(collection.toString(), item);
        String itemId = collectionService
                .listItems(collection.toString(), new PaginationRequest(), false)
                .getData()
                .getFirst()
                .getId()
                .toString();
        collectionService.attachDocument(collection.toString(), itemId, "note.txt", stream("infected note"));

        Map<String, List<Use>> uses = scan().infected().stream()
                .filter(file -> file.uses().stream()
                        .anyMatch(use -> sheet.equals(use.sheetId()) || collection.equals(use.collectionId())))
                .collect(Collectors.toMap(InfectedFile::filename, InfectedFile::uses));

        assertEquals(
                Map.of(
                        "part.txt",
                        List.of(new Use(sheet, null, newSheet.getTitle(), "Stored Files Horn · 2")),
                        "score.txt",
                        List.of(new Use(sheet, null, newSheet.getTitle(), null)),
                        "note.txt",
                        List.of(new Use(null, collection, newCollection.getName(), null))),
                uses);
    }

    /** The admin deletes the file, and the finding goes without another scan. */
    @Test
    void deletedFile_isNoLongerReported() throws Exception {
        UUID infected = upload("infected");
        assertEquals(1, infected(scan()).size());

        QuarkusTransaction.requiringNew().run(() -> documentStore.deleteIfUnlinked(infected));

        assertEquals(List.of(), infected(current()));
    }

    /** Not scanned isn't clean: each such file is named, and the others are scanned all the same. */
    @Test
    void filesWithoutAResult_areNamed_andDoNotStopTheScan() throws Exception {
        UUID nested = upload("nested");
        UUID silent = upload("silent");
        UUID lost = upload("lost");
        filesystem.delete(document(lost).getPath());
        upload("infected");

        StoredFilesScan scan = scan();

        assertEquals(State.FINISHED, scan.state());
        assertEquals(scan.files(), scan.scanned());
        assertEquals(
                Map.of(nested, Reason.SCAN_INCOMPLETE, silent, Reason.NO_RESULT, lost, Reason.UNREADABLE),
                unscanned(scan));
        assertEquals(1, infected(scan).size());
    }

    @Test
    void scannerThatNoLongerAnswers_stopsTheScan() throws Exception {
        upload("clean");
        scanner.reachable = false;

        StoredFilesScan scan = scan();

        assertEquals(State.STOPPED, scan.state());
        assertTrue(scan.scanned() < scan.files());
    }

    @Test
    void whileOneRuns_noSecondOneStarts() throws Exception {
        upload("clean");
        UUID deletedMeanwhile = upload("deleted");
        scanner.gate = new CountDownLatch(1);

        StoredFilesScan first = start();
        StoredFilesScan second = start();
        QuarkusTransaction.requiringNew().run(() -> documentStore.deleteIfUnlinked(deletedMeanwhile));
        scanner.gate.countDown();
        StoredFilesScan ended = waitForTheEnd();

        assertEquals(State.RUNNING, first.state());
        assertNull(first.finishedAt());
        assertEquals(first.startedAt(), second.startedAt());
        assertEquals(first.startedAt(), ended.startedAt());
        assertEquals(State.FINISHED, ended.state());
        assertEquals(Map.of(), unscanned(ended));
    }

    /** The alerts say so until the file is gone, for a week at most: it may be a false alarm. */
    @Test
    void finding_isReportedToTheAlerts_untilTheFileIsDeleted() throws Exception {
        UUID infected = upload("infected");
        scan();
        int reported = storedFilesScan.unresolvedFindings(Instant.now());

        assertTrue(reported >= 1);
        assertEquals(
                HealthCheckResponse.Status.DOWN,
                new StoredFilesHealthCheck(storedFilesScan).call().getStatus());
        assertEquals(0, storedFilesScan.unresolvedFindings(Instant.now().plus(Duration.ofDays(8))));

        QuarkusTransaction.requiringNew().run(() -> documentStore.deleteIfUnlinked(infected));

        assertEquals(reported - 1, storedFilesScan.unresolvedFindings(Instant.now()));
    }

    @Test
    void monthlyScan_runsOnlyWithAScanner() throws Exception {
        UUID infected = upload("infected");
        scanner.knowsMalware = true;
        Instant before = Instant.now();

        scanner.enabled = false;
        storedFilesScan.monthly();
        Instant last = storedFilesScan.current().startedAt();
        assertTrue(last == null || last.isBefore(before), "started without a scanner");

        scanner.enabled = true;
        storedFilesScan.monthly();
        waitForTheEnd();
        assertEquals(infected, infected(current()).getFirst().documentId());
    }

    @Test
    void withoutAScanner_isRefused() {
        scanner.enabled = false;

        given().contentType(ContentType.JSON)
                .post(SCAN)
                .then()
                .statusCode(409)
                .body("message", equalTo("The virus scan is switched off"));
    }
}
