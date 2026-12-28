package de.halbmann.sam.business.downloads.exporter;

import de.halbmann.sam.business.shared.exception.ValidationException;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Instance;
import jakarta.inject.Inject;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;

/** The formats "download my parts" offers, by {@link PartsExporter#id()}. */
@ApplicationScoped
public class PartsExporters {

    private final Map<String, PartsExporter> byId;

    @Inject
    public PartsExporters(Instance<PartsExporter> exporters) {
        this.byId = byId(exporters);
    }

    /** Fails when two exporters have the same id. */
    static Map<String, PartsExporter> byId(Iterable<PartsExporter> exporters) {
        return StreamSupport.stream(exporters.spliterator(), false)
                .collect(Collectors.toUnmodifiableMap(PartsExporter::id, Function.identity()));
    }

    /** The exporter for a format from a request; an unknown one answers 400. */
    public PartsExporter require(String id) {
        PartsExporter exporter = id != null ? byId.get(id) : null;
        if (exporter == null) {
            throw new ValidationException("Unknown format for the parts: " + id);
        }
        return exporter;
    }
}
