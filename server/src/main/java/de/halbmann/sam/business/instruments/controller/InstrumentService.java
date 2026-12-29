package de.halbmann.sam.business.instruments.controller;

import de.halbmann.sam.api.entity.instruments.CreateInstrument;
import de.halbmann.sam.api.entity.instruments.Instrument;
import de.halbmann.sam.api.entity.instruments.InstrumentFilterRequest;
import de.halbmann.sam.api.entity.shared.PaginatedResponse;
import de.halbmann.sam.api.entity.shared.PaginationRequest;
import de.halbmann.sam.business.instruments.boundary.InstrumentRepository;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.shared.boundary.PaginatedEntities;
import de.halbmann.sam.business.shared.event.InstrumentChanged;
import de.halbmann.sam.business.shared.event.InstrumentDeleting;
import de.halbmann.sam.business.shared.event.InstrumentUses;
import de.halbmann.sam.business.shared.exception.ConflictException;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.HashMap;
import java.util.Map;

@ApplicationScoped
@Transactional
public class InstrumentService {

    @Inject
    InstrumentRepository instrumentRepository;

    @Inject
    InstrumentMapper instrumentMapper;

    @Inject
    Event<InstrumentUses> instrumentUses;

    @Inject
    Event<InstrumentDeleting> instrumentDeleting;

    @Inject
    Event<InstrumentChanged> instrumentChanged;

    public PaginatedResponse<Instrument> findInstruments(final InstrumentFilterRequest filterRequest) {
        final Map<String, Object> parameters = new HashMap<>();
        if (filterRequest.getName() != null && !filterRequest.getName().isEmpty()) {
            parameters.put("name", filterRequest.getName());
        }
        if (filterRequest.getTransposition() != null) {
            parameters.put("transposition", filterRequest.getTransposition());
        }
        return findInstruments(filterRequest, parameters);
    }

    private PaginatedResponse<Instrument> findInstruments(
            final PaginationRequest paginationRequest, final Map<String, Object> parameters) {
        PaginatedEntities<InstrumentEntity> result =
                instrumentRepository.findInstrumentEntities(paginationRequest, parameters);

        return PaginatedResponse.of(
                result.data().stream().map(instrumentMapper::toDto).toList(),
                paginationRequest.getPage(),
                result.totalCount());
    }

    public Instrument getInstrument(final String instrumentId) {
        InstrumentEntity entity = instrumentRepository.require(instrumentId);
        return instrumentMapper.toDto(entity);
    }

    public Instrument addInstrument(final CreateInstrument instrument) {
        InstrumentEntity entity = instrumentMapper.fromDto(instrument);
        instrumentRepository.persistAndFlush(entity);
        return instrumentMapper.toDto(entity);
    }

    public void updateInstrument(final String instrumentId, final Instrument instrument) {
        final InstrumentEntity entity = instrumentRepository.require(instrumentId);
        instrumentMapper.update(entity, instrument);
        instrumentChanged.fire(new InstrumentChanged(instrumentId));
    }

    public void deleteInstrument(final String instrumentId) {
        final InstrumentEntity entity = instrumentRepository.require(instrumentId);
        // Refuse with a clear 409 instead of letting the foreign keys fail with a 500
        final InstrumentUses uses = new InstrumentUses(instrumentId);
        instrumentUses.fire(uses);
        if (!uses.uses().isEmpty()) {
            throw new ConflictException(
                    "Instrument '" + entity.getName() + "' is still used by " + String.join(", ", uses.uses()));
        }
        instrumentDeleting.fire(new InstrumentDeleting(instrumentId));
        instrumentRepository.delete(entity);
    }
}
