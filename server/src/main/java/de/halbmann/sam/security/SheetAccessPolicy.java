package de.halbmann.sam.security;

import de.halbmann.sam.business.sheets.boundary.SheetReader;
import io.quarkus.arc.Arc;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.LocalDate;
import org.eclipse.microprofile.config.inject.ConfigProperty;

/**
 * The one place that decides which sheets the caller may read (ADR-0021). Every read of sheets,
 * their parts and files goes through {@link #reader()}.
 *
 * <p>Until {@code sam.access.released-only} is switched on, every caller reads the whole archive,
 * as before: the switch waits until the music librarian has released the band's repertoire in
 * collections. Share links don't come through here; their token names what they may read (an
 * anonymous caller gets a reader that reads nothing).
 */
@ApplicationScoped
public class SheetAccessPolicy {

    @Inject
    AccessContext access;

    @ConfigProperty(name = "sam.access.released-only", defaultValue = "false")
    boolean releasedOnly;

    /** Whether members read only what is released to their ensembles ({@code sam.access.released-only}). */
    public boolean releasedOnly() {
        return releasedOnly;
    }

    /**
     * The caller's reader. Outside a request there is no caller, and this fails rather than
     * guessing: a background job that needs every sheet says so with {@link
     * SheetReader#WHOLE_ARCHIVE}.
     *
     * @throws IllegalStateException outside a request, while {@code sam.access.released-only} is on
     */
    public SheetReader reader() {
        if (!releasedOnly) {
            return SheetReader.WHOLE_ARCHIVE;
        }
        if (!Arc.container().requestContext().isActive()) {
            throw new IllegalStateException(
                    "No request, so no caller to limit sheets to; pass SheetReader.WHOLE_ARCHIVE in background jobs");
        }
        if (access.readsWholeArchive()) {
            return SheetReader.WHOLE_ARCHIVE;
        }
        return SheetReader.releasedTo(access.ensembleIds(), LocalDate.now());
    }
}
