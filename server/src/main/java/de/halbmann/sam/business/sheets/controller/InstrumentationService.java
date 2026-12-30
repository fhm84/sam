package de.halbmann.sam.business.sheets.controller;

import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.api.entity.sheets.Instrumentation;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.instruments.boundary.InstrumentRepository;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.shared.event.InstrumentUses;
import de.halbmann.sam.business.shared.event.ResourcesDeleted;
import de.halbmann.sam.business.shared.event.SheetPartsChanged;
import de.halbmann.sam.business.shared.exception.EntityNotFoundException;
import de.halbmann.sam.business.sheets.boundary.InstrumentationRepository;
import de.halbmann.sam.business.sheets.boundary.SheetReader;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.sam.security.SheetAccessPolicy;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@ApplicationScoped
@Transactional
public class InstrumentationService {

    @Inject
    InstrumentationRepository instrumentationRepository;

    @Inject
    InstrumentationMapper instrumentationMapper;

    @Inject
    SheetRepository sheetRepository;

    @Inject
    InstrumentRepository instrumentRepository;

    @Inject
    AttachmentLinkService attachmentLinkService;

    @Inject
    Event<ResourcesDeleted> resourcesDeleted;

    @Inject
    Event<SheetPartsChanged> sheetPartsChanged;

    @Inject
    SheetAccessPolicy sheetAccessPolicy;

    /**
     * The sheet's parts the caller reads: all, or for substitutes and guests their instruments',
     * without a full score filed under them.
     */
    public List<Instrumentation> getInstrumentations(final String sheetId) {
        SheetReader reader = sheetAccessPolicy.reader();
        return instrumentationRepository.findBySheet(UUID.fromString(sheetId)).stream()
                .filter(reader::readsPart)
                .map(part -> reader.limit(instrumentationMapper.toDto(part)))
                .toList();
    }

    /** The part with the documents the caller reads; {@link #requireOnSheet} checks the part itself. */
    public Instrumentation getInstrumentation(final String instrumentationId) {
        final InstrumentationEntity entity = instrumentationRepository.require(instrumentationId);
        return sheetAccessPolicy.reader().limit(instrumentationMapper.toDto(entity));
    }

    /**
     * Fails with 404 when the instrumentation doesn't belong to the sheet named in the path: a part
     * is reached only through its own sheet, whose readability the sheet's endpoints check. Also
     * when the caller doesn't read the part (substitutes and guests read their instruments' only).
     */
    public void requireOnSheet(final String sheetId, final String instrumentationId) {
        SheetReader reader = sheetAccessPolicy.reader();
        boolean onSheet = instrumentationRepository
                .findByIdOptional(UUID.fromString(instrumentationId))
                .filter(instrumentation -> instrumentation.getSheet() != null
                        && instrumentation.getSheet().getId().equals(UUID.fromString(sheetId)))
                .filter(reader::readsPart)
                .isPresent();
        if (!onSheet) {
            throw new EntityNotFoundException("Instrumentation", instrumentationId);
        }
    }

    public Instrumentation addInstrumentation(final String sheetId, final CreateInstrumentation instrumentation) {
        final SheetMusicEntity sheet = sheetRepository.require(sheetId);
        final InstrumentEntity instrument = instrumentRepository.require(instrumentation.getInstrumentId());
        final InstrumentationEntity entity = instrumentationMapper.fromDto(instrumentation);
        entity.setSheet(sheet);
        entity.setInstrument(instrument);
        instrumentationRepository.persistAndFlush(entity);
        sheetPartsChanged.fire(new SheetPartsChanged(sheet.getId()));
        return instrumentationMapper.toDto(entity);
    }

    public void addInstrumentations(final String sheetId, final List<CreateInstrumentation> instrumentations) {
        final SheetMusicEntity sheet = sheetRepository.require(sheetId);
        List<InstrumentationEntity> instrumentationEntities = instrumentations.stream()
                .map(dto -> {
                    InstrumentEntity instrument = instrumentRepository.require(dto.getInstrumentId());
                    InstrumentationEntity entity = instrumentationMapper.fromDto(dto);
                    entity.setSheet(sheet);
                    entity.setInstrument(instrument);
                    return entity;
                })
                .toList();
        sheet.getInstrumentations().addAll(instrumentationEntities);
        sheetPartsChanged.fire(new SheetPartsChanged(sheet.getId()));
    }

    public void updateInstrumentation(final String instrumentationId, final Instrumentation instrumentation) {
        final InstrumentationEntity entity = instrumentationRepository.require(instrumentationId);
        instrumentationMapper.update(entity, instrumentation);
        sheetPartsChanged.fire(new SheetPartsChanged(entity.getSheet().getId()));
    }

    public void deleteInstrumentation(final String instrumentationId) {
        final InstrumentationEntity entity = instrumentationRepository.require(instrumentationId);
        if (entity.getAttachments() != null) {
            attachmentLinkService.unlinkAttachments(new ArrayList<>(entity.getAttachments()));
        }
        resourcesDeleted.fire(new ResourcesDeleted(Set.of(entity.getId())));
        sheetPartsChanged.fire(new SheetPartsChanged(entity.getSheet().getId()));
        instrumentationRepository.delete(entity);
    }

    /** Counts what still uses an instrument about to be deleted (see {@link InstrumentUses}). */
    void onInstrumentUses(@Observes final InstrumentUses uses) {
        uses.add(instrumentationRepository.countByInstrument(uses.instrumentId()), "part(s)");
    }
}
