package de.halbmann.sam.business.sheets.controller;

import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import java.util.Collection;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.MatchResult;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Picks the parts a member plays from a piece's parts for their instruments, by the part numbers
 * their seats prefer ("the 2nd, else the 3rd"). It only chooses among the parts it is given: who may
 * read what is decided before (ADR-0021).
 */
public final class PreferredParts {

    /** A number of one digit standing by itself: in "2.", "2nd Trumpet" and "1./2.", not in "12". */
    private static final Pattern PART_NUMBER = Pattern.compile("(?<!\\d)[1-9](?!\\d)");

    /**
     * What one seat prefers for an instrument.
     *
     * @param numbers part numbers, best first; empty without a preference
     */
    public record Preference(String instrumentId, List<Integer> numbers) {}

    private PreferredParts() {}

    /**
     * The chosen ones of a piece's parts, in the order given. For each instrument, every seat
     * contributes the parts with the first of its numbers that the piece has; seats without a
     * preference contribute none. If no seat does, all parts of the instrument are chosen, so that no
     * part goes missing.
     */
    public static List<InstrumentationEntity> choose(
            final Collection<InstrumentationEntity> parts, final Collection<Preference> preferences) {
        final Set<InstrumentPart> chosen = preferences.stream()
                .flatMap(preference -> preference.numbers().stream()
                        .map(number -> new InstrumentPart(preference.instrumentId(), number))
                        .filter(wanted -> parts.stream().anyMatch(wanted::matches))
                        .findFirst()
                        .stream())
                .collect(Collectors.toUnmodifiableSet());
        final Set<String> decided =
                chosen.stream().map(InstrumentPart::instrumentId).collect(Collectors.toSet());

        return parts.stream()
                .filter(part -> !decided.contains(part.instrumentId())
                        || chosen.stream().anyMatch(wanted -> wanted.matches(part)))
                .toList();
    }

    /**
     * The IDs of the {@link #choose chosen} parts when they are only some of {@code parts}; empty when
     * all are chosen, so that there is nothing to prefer.
     */
    public static List<UUID> preferredIds(
            final Collection<InstrumentationEntity> parts, final Collection<Preference> preferences) {
        final List<InstrumentationEntity> chosen = choose(parts, preferences);
        return chosen.size() == parts.size()
                ? List.of()
                : chosen.stream().map(InstrumentationEntity::getId).toList();
    }

    /** The part numbers in a part label: 1 and 2 for "1./2.", none for "Solo" or an empty label. */
    static Set<Integer> numbersIn(final String partLabel) {
        if (partLabel == null) {
            return Set.of();
        }
        return PART_NUMBER
                .matcher(partLabel)
                .results()
                .map(MatchResult::group)
                .map(Integer::valueOf)
                .collect(Collectors.toUnmodifiableSet());
    }

    private record InstrumentPart(String instrumentId, int number) {

        boolean matches(final InstrumentationEntity part) {
            return Objects.equals(instrumentId, part.instrumentId())
                    && numbersIn(part.getPartLabel()).contains(number);
        }
    }
}
