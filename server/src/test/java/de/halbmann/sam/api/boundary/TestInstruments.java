package de.halbmann.sam.api.boundary;

import de.halbmann.sam.api.entity.instruments.CreateInstrument;
import de.halbmann.sam.business.instruments.boundary.InstrumentRepository;
import de.halbmann.sam.business.instruments.controller.InstrumentService;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.util.function.Consumer;

/**
 * Test instruments with fixed IDs, created on first use and then kept: looked up by ID, not in the
 * first page of the instrument list, so other tests' instruments don't hide them.
 */
@ApplicationScoped
public class TestInstruments {

    @Inject
    InstrumentRepository instrumentRepository;

    @Inject
    InstrumentService instrumentService;

    public String ensure(final String id, final String name) {
        return ensure(id, name, instrument -> {});
    }

    public String ensure(final String id, final String name, final Consumer<CreateInstrument> details) {
        if (instrumentRepository.findByIdOptional(id).isEmpty()) {
            CreateInstrument instrument = new CreateInstrument();
            instrument.setId(id);
            instrument.setName(name);
            details.accept(instrument);
            instrumentService.addInstrument(instrument);
        }
        return id;
    }
}
