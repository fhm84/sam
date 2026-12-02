package de.halbmann.sam.business.sheets.controller;

import de.halbmann.sam.api.entity.sheets.CreateInstrumentation;
import de.halbmann.sam.api.entity.sheets.Instrumentation;
import de.halbmann.sam.business.documents.controller.AttachmentLinkService;
import de.halbmann.sam.business.instruments.boundary.InstrumentRepository;
import de.halbmann.sam.business.instruments.entity.InstrumentEntity;
import de.halbmann.sam.business.shared.event.ResourcesDeleted;
import de.halbmann.sam.business.sheets.boundary.InstrumentationRepository;
import de.halbmann.sam.business.sheets.boundary.SheetReader;
import de.halbmann.sam.business.sheets.boundary.SheetRepository;
import de.halbmann.sam.business.sheets.entity.InstrumentationEntity;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import de.halbmann.sam.core.exception.EntityNotFoundException;
import de.halbmann.sam.security.SheetAccessPolicy;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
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
    SheetAccessPolicy sheetAccessPolicy;

    /** The sheet's parts the caller reads: all, or for substitutes and guests their instruments'. */
    public List<Instrumentation> getInstrumentations(final String sheetId) {
        SheetReader reader = sheetAccessPolicy.reader();
        return instrumentationRepository.findBySheet(UUID.fromString(sheetId)).stream()
                .filter(reader::readsPart)
                .map(instrumentationMapper::toDto)
                .toList();
    }

    public Instrumentation getInstrumentation(final String instrumentationId) {
        final InstrumentationEntity entity = instrumentationRepository
                .findByIdOptional(UUID.fromString(instrumentationId))
                .orElseThrow(() -> new EntityNotFoundException("Instrumentation", instrumentationId));
        return instrumentationMapper.toDto(entity);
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
        final SheetMusicEntity sheet = sheetRepository
                .findByIdOptional(UUID.fromString(sheetId))
                .orElseThrow(() -> new EntityNotFoundException("SheetMusic", sheetId));
        final InstrumentEntity instrument = instrumentRepository
                .findByIdOptional(instrumentation.getInstrumentId())
                .orElseThrow(() -> new EntityNotFoundException("Instrument", instrumentation.getInstrumentId()));
        final InstrumentationEntity entity = instrumentationMapper.fromDto(instrumentation);
        entity.setSheet(sheet);
        entity.setInstrument(instrument);
        instrumentationRepository.persistAndFlush(entity);
        return instrumentationMapper.toDto(entity);
    }

    public void addInstrumentations(final String sheetId, final List<CreateInstrumentation> instrumentations) {
        final SheetMusicEntity sheet = sheetRepository
                .findByIdOptional(UUID.fromString(sheetId))
                .orElseThrow(() -> new EntityNotFoundException("SheetMusic", sheetId));
        List<InstrumentationEntity> instrumentationEntities = instrumentations.stream()
                .map(dto -> {
                    InstrumentEntity instrument = instrumentRepository
                            .findByIdOptional(dto.getInstrumentId())
                            .orElseThrow(() -> new EntityNotFoundException("Instrument", dto.getInstrumentId()));
                    InstrumentationEntity entity = instrumentationMapper.fromDto(dto);
                    entity.setSheet(sheet);
                    entity.setInstrument(instrument);
                    return entity;
                })
                .toList();
        sheet.getInstrumentations().addAll(instrumentationEntities);
    }

    public void updateInstrumentation(final String instrumentationId, final Instrumentation instrumentation) {
        final InstrumentationEntity entity = instrumentationRepository
                .findByIdOptional(UUID.fromString(instrumentationId))
                .orElseThrow(() -> new EntityNotFoundException("Instrumentation", instrumentationId));
        instrumentationMapper.update(entity, instrumentation);
    }

    public void deleteInstrumentation(final String instrumentationId) {
        final InstrumentationEntity entity = instrumentationRepository
                .findByIdOptional(UUID.fromString(instrumentationId))
                .orElseThrow(() -> new EntityNotFoundException("Instrumentation", instrumentationId));
        if (entity.getAttachments() != null) {
            attachmentLinkService.unlinkAttachments(new ArrayList<>(entity.getAttachments()));
        }
        resourcesDeleted.fire(new ResourcesDeleted(Set.of(entity.getId())));
        instrumentationRepository.delete(entity);
    }
}
