package de.halbmann.sam.business.ensembles.controller;

import de.halbmann.sam.business.ensembles.boundary.EnsembleRepository;
import de.halbmann.sam.business.shared.event.InstrumentChanged;
import de.halbmann.sam.business.shared.event.SheetPartsChanged;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.runtime.StartupEvent;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.enterprise.event.TransactionPhase;
import jakarta.inject.Inject;
import jakarta.transaction.RollbackException;
import jakarta.transaction.Status;
import jakarta.transaction.Synchronization;
import jakarta.transaction.SystemException;
import jakarta.transaction.TransactionManager;
import jakarta.transaction.TransactionSynchronizationRegistry;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.eclipse.microprofile.context.ManagedExecutor;

/**
 * Keeps the coverage snapshots up to date. A sheet whose parts changed is evaluated again right after
 * the commit, before the caller gets its answer: that is one sheet against a few ensembles. A changed
 * ensemble concerns every sheet, so it is evaluated in the background, one ensemble at a time;
 * changes that come in while it waits are covered by the same run.
 *
 * <p>Snapshots are a cache: when an update fails, the change itself stays saved. At startup all
 * ensembles are evaluated, which makes up for an update that failed or was cut off by a stop.
 */
@Slf4j
@ApplicationScoped
public class CoverageUpdates {

    private static final int ATTEMPTS = 2;

    @Inject
    CoverageSnapshotService coverageSnapshotService;

    @Inject
    EnsembleRepository ensembleRepository;

    @Inject
    TransactionManager transactionManager;

    @Inject
    TransactionSynchronizationRegistry transactionRegistry;

    @Inject
    ManagedExecutor executor;

    /** The ensembles waiting for the background run; guarded by itself, as is {@link #running}. */
    private final Set<UUID> waiting = new LinkedHashSet<>();

    private boolean running;

    void onStartup(@Observes final StartupEvent event) {
        executor.execute(() -> updateLater(findEnsembles()));
    }

    /** Once per sheet and transaction: assigning the scans of a new sheet creates many parts. */
    void onPartsChanged(@Observes final SheetPartsChanged event) throws SystemException, RollbackException {
        @SuppressWarnings("unchecked")
        Set<UUID> changed = (Set<UUID>) transactionRegistry.getResource(CoverageUpdates.class);
        if (changed == null) {
            changed = new LinkedHashSet<>();
            transactionRegistry.putResource(CoverageUpdates.class, changed);
            transactionManager.getTransaction().registerSynchronization(afterCommit(changed));
        }
        changed.add(event.sheetId());
    }

    void onVoicesChanged(@Observes(during = TransactionPhase.AFTER_SUCCESS) final EnsembleVoicesChanged event) {
        updateLater(List.of(event.ensembleId()));
    }

    /** Whether an instrument transposes counts when a part is matched to a voice. */
    void onInstrumentChanged(@Observes(during = TransactionPhase.AFTER_SUCCESS) final InstrumentChanged event) {
        updateLater(QuarkusTransaction.requiringNew()
                .call(() -> ensembleRepository.findIdsByInstrument(event.instrumentId())));
    }

    private Synchronization afterCommit(final Set<UUID> sheetIds) {
        return new Synchronization() {
            @Override
            public void beforeCompletion() {
                // Only what is committed counts
            }

            @Override
            public void afterCompletion(final int status) {
                if (status == Status.STATUS_COMMITTED) {
                    sheetIds.forEach(CoverageUpdates.this::updateSheet);
                }
            }
        };
    }

    private void updateSheet(final UUID sheetId) {
        try {
            coverageSnapshotService.computeForSheet(sheetId);
        } catch (RuntimeException e) {
            log.atWarn().setCause(e).log(() -> "Updating the coverage of sheet " + sheetId + " failed");
        }
    }

    private List<UUID> findEnsembles() {
        return QuarkusTransaction.requiringNew().call(ensembleRepository::findAllIds);
    }

    private void updateLater(final List<UUID> ensembleIds) {
        synchronized (waiting) {
            waiting.addAll(ensembleIds);
            if (running || waiting.isEmpty()) {
                return;
            }
            running = true;
        }
        try {
            executor.execute(this::updateWaiting);
        } catch (RuntimeException e) {
            stopRunning();
            log.atWarn().setCause(e).log("Updating the coverage could not start; the next change makes up for it");
        }
    }

    private void updateWaiting() {
        boolean finished = false;
        try {
            for (UUID next = nextWaiting(); next != null; next = nextWaiting()) {
                updateEnsemble(next);
            }
            finished = true;
        } finally {
            // Broken off by an Error: the next change starts a new run, also for those still waiting.
            // A finished one has said so itself, and another may be running by now.
            if (!finished) {
                stopRunning();
            }
        }
    }

    private void stopRunning() {
        synchronized (waiting) {
            running = false;
        }
    }

    private UUID nextWaiting() {
        synchronized (waiting) {
            Iterator<UUID> ids = waiting.iterator();
            if (!ids.hasNext()) {
                running = false;
                return null;
            }
            UUID next = ids.next();
            ids.remove();
            return next;
        }
    }

    /** Twice when it fails: a sheet deleted meanwhile is gone the second time. */
    private void updateEnsemble(final UUID ensembleId) {
        for (int attempt = 1; attempt <= ATTEMPTS; attempt++) {
            try {
                coverageSnapshotService.computeIfPresent(ensembleId);
                return;
            } catch (RuntimeException e) {
                log.atWarn().setCause(e).log(() -> "Updating the coverage of ensemble " + ensembleId + " failed");
            }
        }
    }
}
