package de.halbmann.sam.business.sheets.controller;

import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.api.entity.sheets.SheetMusic;
import de.halbmann.sam.business.documents.controller.AttachmentMapper;
import de.halbmann.sam.business.persons.controller.PersonMapper;
import de.halbmann.sam.business.sheets.entity.SheetMusicEntity;
import java.util.Locale;
import java.util.Set;
import org.mapstruct.*;

@Mapper(
        componentModel = MappingConstants.ComponentModel.JAKARTA_CDI,
        uses = {PersonMapper.class, InstrumentationMapper.class, AttachmentMapper.class},
        unmappedTargetPolicy = ReportingPolicy.ERROR)
public interface SheetMusicMapper {

    /** {@code favorite} is the caller's own, set by {@link FavoriteService#mark}. */
    @Mapping(target = "favorite", ignore = true)
    SheetMusic toDto(SheetMusicEntity entity);

    @Mapping(target = "id", ignore = true)
    @Mapping(target = "version", ignore = true)
    @Mapping(target = "created", ignore = true)
    @Mapping(target = "lastUpdate", ignore = true)
    @Mapping(target = "tags", source = "tags", qualifiedByName = "toLowerSet")
    @Mapping(target = "composer", ignore = true)
    @Mapping(target = "arranger", ignore = true)
    @Mapping(target = "instrumentations", ignore = true)
    @Mapping(target = "attachments", ignore = true)
    @Mapping(target = "fingerprint", ignore = true)
    SheetMusicEntity fromDto(CreateSheetMusic dto);

    @Mapping(target = "id", ignore = true)
    @Mapping(target = "version", ignore = true)
    @Mapping(target = "created", ignore = true)
    @Mapping(target = "lastUpdate", ignore = true)
    @Mapping(target = "tags", source = "tags", qualifiedByName = "toLowerSet")
    @Mapping(target = "composer", ignore = true)
    @Mapping(target = "arranger", ignore = true)
    @Mapping(target = "instrumentations", ignore = true)
    @Mapping(target = "attachments", ignore = true)
    @Mapping(target = "fingerprint", ignore = true)
    void update(@MappingTarget SheetMusicEntity entity, SheetMusic dto);

    // Dedicated method for the Set field
    @Named("toLowerSet")
    @IterableMapping(qualifiedByName = "toLowerCase")
    Set<String> mapSetToLowerCase(Set<String> source);

    // Individual string transformation
    @Named("toLowerCase")
    default String toLowerCase(String source) {
        return source != null ? source.toLowerCase(Locale.ROOT) : null;
    }
}
