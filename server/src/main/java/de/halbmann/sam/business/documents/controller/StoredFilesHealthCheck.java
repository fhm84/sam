package de.halbmann.sam.business.documents.controller;

import io.smallrye.health.api.Wellness;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.Instant;
import org.eclipse.microprofile.health.HealthCheck;
import org.eclipse.microprofile.health.HealthCheckResponse;

/**
 * Wellness ({@code /q/health/well}): the last scan found no malware in the stored files, or an admin
 * has dealt with it. The alert check reads it, so nobody has to look after the monthly scan.
 */
@Wellness
@ApplicationScoped
public class StoredFilesHealthCheck implements HealthCheck {

    private final StoredFilesVirusScan scan;

    @Inject
    public StoredFilesHealthCheck(StoredFilesVirusScan scan) {
        this.scan = scan;
    }

    @Override
    public HealthCheckResponse call() {
        int infected = scan.unresolvedFindings(Instant.now());
        return HealthCheckResponse.named("stored files")
                .status(infected == 0)
                .withData(
                        "state",
                        infected == 0 ? "ok" : "infected stored files: " + infected + ", see the Configuration page")
                .build();
    }
}
