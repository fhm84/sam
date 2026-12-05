package de.halbmann.sam.business.members.controller;

import de.halbmann.sam.api.entity.members.MemberInstrument;
import de.halbmann.sam.business.members.entity.MemberInstrumentEntity;
import org.mapstruct.*;

@Mapper(componentModel = MappingConstants.ComponentModel.JAKARTA_CDI, unmappedTargetPolicy = ReportingPolicy.ERROR)
public interface MemberInstrumentMapper {

    @Mapping(target = "instrumentId", source = "instrument.id")
    // The label as everywhere in the UI ("Tenorhorn (Bb)"): the bare name can't tell variants apart
    @Mapping(
            target = "instrumentName",
            expression = "java(entity.getInstrument() != null ? entity.getInstrument().label() : null)")
    MemberInstrument toDto(MemberInstrumentEntity entity);
}
