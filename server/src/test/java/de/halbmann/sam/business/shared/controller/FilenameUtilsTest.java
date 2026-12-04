package de.halbmann.sam.business.shared.controller;

import static de.halbmann.sam.business.shared.controller.FilenameUtils.safeName;
import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.HashSet;
import java.util.Set;
import org.junit.jupiter.api.Test;

class FilenameUtilsTest {

    @Test
    void nullOrNothingLeft_givesTheFallback() {
        assertEquals("collection", safeName(null, "collection"));
        assertEquals("collection", safeName("   ", "collection"));
        assertEquals("collection", safeName("...", "collection"));
    }

    @Test
    void keepsUmlautsSpacesAndPunctuation() {
        assertEquals("Frühlingsstück – Teil 2 (neu)", safeName("Frühlingsstück – Teil 2 (neu)", "x"));
    }

    @Test
    void replacesWhatFileSystemsReject() {
        assertEquals("AC_DC_ Live_ _Best_", safeName("AC/DC: Live? \"Best\"", "x"));
    }

    @Test
    void collapsesWhitespaceAndDropsTrailingDots() {
        assertEquals("Ende", safeName("  Ende   ...", "x"));
        assertEquals("a_b", safeName("a\tb", "x"), "control characters are replaced");
    }

    @Test
    void uniqueZipName_numbersRepeats() {
        Set<String> used = new HashSet<>();
        assertEquals("Stimme.pdf", FilenameUtils.uniqueZipName("Stimme.pdf", used));
        assertEquals("Stimme (1).pdf", FilenameUtils.uniqueZipName("Stimme.pdf", used));
        assertEquals("Stimme (2).pdf", FilenameUtils.uniqueZipName("Stimme.pdf", used));
    }
}
