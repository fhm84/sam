package de.halbmann.sam.business.ensembles.controller;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.ArrayDeque;
import java.util.Queue;
import java.util.UUID;
import java.util.concurrent.RejectedExecutionException;
import org.eclipse.microprofile.context.ManagedExecutor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** A background run that breaks off must not keep later changes from being evaluated. */
class CoverageUpdatesTest {

    private static final UUID FIRST = UUID.randomUUID();
    private static final UUID SECOND = UUID.randomUUID();

    private final CoverageSnapshotService service = mock(CoverageSnapshotService.class);
    private final ManagedExecutor executor = mock(ManagedExecutor.class);
    private final Queue<Runnable> submitted = new ArrayDeque<>();
    private final CoverageUpdates updates = new CoverageUpdates();

    @BeforeEach
    void setUp() {
        updates.coverageSnapshotService = service;
        updates.executor = executor;
        doAnswer(call -> submitted.add(call.getArgument(0))).when(executor).execute(any());
    }

    @Test
    void anErrorInOneRun_leavesTheNextOneWorking() {
        when(service.computeIfPresent(FIRST)).thenThrow(new StackOverflowError());
        updates.onVoicesChanged(new EnsembleVoicesChanged(FIRST));
        Runnable broken = submitted.remove();
        assertThrows(StackOverflowError.class, broken::run);

        updates.onVoicesChanged(new EnsembleVoicesChanged(SECOND));
        submitted.remove().run();

        verify(service).computeIfPresent(SECOND);
    }

    @Test
    void aRunThatCannotStart_isMadeUpForByTheNextOne() {
        doThrow(new RejectedExecutionException())
                .doAnswer(call -> submitted.add(call.getArgument(0)))
                .when(executor)
                .execute(any());
        updates.onVoicesChanged(new EnsembleVoicesChanged(FIRST));

        updates.onVoicesChanged(new EnsembleVoicesChanged(SECOND));
        submitted.remove().run();

        verify(service).computeIfPresent(FIRST);
        verify(service).computeIfPresent(SECOND);
    }
}
