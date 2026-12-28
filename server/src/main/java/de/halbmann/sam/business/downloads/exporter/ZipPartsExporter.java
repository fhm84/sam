package de.halbmann.sam.business.downloads.exporter;

import de.halbmann.sam.business.shared.controller.ExportResult;
import de.halbmann.sam.business.shared.controller.FilenameUtils;
import de.halbmann.sam.business.shared.controller.StreamWriter;
import jakarta.enterprise.context.ApplicationScoped;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

/** Every file as it is, in a ZIP. Takes any parts, so it stands in for formats that don't. */
@ApplicationScoped
public class ZipPartsExporter implements PartsExporter {

    public static final String ID = "ZIP";

    @Override
    public String id() {
        return ID;
    }

    @Override
    public String label() {
        return "ZIP";
    }

    @Override
    public Optional<ExportResult> export(final PartsExport parts, final Locale locale) {
        return Optional.of(new ExportResult(zip(parts), parts.baseName() + ".zip", "application/zip"));
    }

    /** Numbered like the collection export, so the files keep the setlist order once unpacked. */
    public static StreamWriter zip(final PartsExport parts) {
        List<ZipBundle.Entry> entries = parts.pieces().stream()
                .flatMap(piece -> piece.files().stream()
                        .map(file -> new ZipBundle.Entry(
                                FilenameUtils.safeName(piece.position(), "") + " - " + file.fileName(),
                                file.content())))
                .toList();
        return ZipBundle.of(entries);
    }
}
