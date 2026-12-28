package de.halbmann.sam.business.downloads.exporter;

import de.halbmann.sam.business.shared.controller.FileContent;
import de.halbmann.sam.business.shared.controller.FilenameUtils;
import de.halbmann.sam.business.shared.controller.StreamWriter;
import java.io.InputStream;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import lombok.experimental.UtilityClass;

/** Writes files into a ZIP, one after the other. */
@UtilityClass
public class ZipBundle {

    /** A file in the ZIP; equal names get a number. */
    public record Entry(String name, FileContent content) {}

    public static StreamWriter of(List<Entry> entries) {
        return outputStream -> {
            try (ZipOutputStream zip = new ZipOutputStream(outputStream)) {
                Set<String> usedNames = new HashSet<>();
                for (Entry entry : entries) {
                    zip.putNextEntry(new ZipEntry(FilenameUtils.uniqueZipName(entry.name(), usedNames)));
                    try (InputStream in = entry.content().open()) {
                        in.transferTo(zip);
                    }
                    zip.closeEntry();
                }
            }
        };
    }
}
