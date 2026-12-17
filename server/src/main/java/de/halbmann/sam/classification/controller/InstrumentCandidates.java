package de.halbmann.sam.classification.controller;

import de.halbmann.sam.api.entity.instruments.InstrumentMatch;
import de.halbmann.sam.api.entity.instruments.InstrumentTransposing;
import de.halbmann.sam.classification.entity.SheetAnalyzerResult.InstrumentationAnalyzerResult;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Orders the instruments matched by name for a classified part. Instruments with the same name
 * (Horn in B♭, E♭ and F) all match equally well: the transposition read from the scan decides
 * between them, and without one they are marked as uncertain instead of each scoring 100%.
 */
final class InstrumentCandidates {

    /** Candidates in order; {@code ambiguous} when several match best and nothing decides. */
    record Ranked(List<InstrumentMatch> candidates, boolean ambiguous) {}

    private static final double TIE = 1e-9;

    /** German and English spellings of the keys a part can be in ("B" is B♭ in German). */
    private static final Map<String, InstrumentTransposing> KEYS = Map.ofEntries(
            Map.entry("c", InstrumentTransposing.C),
            Map.entry("d", InstrumentTransposing.D),
            Map.entry("f", InstrumentTransposing.F),
            Map.entry("g", InstrumentTransposing.G),
            Map.entry("a", InstrumentTransposing.A),
            Map.entry("b", InstrumentTransposing.Bb),
            Map.entry("bb", InstrumentTransposing.Bb),
            Map.entry("eb", InstrumentTransposing.Eb),
            Map.entry("es", InstrumentTransposing.Eb),
            Map.entry("ab", InstrumentTransposing.Ab),
            Map.entry("as", InstrumentTransposing.Ab),
            Map.entry("db", InstrumentTransposing.Db),
            Map.entry("des", InstrumentTransposing.Db));

    /** "in F", "in Es", "in B♭", "in E-flat" inside a label such as "Horn in F 2". */
    private static final Pattern IN_KEY =
            Pattern.compile("(?iu)(?<!\\p{L})in\\s+([a-h](?:es|s|b|♭|-flat|\\s+flat)?)(?!\\p{L})");

    private InstrumentCandidates() {}

    /**
     * The transposition the analyzer read: its transposition field ("F", "Bb major", "in Es"),
     * else an "in …" in the part label or the instrument name.
     */
    static InstrumentTransposing detect(InstrumentationAnalyzerResult instrumentation) {
        if (instrumentation == null) {
            return null;
        }
        InstrumentTransposing key = parse(instrumentation.transposition());
        if (key == null) {
            key = findIn(instrumentation.partLabel());
        }
        if (key == null) {
            key = findIn(instrumentation.instrumentName());
        }
        return key;
    }

    /** A key on its own, e.g. "F", "in B", "Es-Dur", "B♭ major", "E flat"; null if none. */
    static InstrumentTransposing parse(String text) {
        if (text == null) {
            return null;
        }
        String key = text.toLowerCase(Locale.ROOT)
                .replace('♭', 'b')
                .replaceAll("[\\s-]*flat", "b")
                .replaceAll("\\b(major|minor|dur|moll)\\b", "")
                .replaceAll("^\\s*in\\s+", "")
                .replaceAll("[\\s-]", "");
        return KEYS.get(key);
    }

    private static InstrumentTransposing findIn(String text) {
        if (text == null) {
            return null;
        }
        Matcher matcher = IN_KEY.matcher(text);
        return matcher.find() ? parse(matcher.group(1)) : null;
    }

    /**
     * Best name match first; among equally good ones, the instrument in the detected key. If
     * several match best and the key picks none of them, or isn't known, their scores are split
     * between them (three horns: 33% each) and the result is ambiguous.
     */
    static Ranked rank(List<InstrumentMatch> candidates, InstrumentTransposing detected) {
        if (candidates.isEmpty()) {
            return new Ranked(candidates, false);
        }
        String key = detected != null ? detected.name() : null;
        List<InstrumentMatch> sorted = new ArrayList<>(candidates);
        sorted.sort(Comparator.comparingDouble(InstrumentMatch::score)
                .reversed()
                .thenComparing(m -> key == null || !key.equals(m.transposition())));

        double best = sorted.getFirst().score();
        List<InstrumentMatch> top =
                sorted.stream().filter(m -> best - m.score() < TIE).toList();
        long inKey = top.stream()
                .filter(m -> key != null && key.equals(m.transposition()))
                .count();
        if (top.size() == 1 || inKey == 1) {
            return new Ranked(sorted, false);
        }

        List<InstrumentMatch> split = new ArrayList<>(sorted.size());
        for (InstrumentMatch m : sorted) {
            split.add(
                    top.contains(m)
                            ? new InstrumentMatch(
                                    m.id(), m.name(), m.displayName(), m.transposition(), m.score() / top.size())
                            : m);
        }
        return new Ranked(split, true);
    }
}
