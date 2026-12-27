package de.halbmann.sam.business.instruments.entity;

import de.halbmann.sam.api.entity.instruments.InstrumentFamily;
import de.halbmann.sam.api.entity.instruments.InstrumentTransposing;
import de.halbmann.sam.api.entity.instruments.ScoreSection;
import java.text.Normalizer;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Where an instrument stands in a score: by section, then by its place in the section. SAM knows the
 * usual instruments of a wind band by their German and English names; the instrument's own family and
 * catalogue position go before that. An instrument SAM doesn't know stands at the end of its family,
 * or of the whole list.
 */
public final class ScoreOrder {

    /** The distance between two known instruments, so that a catalogue position fits in between. */
    static final int STEP = 10;

    private static final int UNKNOWN = Integer.MAX_VALUE;

    /** Per section the known instruments from top to bottom; the names in one entry mean the same. */
    private static final Map<ScoreSection, List<String>> KNOWN = new EnumMap<>(Map.of(
            ScoreSection.SCORE, List.of("Partitur|Score|Full Score", "Direktion|Conductor|Dirigent"),
            ScoreSection.WOODWIND,
                    List.of(
                            "Piccolo|Piccoloflöte|Piccolo Flute",
                            "Flöte|Querflöte|Flute",
                            "Altflöte|Alto Flute",
                            "Oboe",
                            "Englischhorn|English Horn|Cor Anglais",
                            "Fagott|Bassoon",
                            "Kontrafagott|Contrabassoon",
                            "Klarinette Eb|Clarinet Eb|Es-Klarinette",
                            "Klarinette|Clarinet",
                            "Altklarinette|Alto Clarinet",
                            "Bassklarinette|Bass Clarinet",
                            "Kontrabassklarinette|Contrabass Clarinet",
                            "Sopransaxophon|Sopransaxofon|Soprano Saxophone",
                            "Altsaxophon|Altsaxofon|Alto Saxophone",
                            "Tenorsaxophon|Tenorsaxofon|Tenor Saxophone",
                            "Baritonsaxophon|Baritonsaxofon|Baritone Saxophone",
                            "Basssaxophon|Basssaxofon|Bass Saxophone"),
            ScoreSection.BRASS,
                    List.of(
                            "Sopranflügelhorn|Soprano Flugelhorn",
                            "Flügelhorn|Flugelhorn",
                            "Kornett|Cornet",
                            "Piston",
                            "Trompete|Trumpet",
                            "Fanfare",
                            "Basstrompete|Bass Trumpet",
                            "Horn|Waldhorn|French Horn",
                            "Althorn|Alto Horn|Tenor Horn",
                            "Bassflügelhorn|Bass Flugelhorn",
                            "Tenorhorn",
                            "Bariton|Baritone|Baritone Horn",
                            "Euphonium",
                            "Posaune|Trombone",
                            "Bassposaune|Bass Trombone",
                            "Tuba",
                            "Sousaphon|Sousaphone",
                            "Bass"),
            ScoreSection.PERCUSSION,
                    List.of(
                            "Pauken|Timpani",
                            "Schlagzeug|Drums|Drum Set",
                            "Percussion|Perkussion",
                            "Kleine Trommel|Snare Drum",
                            "Große Trommel|Bass Drum",
                            "Becken|Cymbals",
                            "Triangel|Triangle",
                            "Tambourin|Tamburin|Tambourine",
                            "Congas",
                            "Glockenspiel|Bells",
                            "Xylophon|Xylophone",
                            "Vibraphon|Vibraphone",
                            "Marimba|Marimbaphon|Marimbaphone",
                            "Röhrenglocken|Tubular Bells|Chimes"),
            ScoreSection.KEYBOARD,
                    List.of(
                            "Klavier|Piano",
                            "Celesta",
                            "Keyboard",
                            "Synthesizer",
                            "Orgel|Organ",
                            "Akkordeon|Accordion"),
            ScoreSection.STRING,
                    List.of(
                            "Harfe|Harp",
                            "Gitarre|Guitar",
                            "Violine|Geige|Violin",
                            "Bratsche|Viola",
                            "Violoncello|Cello",
                            "Kontrabass|Double Bass|String Bass",
                            "E-Bass|Bassgitarre|Electric Bass|Bass Guitar"),
            ScoreSection.VOICE, List.of("Solostimme|Solo Voice", "Gesang|Vocals|Voice", "Chor|Choir")));

    private record Place(ScoreSection section, int position) {}

    private static final Map<String, Place> PLACES = new HashMap<>();

    static {
        KNOWN.forEach((section, instruments) -> {
            for (int i = 0; i < instruments.size(); i++) {
                for (final String name : instruments.get(i).split("\\|")) {
                    PLACES.put(normalize(name), new Place(section, (i + 1) * STEP));
                }
            }
        });
    }

    private static final Comparator<InstrumentEntity> COMPARATOR = Comparator.comparing(ScoreOrder::section)
            .thenComparingInt(ScoreOrder::position)
            .thenComparing(InstrumentEntity::getName, String.CASE_INSENSITIVE_ORDER)
            .thenComparing(
                    InstrumentEntity::getTransposition,
                    Comparator.nullsFirst(Comparator.<InstrumentTransposing>comparingInt(
                            // The common ones from high to low within a pair: "Posaune (C)" before "Posaune (Bb)"
                            key -> List.of("C", "Bb", "F", "Eb").contains(key.name())
                                    ? List.of("C", "Bb", "F", "Eb").indexOf(key.name())
                                    : 4 + key.ordinal())))
            .thenComparing(InstrumentEntity::getId, Comparator.nullsFirst(Comparator.naturalOrder()));

    private ScoreOrder() {}

    /** Instruments from the top of the score to the bottom. */
    public static Comparator<InstrumentEntity> comparator() {
        return COMPARATOR;
    }

    /** The section the instrument stands in: its family's, else the one its name is known for. */
    public static ScoreSection section(final InstrumentEntity instrument) {
        final Place known = known(instrument);
        if (known != null && known.section() == ScoreSection.SCORE) {
            return ScoreSection.SCORE;
        }
        if (instrument.getFamily() != null && instrument.getFamily() != InstrumentFamily.OTHER) {
            return ScoreSection.valueOf(instrument.getFamily().name());
        }
        return known != null ? known.section() : ScoreSection.OTHER;
    }

    private static int position(final InstrumentEntity instrument) {
        if (instrument.getCatalogPosition() != null) {
            return instrument.getCatalogPosition();
        }
        final Place known = known(instrument);
        return known != null && known.section() == section(instrument) ? known.position() : UNKNOWN;
    }

    private static Place known(final InstrumentEntity instrument) {
        final String name = normalize(instrument.getName());
        // The E flat clarinet has a line of its own above the others
        final Place own = instrument.getTransposition() != null
                ? PLACES.get(name + normalize(instrument.getTransposition().name()))
                : null;
        return own != null ? own : PLACES.get(name);
    }

    /** "Piccolo-Flöte" and "Piccoloflöte" are one name. */
    private static String normalize(final String name) {
        return Normalizer.normalize(name, Normalizer.Form.NFD)
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^\\p{L}\\p{N}]", "");
    }
}
