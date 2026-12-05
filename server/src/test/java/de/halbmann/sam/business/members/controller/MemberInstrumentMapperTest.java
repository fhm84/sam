package de.halbmann.sam.business.members.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.api.entity.instruments.InstrumentTransposing;
import de.halbmann.sam.api.entity.members.MemberInstrument;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.members.entity.MemberInstrumentEntity;
import org.junit.jupiter.api.Test;

class MemberInstrumentMapperTest {

    private final MemberInstrumentMapper mapper = new MemberInstrumentMapperImpl();

    @Test
    void namesTheInstrumentWithItsTransposition() {
        MemberInstrument bb = mapper.toDto(played(instrument("TENORHORN_BB", "Tenorhorn", InstrumentTransposing.Bb)));
        MemberInstrument c = mapper.toDto(played(instrument("TENORHORN_C", "Tenorhorn", InstrumentTransposing.C)));

        assertEquals("Tenorhorn (Bb)", bb.getInstrumentName());
        assertEquals("Tenorhorn (C)", c.getInstrumentName(), "two variants, two labels");
        assertEquals("TENORHORN_C", c.getInstrumentId());
    }

    @Test
    void withoutTranspositionJustTheName() {
        assertEquals(
                "Schlagzeug",
                mapper.toDto(played(instrument("SCHLAGZEUG", "Schlagzeug", null)))
                        .getInstrumentName());
    }

    private static InstrumentEntity instrument(String id, String name, InstrumentTransposing transposition) {
        InstrumentEntity instrument = new InstrumentEntity();
        instrument.setId(id);
        instrument.setName(name);
        instrument.setTransposition(transposition);
        return instrument;
    }

    private static MemberInstrumentEntity played(InstrumentEntity instrument) {
        MemberInstrumentEntity entity = new MemberInstrumentEntity();
        entity.setInstrument(instrument);
        return entity;
    }
}
