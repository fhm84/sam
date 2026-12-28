package de.halbmann.sam.classification.controller;

import de.halbmann.sam.api.entity.sheets.SheetMatch;
import java.text.Normalizer;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/**
 * Orders the pieces matched by title for a classified document and says which one it belongs to.
 * Only the same title counts as a match; among several pieces of that title (there are many
 * "Abendlied") the composer and arranger read from the scan decide, and if they don't, none is
 * matched: the user chooses.
 */
final class SheetCandidates {

    /** How many pieces the user gets to choose from. */
    static final int LIMIT = 5;

    /** Candidates in order; {@code match} is null if none has the title or several do. */
    record Ranked(List<SheetMatch> candidates, SheetMatch match) {}

    private SheetCandidates() {}

    static Ranked rank(List<SheetMatch> found, String title, String composer, String arranger) {
        Comparator<SheetMatch> order = Comparator.comparing((SheetMatch m) -> !sameTitle(m, title))
                .thenComparing(Comparator.comparingDouble(SheetMatch::score).reversed())
                .thenComparing(Comparator.comparingInt((SheetMatch m) -> agreement(m, composer, arranger))
                        .reversed());
        List<SheetMatch> candidates = found.stream().sorted(order).toList();

        List<SheetMatch> sameTitle =
                candidates.stream().filter(m -> sameTitle(m, title)).toList();
        boolean clear = sameTitle.size() == 1
                || sameTitle.size() > 1
                        && agreement(sameTitle.get(0), composer, arranger)
                                > agreement(sameTitle.get(1), composer, arranger);
        return new Ranked(candidates.stream().limit(LIMIT).toList(), clear ? sameTitle.getFirst() : null);
    }

    private static boolean sameTitle(SheetMatch match, String title) {
        return title != null && title.strip().equalsIgnoreCase(match.title().strip());
    }

    /** How many of composer and arranger the scan and the piece have in common: 0 to 2. */
    private static int agreement(SheetMatch match, String composer, String arranger) {
        return (sameSurname(match.composer(), composer) ? 1 : 0) + (sameSurname(match.arranger(), arranger) ? 1 : 0);
    }

    /** "Komzák, Karl", "K. Komzak" and "Karl Komzák" are the same; first names are too often shortened to count. */
    private static boolean sameSurname(String one, String other) {
        String surname = surname(one);
        return !surname.isEmpty() && surname.equals(surname(other));
    }

    private static String surname(String name) {
        if (name == null || name.isBlank()) {
            return "";
        }
        String plain = Normalizer.normalize(name.strip().replace("ß", "ss"), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT);
        int comma = plain.indexOf(',');
        return comma > 0
                ? plain.substring(0, comma).strip()
                : plain.substring(plain.lastIndexOf(' ') + 1).strip();
    }
}
