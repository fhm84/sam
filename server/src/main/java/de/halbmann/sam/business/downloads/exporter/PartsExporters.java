package de.halbmann.sam.business.downloads.exporter;

import de.halbmann.sam.api.entity.collections.PartsFormat;
import de.halbmann.sam.business.shared.exception.ValidationException;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Instance;
import jakarta.inject.Inject;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;

/** The formats "download my parts" offers, by {@link PartsExporter#id()}. */
@ApplicationScoped
public class PartsExporters {

    /** Of use to everyone, so listed before the formats for one app. */
    private static final List<String> GENERAL = List.of(ZipPartsExporter.ID, MergedPdfPartsExporter.ID);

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

    /** All formats: ZIP and merged PDF first, then by label. */
    public List<PartsFormat> formats() {
        return formats(byId.values());
    }

    static List<PartsFormat> formats(Collection<PartsExporter> exporters) {
        return exporters.stream()
                .sorted(Comparator.comparingInt(PartsExporters::rank)
                        .thenComparing(PartsExporter::label, String.CASE_INSENSITIVE_ORDER))
                .map(PartsExporters::format)
                .toList();
    }

    private static int rank(PartsExporter exporter) {
        int general = GENERAL.indexOf(exporter.id());
        return general >= 0 ? general : GENERAL.size();
    }

    private static PartsFormat format(PartsExporter exporter) {
        PartsFormat format = new PartsFormat();
        format.setId(exporter.id());
        format.setLabel(exporter.label());
        format.setExperimental(exporter.experimental());
        return format;
    }
}
