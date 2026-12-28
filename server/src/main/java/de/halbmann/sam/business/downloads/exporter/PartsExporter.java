package de.halbmann.sam.business.downloads.exporter;

import de.halbmann.sam.business.shared.controller.ExportResult;
import java.util.Locale;
import java.util.Optional;

/**
 * A format for "download my parts" of a collection (ADR-0022). To add one, implement this as an
 * {@code @ApplicationScoped} bean in this package; {@link PartsExporters} finds it by its id.
 *
 * <p>The parts are already limited to what the caller reads, so an exporter needs no access checks
 * and has no way to look anything up itself ({@code ArchitectureTest.exportersGetPlainValues}).
 */
public interface PartsExporter {

    /** Names the format in the URL ({@code format=ZIP}); must not change once released. */
    String id();

    /** What to call the format when the UI has no translation for the id; for an app, its name. */
    String label();

    /** Whether nobody has confirmed the format on a device yet; the UI says so. */
    default boolean experimental() {
        return false;
    }

    /**
     * The download, or empty when these parts don't fit the format (e.g. not all of them are PDFs):
     * the caller gets the ZIP instead, so that no part goes missing. Called only when there is at
     * least one file. The result should open the files while it is written, one after the other: a
     * set of scanned parts can be larger than the memory.
     */
    Optional<ExportResult> export(PartsExport parts, Locale locale);
}
