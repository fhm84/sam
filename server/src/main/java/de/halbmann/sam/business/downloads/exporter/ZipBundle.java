package de.halbmann.sam.business.downloads.exporter;

import de.halbmann.sam.business.shared.controller.FileContent;
import de.halbmann.sam.business.shared.controller.FilenameUtils;
import de.halbmann.sam.business.shared.controller.StreamWriter;
import de.halbmann.sam.business.shared.controller.Zips;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import lombok.experimental.UtilityClass;

/** Writes files into a ZIP, one after the other. */
@UtilityClass
public class ZipBundle {

    /** A file in the ZIP; equal names get a number. */
    public record Entry(String name, FileContent content) {}

    public static StreamWriter of(List<Entry> entries) {
        return Zips.of(zip -> {
            Set<String> usedNames = new HashSet<>();
            for (Entry entry : entries) {
                Zips.add(zip, FilenameUtils.uniqueZipName(entry.name(), usedNames), entry.content());
            }
        });
    }
}
