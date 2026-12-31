package de.halbmann.sam.business.documents.controller;

import de.halbmann.sam.api.entity.admin.StoredFilesScan;
import de.halbmann.sam.api.entity.admin.StoredFilesScan.InfectedFile;
import de.halbmann.sam.api.entity.admin.StoredFilesScan.Reason;
import de.halbmann.sam.api.entity.admin.StoredFilesScan.State;
import de.halbmann.sam.api.entity.admin.StoredFilesScan.UnscannedFile;
import de.halbmann.sam.api.entity.admin.StoredFilesScan.Use;
import de.halbmann.sam.business.collections.boundary.SheetCollectionRepository;
import de.halbmann.sam.business.documents.boundary.DocumentRepository;
import de.halbmann.sam.business.documents.boundary.DocumentRepository.StoredFile;
import de.halbmann.sam.business.shared.exception.ConflictException;
import de.halbmann.sam.business.sheets.boundary.InstrumentationRepository;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.storage.malware.ScanFailedException;
import de.halbmann.sam.storage.malware.ScanResult;
import de.halbmann.sam.storage.malware.VirusScanner;
import de.halbmann.storage.api.FileSystemWrapper;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.runtime.ShutdownEvent;
import io.quarkus.scheduler.Scheduled;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Inject;
import java.io.IOException;
import java.io.InputStream;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import lombok.extern.slf4j.Slf4j;
import org.eclipse.microprofile.context.ManagedExecutor;

/**
 * Scans the files that are already stored: uploads are scanned on their way in, but not what came
 * before the scan was switched on, or before ClamAV knew the malware (ADR-0024). An admin
 * starts it, and it runs by itself once a month. Read-only: an admin decides about a finding.
 *
 * <p>One file after the other in the background, for the whole archive takes longer than a request
 * should; no transaction is open meanwhile. The state is kept in memory: a restart ends the scan and
 * forgets the last one, only the log keeps its findings.
 */
@Slf4j
@ApplicationScoped
public class StoredFilesVirusScan {

    private static final int ATTEMPTS = 3;

    /** How long a finding is reported to the health check, and so to the alerts. */
    private static final Duration REMINDER = Duration.ofDays(7);

    /** Between two attempts: long enough altogether for ClamAV to come back after a restart. */
    Duration retryPause = Duration.ofSeconds(20);

    @Inject
    FileSystemWrapper filesystem;

    @Inject
    VirusScanner virusScanner;

    @Inject
    DocumentRepository documentRepository;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    InstrumentationRepository instrumentationRepository;

    @Inject
    SheetCollectionRepository collectionRepository;

    @Inject
    ManagedExecutor executor;

    private final CountDownLatch shutdown = new CountDownLatch(1);

    private Run run = new Run();

    /** One scan; every access holds its lock. */
    private static final class Run {

        private State state = State.NONE;
        private Instant startedAt;
        private Instant finishedAt;
        private int files;
        private int scanned;
        private final List<Finding> infected = new ArrayList<>();
        private final List<UnscannedFile> unscanned = new ArrayList<>();

        private synchronized void started(int count) {
            state = State.RUNNING;
            startedAt = Instant.now();
            files = count;
        }

        private synchronized void scanned(StoredFile file, String signature, Reason reason) {
            scanned++;
            if (signature != null) {
                infected.add(new Finding(file.id(), file.filename(), signature));
            }
            if (reason != null) {
                unscanned.add(new UnscannedFile(file.id(), file.filename(), reason));
            }
        }

        private synchronized void ended(State end) {
            state = end;
            finishedAt = Instant.now();
        }

        private synchronized boolean startedBefore(Instant time) {
            return startedAt != null && startedAt.isBefore(time);
        }

        private synchronized boolean running() {
            return state == State.RUNNING;
        }

        private synchronized List<Finding> findings() {
            return List.copyOf(infected);
        }

        private synchronized StoredFilesScan view(List<InfectedFile> infectedFiles) {
            return new StoredFilesScan(
                    state, startedAt, finishedAt, files, scanned, infectedFiles, List.copyOf(unscanned));
        }
    }

    private record Finding(UUID documentId, String filename, String signature) {}

    void onShutdown(@Observes ShutdownEvent event) {
        shutdown.countDown();
    }

    /** Once a month at night, while the virus scan is switched on. */
    @Scheduled(cron = "{sam.antivirus.stored-files-cron}", identity = "stored-files-virus-scan")
    void monthly() {
        if (virusScanner.state().enabled()) {
            start();
        }
    }

    /**
     * How many infected files there are to look at: those the last scan found that are still there.
     * After a week it no longer counts them: an admin may have kept one as a false alarm.
     */
    int unresolvedFindings(Instant now) {
        Run last;
        synchronized (this) {
            last = run;
        }
        List<Finding> findings = last.findings();
        if (findings.isEmpty() || last.startedBefore(now.minus(REMINDER))) {
            return 0;
        }
        return (int) QuarkusTransaction.requiringNew()
                .call(() -> findings.stream()
                        .filter(finding -> exists(finding.documentId()))
                        .count())
                .longValue();
    }

    /** The scan that runs, or else the last one, with the links its findings have now. */
    public StoredFilesScan current() {
        Run shown;
        synchronized (this) {
            shown = run;
        }
        List<Finding> findings = shown.findings();
        List<InfectedFile> infected = findings.isEmpty()
                ? List.of()
                : QuarkusTransaction.requiringNew()
                        .call(() -> findings.stream()
                                .filter(finding -> exists(finding.documentId()))
                                .map(finding -> new InfectedFile(
                                        finding.documentId(),
                                        finding.filename(),
                                        finding.signature(),
                                        usesOf(finding.documentId())))
                                .toList());
        return shown.view(infected);
    }

    /** Starts a scan unless one runs. */
    public StoredFilesScan start() {
        if (!virusScanner.state().enabled()) {
            throw new ConflictException("The virus scan is switched off");
        }
        synchronized (this) {
            if (!run.running()) {
                List<StoredFile> files = QuarkusTransaction.requiringNew().call(documentRepository::findStoredFiles);
                Run next = new Run();
                next.started(files.size());
                executor.execute(() -> scanAll(files, next));
                run = next;
            }
        }
        return current();
    }

    private void scanAll(List<StoredFile> files, Run current) {
        State end = State.STOPPED;
        try {
            log.info("Virus scan of the stored files: {} files", files.size());
            boolean goOn = true;
            for (int i = 0; goOn && i < files.size(); i++) {
                goOn = scan(files.get(i), current);
            }
            end = goOn ? State.FINISHED : State.STOPPED;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            // Also after an unexpected error: otherwise it would run for ever, and none could start
            current.ended(end);
            StoredFilesScan result = current.view(List.of());
            log.info(
                    "Virus scan of the stored files {}: {} of {} files, {} infected, {} without a result",
                    end == State.FINISHED ? "finished" : "stopped before the end",
                    result.scanned(),
                    result.files(),
                    current.findings().size(),
                    result.unscanned().size());
        }
    }

    /** @return whether to go on with the next file */
    private boolean scan(StoredFile file, Run current) throws InterruptedException {
        for (int attempt = 1; shutdown.getCount() > 0; attempt++) {
            try (InputStream in = filesystem.openForRead(file.path())) {
                ScanResult result = virusScanner.scan(in);
                if (result.infected()) {
                    log.warn(
                            "{} found in the stored file '{}' (document {})",
                            result.signature(),
                            file.filename(),
                            file.id());
                }
                current.scanned(file, result.signature(), null);
                return true;
            } catch (ScanFailedException e) {
                if (e.fileTooComplex()) {
                    current.scanned(file, null, Reason.SCAN_INCOMPLETE);
                    return true;
                }
                if (attempt == ATTEMPTS) {
                    log.atWarn().setCause(e).log("No scan result for the stored file of document {}", file.id());
                    if (!virusScanner.state().reachable()) {
                        return false;
                    }
                    current.scanned(file, null, Reason.NO_RESULT);
                    return true;
                }
                if (shutdown.await(retryPause.toMillis(), TimeUnit.MILLISECONDS)) {
                    return false;
                }
            } catch (IOException | RuntimeException e) {
                // Deleted since the start: nothing to report
                boolean deleted = !QuarkusTransaction.requiringNew().call(() -> exists(file.id()));
                current.scanned(file, null, deleted ? null : Reason.UNREADABLE);
                return true;
            }
        }
        return false;
    }

    private boolean exists(UUID documentId) {
        return documentRepository.findByIdOptional(documentId).isPresent();
    }

    private List<Use> usesOf(UUID documentId) {
        return Stream.of(
                        sheetRepository.findByDocument(documentId).stream()
                                .map(sheet -> new Use(sheet.getId(), null, sheet.getTitle(), null)),
                        instrumentationRepository.findByDocument(documentId).stream()
                                .map(part -> new Use(
                                        part.getSheet().getId(),
                                        null,
                                        part.getSheet().getTitle(),
                                        name(part))),
                        collectionRepository.findByTextItemDocument(documentId).stream()
                                .map(collection -> new Use(null, collection.getId(), collection.getName(), null)))
                .flatMap(uses -> uses)
                .toList();
    }

    /** As the app shows it: "Euphonium (Bb) · 1.". */
    private static String name(InstrumentationEntity part) {
        String instrument = part.getInstrument().label();
        String label = part.getPartLabel();
        return label == null || label.isBlank() ? instrument : instrument + " · " + label.strip();
    }
}
