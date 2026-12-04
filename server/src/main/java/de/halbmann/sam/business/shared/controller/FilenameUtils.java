package de.halbmann.sam.business.shared.controller;

import java.util.Set;
import lombok.experimental.UtilityClass;

/** File names for downloads, exports and ZIP entries: one rule, so the same title gives the same name. */
@UtilityClass
public class FilenameUtils {

    /** {@code displayName}, or with " (1)", " (2)" … before the extension when it is in {@code used}. */
    public static String uniqueZipName(String displayName, Set<String> used) {
        String base = displayName != null && !displayName.isBlank() ? displayName : "document";
        String candidate = base;
        int i = 1;
        while (used.contains(candidate)) {
            int dot = base.lastIndexOf('.');
            candidate = dot > 0 ? base.substring(0, dot) + " (" + i + ")" + base.substring(dot) : base + " (" + i + ")";
            i++;
        }
        used.add(candidate);
        return candidate;
    }

    /**
     * A file name made from free text (a title, a collection name): keeps letters (umlauts
     * included), digits, spaces and punctuation; replaces what Windows, macOS or Linux reject in file
     * names ({@code / \ : * ? " < > |} and control characters), collapses whitespace and drops
     * trailing dots. {@code fallback} when nothing is left.
     */
    public static String safeName(String name, String fallback) {
        if (name == null) {
            return fallback;
        }
        String s = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_")
                .replaceAll("\\s+", " ")
                .strip()
                .replaceAll("[. ]+$", "");
        return s.isEmpty() ? fallback : s;
    }
}
