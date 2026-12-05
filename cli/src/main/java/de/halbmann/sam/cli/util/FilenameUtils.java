package de.halbmann.sam.cli.util;

import java.util.Locale;
import java.util.Set;
import java.util.UUID;

public final class FilenameUtils {

    private FilenameUtils() {}

    /**
     * Cleans up a title so it is safe to use as a filename: transliterates German umlauts/ß and a
     * handful of common accented Latin characters, then replaces anything else non-ASCII-safe with
     * an underscore.
     */
    public static String sanitize(final String input) {
        return input.replace("ü", "ue")
                .replace("ö", "oe")
                .replace("ä", "ae")
                .replace("ß", "ss")
                .replaceAll("Ü(?=[a-zäöüß ])", "Ue")
                .replaceAll("Ö(?=[a-zäöüß ])", "Oe")
                .replaceAll("Ä(?=[a-zäöüß ])", "Ae")
                .replace("Ü", "UE")
                .replace("Ö", "OE")
                .replace("Ä", "AE")
                .replace("'", "")
                .replaceAll("[^a-zA-Z0-9-_.]", "_");
    }

    /**
     * Builds a filename for the given title that is unique within {@code usedNames}, disambiguating
     * collisions with the given discriminator (and a counter, should that collide too) rather than
     * failing or overwriting another record's file. Names are compared ignoring case, as Windows
     * and macOS file systems do: "Zwei Weisse Rosen" and "Zwei weisse Rosen" would otherwise end up
     * in one file. Leading dots are dropped, so no file is hidden.
     *
     * @param usedNames the names handed out so far, in lower case; this method adds the new one
     */
    public static String uniqueFilename(final String title, final String discriminator, final Set<String> usedNames) {
        String base = withoutLeadingDots(sanitize(title));
        String suffix = withoutLeadingDots(sanitize(discriminator));
        if (base.isEmpty()) {
            base = suffix.isEmpty() ? "unnamed" : suffix;
        }
        if (claim(base + ".json", usedNames)) {
            return base + ".json";
        }
        String disambiguated = suffix.isEmpty() ? base : base + "-" + suffix;
        String candidate = disambiguated + ".json";
        for (int i = 2; !claim(candidate, usedNames); i++) {
            candidate = disambiguated + "-" + i + ".json";
        }
        return candidate;
    }

    private static boolean claim(final String candidate, final Set<String> usedNames) {
        return usedNames.add(candidate.toLowerCase(Locale.ROOT));
    }

    private static String withoutLeadingDots(final String name) {
        // "... and so on" becomes "..._and_so_on": drop the underscores the dots leave, too
        return name.replaceFirst("^[._]+", "");
    }

    /** UUID convenience: uses the first 8 characters of the UUID as discriminator. */
    public static String uniqueFilename(final String title, final UUID id, final Set<String> usedNames) {
        return uniqueFilename(title, id.toString().substring(0, 8), usedNames);
    }
}
