package de.halbmann.sam.business.shared.event;

import java.util.ArrayList;
import java.util.List;

/**
 * Fired synchronously before an instrument is deleted, so the areas whose records point to it
 * (parts, voice options, ensemble seats, members' instruments) can say so without the instrument
 * service depending on them: each observer adds what still uses the instrument, and the delete is
 * refused with 409 when anything does, instead of failing on a foreign key with 500.
 */
public record InstrumentUses(String instrumentId, List<String> uses) {

    public InstrumentUses(final String instrumentId) {
        this(instrumentId, new ArrayList<>());
    }

    /** Records {@code count} uses of the kind {@code what} (e.g. "part(s)"); nothing for 0. */
    public void add(final long count, final String what) {
        if (count > 0) {
            uses.add(count + " " + what);
        }
    }
}
