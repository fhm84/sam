package de.halbmann.sam.security;

import de.halbmann.sam.business.sheets.boundary.SheetReader;
import io.quarkus.arc.Arc;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import org.eclipse.microprofile.config.inject.ConfigProperty;

/**
 * The one place that decides which sheets the caller may read (ADR-0021). Every read of sheets,
 * their parts and files goes through {@link #reader()}.
 *
 * <p>Until {@code sam.access.released-only} is switched on, every caller reads the whole archive,
 * as before: the switch waits until the music librarian has released the band's repertoire in
 * collections. Share links don't come through here; their token names what they may read.
 */
@ApplicationScoped
public class SheetAccessPolicy {

    @Inject
    AccessContext access;

    @ConfigProperty(name = "sam.access.released-only", defaultValue = "false")
    boolean releasedOnly;

    public SheetReader reader() {
        if (!releasedOnly || !Arc.container().requestContext().isActive()) {
            // Startup and background jobs return nothing to a user
            return SheetReader.WHOLE_ARCHIVE;
        }
        if (access.readsWholeArchive()) {
            return SheetReader.WHOLE_ARCHIVE;
        }
        return SheetReader.releasedTo(access.ensembleIds());
    }
}
